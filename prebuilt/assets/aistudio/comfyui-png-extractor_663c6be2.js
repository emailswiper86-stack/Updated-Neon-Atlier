/**
 * ComfyUI PNG Metadata Extractor
 * Standalone JavaScript implementation for debugging metadata extraction bugs.
 *
 * Correctly handles:
 *   - PNG signature validation
 *   - tEXt / iTXt / zTXt chunks (with decompression)
 *   - API-format prompt graph traversal (no hardcoded node IDs)
 *   - Multiple samplers, custom nodes, missing fields
 *
 * Usage (browser):
 *   const result = await extractComfyUIFromPNG(arrayBuffer);
 *
 * Usage (Node.js):
 *   const fs = require('fs');
 *   const buf = fs.readFileSync('image.png');
 *   const result = await extractComfyUIFromPNG(buf.buffer);
 */

// ---------------------------------------------------------------------------
// Low-level helpers
// ---------------------------------------------------------------------------

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function bytesToLatin1(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += String.fromCharCode(bytes[i]);
  }
  return s;
}

function bytesToUtf8(bytes) {
  return new TextDecoder("utf-8").decode(bytes);
}

/**
 * Minimal inflate for zTXt / compressed iTXt.
 * Uses the browser's DecompressionStream when available,
 * otherwise falls back to a pure-JS inflate (pako-style minimal).
 * For maximum compatibility we use DecompressionStream if present,
 * and a tiny pure-JS inflate otherwise.
 */
async function inflate(compressedBytes) {
  // Prefer native DecompressionStream (modern browsers / Node 18+)
  if (typeof DecompressionStream !== "undefined") {
    const ds = new DecompressionStream("deflate");
    const blob = new Blob([compressedBytes]);
    const stream = blob.stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }

  // Fallback: try pako if the host page loaded it
  if (typeof pako !== "undefined" && pako.inflate) {
    return pako.inflate(compressedBytes);
  }

  // Last resort – pure JS inflate is large; throw a clear error
  throw new Error(
    "Compressed PNG text chunk (zTXt / compressed iTXt) requires " +
      "DecompressionStream or the pako library. " +
      "Load https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js " +
      "or run in an environment that supports DecompressionStream."
  );
}

// ---------------------------------------------------------------------------
// PNG chunk parser
// ---------------------------------------------------------------------------

/**
 * Parse all text-related chunks from a PNG ArrayBuffer / Uint8Array.
 * Returns an object: { prompt?: string, workflow?: string, ...otherKeys }
 */
async function parsePNGTextChunks(input) {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input);

  // 1. Validate PNG signature
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) {
      throw new Error("Not a valid PNG file (bad signature)");
    }
  }

  const textData = {};
  let offset = 8;
  let chunkCount = 0;

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const typeBytes = bytes.subarray(offset + 4, offset + 8);
    const type = String.fromCharCode(...typeBytes);

    // Sanity check – prevent infinite loops / buffer overruns
    if (length > bytes.length - offset - 12) {
      console.warn(
        `Chunk length ${length} exceeds remaining file size at offset ${offset}. Stopping.`
      );
      break;
    }

    const data = bytes.subarray(offset + 8, offset + 8 + length);
    // CRC is at offset+8+length, we ignore it for extraction (but could verify)

    chunkCount++;

    if (type === "tEXt") {
      // keyword \0 text  (Latin-1)
      const nullPos = data.indexOf(0);
      if (nullPos === -1) {
        console.warn("Malformed tEXt chunk (no null separator)");
      } else {
        const key = bytesToLatin1(data.subarray(0, nullPos));
        const value = bytesToLatin1(data.subarray(nullPos + 1));
        textData[key] = value;
      }
    } else if (type === "zTXt") {
      // keyword \0 compressionMethod \0 compressedText
      const nullPos = data.indexOf(0);
      if (nullPos === -1) {
        console.warn("Malformed zTXt chunk");
      } else {
        const key = bytesToLatin1(data.subarray(0, nullPos));
        const compressionMethod = data[nullPos + 1];
        if (compressionMethod !== 0) {
          console.warn(`Unsupported zTXt compression method: ${compressionMethod}`);
        } else {
          const compressed = data.subarray(nullPos + 2);
          try {
            const inflated = await inflate(compressed);
            textData[key] = bytesToLatin1(inflated);
          } catch (e) {
            console.warn(`Failed to decompress zTXt "${key}":`, e.message);
          }
        }
      }
    } else if (type === "iTXt") {
      // keyword \0 compressionFlag \0 compressionMethod \0 languageTag \0 translatedKeyword \0 text
      let pos = 0;
      const null1 = data.indexOf(0, pos);
      if (null1 === -1) {
        console.warn("Malformed iTXt chunk");
      } else {
        const key = bytesToUtf8(data.subarray(0, null1));
        pos = null1 + 1;
        const compressionFlag = data[pos++];
        const compressionMethod = data[pos++];
        const null2 = data.indexOf(0, pos);
        // languageTag
        pos = null2 + 1;
        const null3 = data.indexOf(0, pos);
        // translatedKeyword
        pos = null3 + 1;
        let textBytes = data.subarray(pos);

        if (compressionFlag === 1) {
          if (compressionMethod !== 0) {
            console.warn(`Unsupported iTXt compression method: ${compressionMethod}`);
          } else {
            try {
              textBytes = await inflate(textBytes);
            } catch (e) {
              console.warn(`Failed to decompress iTXt "${key}":`, e.message);
              textBytes = null;
            }
          }
        }
        if (textBytes) {
          textData[key] = bytesToUtf8(textBytes);
        }
      }
    }

    // Advance past length + type + data + CRC
    offset += 12 + length;

    if (type === "IEND") break;

    // Safety valve
    if (chunkCount > 10000) {
      console.warn("Too many chunks, aborting");
      break;
    }
  }

  return textData;
}

// ---------------------------------------------------------------------------
// ComfyUI graph helpers
// ---------------------------------------------------------------------------

/**
 * Known sampler-like class_type names used by ComfyUI and popular custom nodes.
 * The extractor still works if the name is unknown – it looks for nodes that
 * have "positive" and "negative" inputs that are link arrays.
 */
const SAMPLER_CLASS_TYPES = new Set([
  "KSampler",
  "KSamplerAdvanced",
  "SamplerCustom",
  "SamplerCustomAdvanced",
  "KSamplerSelect",
  "SamplerDPMPP_2M_SDE",
  "SamplerDPMPP_SDE",
  "FaceDetailer",
  "UltimateSDUpscale",
  "KSampler (Efficient)",
  "KSampler Adv. (Efficient)",
  "KSampler Pipe (Efficient)",
]);

/**
 * Nodes that typically hold the text prompt.
 */
const TEXT_ENCODE_TYPES = new Set([
  "CLIPTextEncode",
  "CLIPTextEncodeSDXL",
  "CLIPTextEncodeSDXLRefiner",
  "BNK_CLIPTextEncodeAdvanced",
  "CLIPTextEncodeControlnet",
  "Text Encode (Prompt)",
  "StringFunction|pysssss",
]);

/**
 * Walk the API-format prompt graph and extract generation parameters.
 * Never hardcodes node IDs.
 */
function extractFromPromptGraph(prompt) {
  if (!prompt || typeof prompt !== "object") {
    return { error: "prompt is not a valid object" };
  }

  const result = {
    positive: null,
    negative: null,
    seed: null,
    steps: null,
    cfg: null,
    sampler_name: null,
    scheduler: null,
    denoise: null,
    model: null,
    width: null,
    height: null,
    clip_skip: null,
    loras: [],
    extra_nodes: {},
    samplers_found: [],
  };

  // ---- 1. Collect useful nodes by type ----
  const byType = {};
  for (const [id, node] of Object.entries(prompt)) {
    if (!node || !node.class_type) continue;
    const t = node.class_type;
    if (!byType[t]) byType[t] = [];
    byType[t].push({ id, node });
  }

  // ---- 2. Model ----
  const ckptNodes = byType["CheckpointLoaderSimple"] || byType["CheckpointLoader"] || [];
  if (ckptNodes.length > 0) {
    result.model = ckptNodes[0].node.inputs?.ckpt_name ?? null;
  }

  // Also check for UnetLoader / other loaders
  if (!result.model) {
    for (const t of ["UNETLoader", "CheckpointLoaderSimpleShared", "ImageOnlyCheckpointLoader"]) {
      if (byType[t]?.length) {
        result.model = byType[t][0].node.inputs?.ckpt_name || byType[t][0].node.inputs?.unet_name;
        break;
      }
    }
  }

  // ---- 3. Dimensions ----
  const latentNodes = byType["EmptyLatentImage"] || byType["EmptySD3LatentImage"] || [];
  if (latentNodes.length > 0) {
    result.width = latentNodes[0].node.inputs?.width ?? null;
    result.height = latentNodes[0].node.inputs?.height ?? null;
  }

  // ---- 4. CLIP skip ----
  const clipSkipNodes = byType["CLIPSetLastLayer"] || [];
  if (clipSkipNodes.length > 0) {
    result.clip_skip = clipSkipNodes[0].node.inputs?.stop_at_clip_layer ?? null;
  }

  // ---- 5. LoRAs ----
  for (const t of ["LoraLoader", "LoraLoaderModelOnly", "LoraLoader|pysssss"]) {
    for (const { node } of byType[t] || []) {
      result.loras.push({
        name: node.inputs?.lora_name,
        strength_model: node.inputs?.strength_model,
        strength_clip: node.inputs?.strength_clip,
      });
    }
  }

  // ---- 6. Find sampler nodes (by known type OR by having positive/negative links) ----
  const samplerCandidates = [];

  for (const [id, node] of Object.entries(prompt)) {
    if (!node || !node.inputs) continue;
    const isKnownSampler = SAMPLER_CLASS_TYPES.has(node.class_type);
    const hasPosNeg =
      Array.isArray(node.inputs.positive) &&
      Array.isArray(node.inputs.negative);

    if (isKnownSampler || hasPosNeg) {
      samplerCandidates.push({ id, node, isKnownSampler, hasPosNeg });
    }
  }

  // Prefer known sampler types that also have pos/neg links
  samplerCandidates.sort((a, b) => {
    const score = (s) => (s.isKnownSampler ? 2 : 0) + (s.hasPosNeg ? 1 : 0);
    return score(b) - score(a);
  });

  result.samplers_found = samplerCandidates.map((s) => ({
    id: s.id,
    class_type: s.node.class_type,
  }));

  // ---- 7. Extract from the best sampler ----
  if (samplerCandidates.length > 0) {
    const { id: samplerId, node: sampler } = samplerCandidates[0];
    const inputs = sampler.inputs;

    result.seed = inputs.seed ?? inputs.noise_seed ?? null;
    result.steps = inputs.steps ?? null;
    result.cfg = inputs.cfg ?? inputs.cfg_scale ?? null;
    result.sampler_name = inputs.sampler_name ?? inputs.sampler ?? null;
    result.scheduler = inputs.scheduler ?? null;
    result.denoise = inputs.denoise ?? null;

    // Resolve positive / negative text by following links
    result.positive = resolveTextFromLink(prompt, inputs.positive);
    result.negative = resolveTextFromLink(prompt, inputs.negative);
  }

  // ---- 8. Fallback: if no sampler had pos/neg, grab any CLIPTextEncode texts ----
  if (result.positive === null || result.negative === null) {
    const textNodes = [];
    for (const t of TEXT_ENCODE_TYPES) {
      for (const entry of byType[t] || []) {
        textNodes.push(entry);
      }
    }
    // Heuristic: longer text is usually the positive prompt
    textNodes.sort(
      (a, b) =>
        (b.node.inputs?.text?.length || 0) - (a.node.inputs?.text?.length || 0)
    );
    if (result.positive === null && textNodes[0]) {
      result.positive = textNodes[0].node.inputs?.text ?? null;
    }
    if (result.negative === null && textNodes[1]) {
      result.negative = textNodes[1].node.inputs?.text ?? null;
    }
  }

  // ---- 9. Collect a few extra interesting nodes ----
  for (const t of ["FreeU", "FreeU_V2", "PatchModelAddDownscale", "ControlNetApply", "ControlNetApplyAdvanced", "IPAdapter", "IPAdapterApply"]) {
    if (byType[t]) {
      result.extra_nodes[t] = byType[t].map((e) => e.node.inputs);
    }
  }

  return result;
}

/**
 * Follow a ComfyUI link [nodeId, outputIndex] to the text value of a CLIPTextEncode node.
 * Recurses through simple passthrough / conditioning nodes if needed.
 */
function resolveTextFromLink(prompt, link, depth = 0) {
  if (depth > 10) return null; // prevent cycles
  if (!Array.isArray(link) || link.length < 1) return null;

  const nodeId = String(link[0]);
  const node = prompt[nodeId];
  if (!node) return null;

  // Direct text node
  if (node.inputs && typeof node.inputs.text === "string") {
    return node.inputs.text;
  }

  // Some custom nodes put the text under different keys
  if (node.inputs) {
    for (const key of ["string", "prompt", "text_g", "text_l", "positive", "negative"]) {
      if (typeof node.inputs[key] === "string" && node.inputs[key].length > 0) {
        return node.inputs[key];
      }
    }
  }

  // ConditioningCombine / ConditioningConcat / etc. – follow first input that looks like a link
  if (node.inputs) {
    for (const val of Object.values(node.inputs)) {
      if (Array.isArray(val) && val.length >= 1 && prompt[String(val[0])]) {
        const resolved = resolveTextFromLink(prompt, val, depth + 1);
        if (resolved) return resolved;
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * ComfyUI (and some custom nodes) occasionally write the non-standard
 * tokens NaN / Infinity / -Infinity into the prompt JSON.
 * Python's json.loads accepts them; JavaScript's JSON.parse does not.
 * This helper makes the string safe for strict JSON.parse.
 */
function sanitizeComfyJSON(str) {
  if (typeof str !== "string") return str;
  // Replace bare NaN / Infinity tokens that appear as JSON values.
  // Use word boundaries so we don't touch strings that merely contain those letters.
  return str
    .replace(/\bNaN\b/g, "null")
    .replace(/\b-Infinity\b/g, "null")
    .replace(/\bInfinity\b/g, "null");
}

/**
 * Main entry point.
 * @param {ArrayBuffer|Uint8Array} pngData
 * @returns {Promise<Object>} extraction result
 */
async function extractComfyUIFromPNG(pngData) {
  const textChunks = await parsePNGTextChunks(pngData);

  const result = {
    has_metadata: false,
    raw_keys: Object.keys(textChunks),
    prompt_raw: null,
    workflow_raw: null,
    parameters: null,
    workflow_summary: null,
    error: null,
    warnings: [],
  };

  // Detect ComfyUI data
  if (textChunks.prompt) {
    result.has_metadata = true;
    result.prompt_raw = textChunks.prompt;

    const hadNaN = /\bNaN\b|\bInfinity\b/.test(textChunks.prompt);
    if (hadNaN) {
      result.warnings.push(
        "prompt JSON contained non-standard NaN/Infinity tokens (common with Load Image nodes). Sanitized to null."
      );
    }

    try {
      const promptObj = JSON.parse(sanitizeComfyJSON(textChunks.prompt));
      result.parameters = extractFromPromptGraph(promptObj);
    } catch (e) {
      result.error = "Failed to parse prompt JSON: " + e.message;
    }
  }

  if (textChunks.workflow) {
    result.has_metadata = true;
    result.workflow_raw = textChunks.workflow;
    try {
      const wf = JSON.parse(sanitizeComfyJSON(textChunks.workflow));
      result.workflow_summary = {
        id: wf.id ?? null,
        last_node_id: wf.last_node_id ?? null,
        last_link_id: wf.last_link_id ?? null,
        node_count: Array.isArray(wf.nodes) ? wf.nodes.length : null,
        version: wf.version ?? null,
        frontendVersion: wf.extra?.frontendVersion ?? null,
      };
    } catch (e) {
      // non-fatal
      result.workflow_summary = { error: e.message };
    }
  }

  // Also surface any other interesting keys (A1111 style etc.)
  for (const k of ["parameters", "Comment", "Software", "Title"]) {
    if (textChunks[k] && !result[k]) {
      result[k] = textChunks[k];
    }
  }

  if (!result.has_metadata) {
    result.error = result.error || "No ComfyUI metadata (prompt / workflow) found in PNG text chunks";
  }

  return result;
}

// Export for Node / bundlers / browser global
if (typeof module !== "undefined" && module.exports) {
  module.exports = { extractComfyUIFromPNG, parsePNGTextChunks, extractFromPromptGraph };
}
if (typeof window !== "undefined") {
  window.extractComfyUIFromPNG = extractComfyUIFromPNG;
}
