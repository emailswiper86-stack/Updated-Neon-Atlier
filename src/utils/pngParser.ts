import { SourceMetadata } from '../types';

export interface ParsedImageResult {
  fileName: string;
  fileHash: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  previewUrl: string;
  imageBlob: Blob;
  sourceMetadata: SourceMetadata;
}

export interface ComfyPromptNode {
  class_type?: string;
  inputs?: Record<string, unknown>;
}

export type ComfyPromptGraph = Record<string, ComfyPromptNode>;

export interface ComfyExtractionParameters {
  positive: string | null;
  negative: string | null;
  seed: string | number | null;
  steps: string | number | null;
  cfg: string | number | null;
  sampler_name: string | null;
  scheduler: string | null;
  denoise: string | number | null;
  model: string | null;
  width: number | null;
  height: number | null;
  clip_skip: number | null;
  loras: Array<{
    name: unknown;
    strength_model: unknown;
    strength_clip: unknown;
  }>;
  samplers_found: Array<{ id: string; class_type: string }>;
  error?: string;
}

export interface ComfyPngExtractionResult {
  has_metadata: boolean;
  raw_keys: string[];
  prompt_raw: string | null;
  workflow_raw: string | null;
  parameters: ComfyExtractionParameters | null;
  workflow_summary: {
    id?: unknown;
    last_node_id?: unknown;
    last_link_id?: unknown;
    node_count?: number | null;
    version?: unknown;
    frontendVersion?: unknown;
    error?: string;
  } | null;
  a1111_parameters?: string;
  comment?: string;
  error: string | null;
  warnings: string[];
}

export async function computeBufferHash(buf: ArrayBuffer, byteSize?: number): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const view = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  for (let i = 0; i < view.length; i += Math.max(1, Math.floor(view.length / 4096))) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193);
  }
  return `fallback-${(h1 >>> 0).toString(16)}-${byteSize ?? buf.byteLength}`;
}

export async function computeFileHash(file: File | Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  return computeBufferHash(buf, file.size);
}

export function measureImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    };
    img.onerror = () => {
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// Low-level PNG & decompression helpers
// ---------------------------------------------------------------------------

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function bytesToLatin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += String.fromCharCode(bytes[i]);
  }
  return s;
}

function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function hasPngSignature(input: ArrayBuffer | Uint8Array): boolean {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 24) return false;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

async function inflateBytes(compressedBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(compressedBytes.byteLength);
    copy.set(compressedBytes);
    try {
      const ds = new DecompressionStream('deflate');
      const stream = new Blob([copy]).stream().pipeThrough(
        ds as unknown as ReadableWritablePair<Uint8Array, Uint8Array>
      );
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    } catch {
      const dsRaw = new DecompressionStream('deflate-raw');
      const stream = new Blob([copy]).stream().pipeThrough(
        dsRaw as unknown as ReadableWritablePair<Uint8Array, Uint8Array>
      );
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    }
  }

  throw new Error(
    'Compressed PNG text chunk (zTXt / compressed iTXt) requires DecompressionStream support.'
  );
}

/**
 * Parse all text-related chunks (tEXt / zTXt / iTXt) from a PNG ArrayBuffer / Uint8Array.
 * Returns an object mapping chunk keyword -> decoded text.
 */
export async function parsePNGTextChunks(
  input: ArrayBuffer | Uint8Array
): Promise<Record<string, string>> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);

  if (!hasPngSignature(bytes)) {
    throw new Error('Not a valid PNG file (bad signature)');
  }

  const textData: Record<string, string> = {};
  let offset = 8;
  let chunkCount = 0;

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );

    if (length > bytes.length - offset - 12) {
      break;
    }

    const data = bytes.subarray(offset + 8, offset + 8 + length);
    chunkCount++;

    if (type === 'tEXt') {
      const nullPos = data.indexOf(0);
      if (nullPos > 0) {
        const key = bytesToLatin1(data.subarray(0, nullPos)).trim();
        const value = bytesToLatin1(data.subarray(nullPos + 1));
        if (key) textData[key] = value;
      }
    } else if (type === 'zTXt') {
      const nullPos = data.indexOf(0);
      if (nullPos > 0 && nullPos + 2 <= data.length) {
        const key = bytesToLatin1(data.subarray(0, nullPos)).trim();
        const compressionMethod = data[nullPos + 1];
        if (key && compressionMethod === 0) {
          const compressed = data.subarray(nullPos + 2);
          try {
            const inflated = await inflateBytes(compressed);
            textData[key] = bytesToLatin1(inflated);
          } catch {
            // Skip unreadable zTXt payload gracefully
          }
        }
      }
    } else if (type === 'iTXt') {
      const null1 = data.indexOf(0, 0);
      if (null1 > 0 && null1 + 3 <= data.length) {
        const key = bytesToUtf8(data.subarray(0, null1)).trim();
        let pos = null1 + 1;
        const compressionFlag = data[pos++];
        const compressionMethod = data[pos++];
        const null2 = data.indexOf(0, pos);
        if (null2 !== -1) pos = null2 + 1;
        const null3 = data.indexOf(0, pos);
        if (null3 !== -1) pos = null3 + 1;

        let textBytes: Uint8Array | null = data.subarray(pos);
        if (compressionFlag === 1) {
          if (compressionMethod !== 0) {
            textBytes = null;
          } else {
            try {
              textBytes = await inflateBytes(textBytes);
            } catch {
              textBytes = null;
            }
          }
        }
        if (key && textBytes) {
          textData[key] = bytesToUtf8(textBytes);
        }
      }
    }

    offset += 12 + length;
    if (type === 'IEND' || chunkCount > 10000) break;
  }

  return textData;
}

// ---------------------------------------------------------------------------
// ComfyUI JSON & prompt graph traversal helpers
// ---------------------------------------------------------------------------

const PRIMARY_SAMPLER_TYPES = new Set([
  'KSampler',
  'KSamplerAdvanced',
  'SamplerCustom',
  'SamplerCustomAdvanced',
  'KSampler (Efficient)',
  'KSampler Adv. (Efficient)',
  'KSampler Pipe (Efficient)',
]);

const SAMPLER_CLASS_TYPES = new Set([
  'KSampler',
  'KSamplerAdvanced',
  'SamplerCustom',
  'SamplerCustomAdvanced',
  'KSamplerSelect',
  'SamplerDPMPP_2M_SDE',
  'SamplerDPMPP_SDE',
  'FaceDetailer',
  'UltimateSDUpscale',
  'KSampler (Efficient)',
  'KSampler Adv. (Efficient)',
  'KSampler Pipe (Efficient)',
]);

const TEXT_ENCODE_TYPES = new Set([
  'CLIPTextEncode',
  'CLIPTextEncodeSDXL',
  'CLIPTextEncodeSDXLRefiner',
  'BNK_CLIPTextEncodeAdvanced',
  'CLIPTextEncodeControlnet',
  'Text Encode (Prompt)',
  'StringFunction|pysssss',
]);

const SKIP_PASSTHROUGH_KEYS = new Set(['model', 'vae', 'clip', 'image', 'latent', 'mask', 'ipadapter']);

/**
 * ComfyUI (and some custom nodes) occasionally write bare NaN / Infinity / -Infinity
 * into prompt JSON. Python json.loads accepts them; strict JSON.parse does not.
 * Preserves string literals untouched and sanitizes bare non-standard tokens to null.
 */
export function sanitizeComfyJSON(str: string): string {
  if (typeof str !== 'string') return str;
  return str.replace(/"(?:\\.|[^"\\])*"|-Infinity\b|\b(?:Infinity|NaN)\b/g, (match) =>
    match.startsWith('"') ? match : 'null'
  );
}

function isLinkArray(val: unknown): val is [string | number, ...unknown[]] {
  return (
    Array.isArray(val) &&
    val.length >= 1 &&
    (typeof val[0] === 'string' || typeof val[0] === 'number')
  );
}

function extractDirectNodeText(inputs: Record<string, unknown>): string | null {
  if (typeof inputs.text === 'string') {
    return inputs.text;
  }
  const textG = typeof inputs.text_g === 'string' ? inputs.text_g.trim() : '';
  const textL = typeof inputs.text_l === 'string' ? inputs.text_l.trim() : '';
  if (textG || textL) {
    if (textG && textL && textG !== textL) {
      return `${textG}, ${textL}`;
    }
    return textG || textL;
  }
  for (const key of ['string', 'prompt', 'positive', 'negative', 'text_positive', 'text_negative', 'value']) {
    if (typeof inputs[key] === 'string' && (inputs[key] as string).length > 0) {
      return inputs[key] as string;
    }
  }
  return null;
}

/**
 * Follow a ComfyUI link [nodeId, outputIndex] to the text value of a CLIPTextEncode or string node.
 * Recurses through passthrough, conditioning, switch, or string concatenation nodes.
 */
export function resolveTextFromLink(
  prompt: ComfyPromptGraph,
  link: unknown,
  depth = 0,
  visited = new Set<string>()
): string | null {
  if (depth > 12) return null;
  if (!isLinkArray(link)) return null;

  const nodeId = String(link[0]);
  if (visited.has(nodeId)) return null;
  const node = prompt[nodeId];
  if (!node || !node.inputs) return null;

  const nextVisited = new Set(visited);
  nextVisited.add(nodeId);

  const direct = extractDirectNodeText(node.inputs);
  if (direct !== null) {
    return direct;
  }

  // Prioritize prompt/conditioning link fields before falling back to other links
  const prioritizedEntries = Object.entries(node.inputs).sort(([keyA], [keyB]) => {
    const priority = (k: string) => {
      if (['text', 'string', 'prompt', 'positive', 'negative', 'conditioning', 'conditioning_1', 'conditioning_2'].includes(k)) {
        return 0;
      }
      if (SKIP_PASSTHROUGH_KEYS.has(k)) return 2;
      return 1;
    };
    return priority(keyA) - priority(keyB);
  });

  for (const [key, val] of prioritizedEntries) {
    if (SKIP_PASSTHROUGH_KEYS.has(key)) continue;
    if (isLinkArray(val) && prompt[String(val[0])]) {
      const resolved = resolveTextFromLink(prompt, val, depth + 1, nextVisited);
      if (resolved !== null) return resolved;
    }
  }

  return null;
}

function resolveScalarFromInput(
  prompt: ComfyPromptGraph,
  value: unknown,
  depth = 0
): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (depth > 6 || !isLinkArray(value)) return null;

  const linked = prompt[String(value[0])];
  if (!linked?.inputs) return null;
  for (const key of ['value', 'seed', 'noise_seed', 'int', 'float', 'number', 'steps', 'cfg', 'sampler_name', 'scheduler']) {
    const candidate = linked.inputs[key];
    if (typeof candidate === 'string' || typeof candidate === 'number') {
      return candidate;
    }
  }
  return null;
}

function resolveSamplerGuidanceText(
  prompt: ComfyPromptGraph,
  samplerInputs: Record<string, unknown>,
  targetKey: 'positive' | 'negative'
): string | null {
  if (isLinkArray(samplerInputs[targetKey])) {
    return resolveTextFromLink(prompt, samplerInputs[targetKey]);
  }
  // Handle SamplerCustomAdvanced / Guider nodes where positive/negative live behind `guider`
  if (isLinkArray(samplerInputs.guider)) {
    const guider = prompt[String(samplerInputs.guider[0])];
    if (guider?.inputs) {
      if (isLinkArray(guider.inputs[targetKey])) {
        return resolveTextFromLink(prompt, guider.inputs[targetKey]);
      }
      if (targetKey === 'positive' && isLinkArray(guider.inputs.conditioning)) {
        return resolveTextFromLink(prompt, guider.inputs.conditioning);
      }
    }
  }
  return null;
}

/**
 * Walk an API-format ComfyUI prompt graph and extract generation parameters without hardcoded node IDs.
 */
export function extractFromPromptGraph(prompt: ComfyPromptGraph): ComfyExtractionParameters {
  if (!prompt || typeof prompt !== 'object') {
    return {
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
      samplers_found: [],
      error: 'prompt is not a valid object',
    };
  }

  const result: ComfyExtractionParameters = {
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
    samplers_found: [],
  };

  // 1. Index nodes by class_type
  const byType: Record<string, Array<{ id: string; node: ComfyPromptNode }>> = {};
  for (const [id, node] of Object.entries(prompt)) {
    if (!node || typeof node !== 'object' || !node.class_type) continue;
    const t = node.class_type;
    if (!byType[t]) byType[t] = [];
    byType[t].push({ id, node });
  }

  // 2. Model
  const ckptNodes = byType['CheckpointLoaderSimple'] || byType['CheckpointLoader'] || [];
  if (ckptNodes.length > 0 && typeof ckptNodes[0].node.inputs?.ckpt_name === 'string') {
    result.model = ckptNodes[0].node.inputs.ckpt_name;
  }
  if (!result.model) {
    for (const t of [
      'UNETLoader',
      'CheckpointLoaderSimpleShared',
      'ImageOnlyCheckpointLoader',
      'CheckpointLoader|pysssss',
      'Efficient Loader',
      'Eff. Loader SDXL',
    ]) {
      const entry = byType[t]?.[0];
      const candidate = entry?.node.inputs?.ckpt_name || entry?.node.inputs?.unet_name;
      if (typeof candidate === 'string' && candidate) {
        result.model = candidate;
        break;
      }
    }
  }
  if (!result.model) {
    for (const node of Object.values(prompt)) {
      const candidate = node?.inputs?.ckpt_name || node?.inputs?.unet_name;
      if (typeof candidate === 'string' && candidate) {
        result.model = candidate;
        break;
      }
    }
  }

  // 3. Dimensions
  const latentNodes = byType['EmptyLatentImage'] || byType['EmptySD3LatentImage'] || [];
  if (latentNodes.length > 0) {
    const w = latentNodes[0].node.inputs?.width;
    const h = latentNodes[0].node.inputs?.height;
    result.width = typeof w === 'number' ? w : null;
    result.height = typeof h === 'number' ? h : null;
  }

  // 4. CLIP skip
  const clipSkipNodes = byType['CLIPSetLastLayer'] || [];
  if (clipSkipNodes.length > 0) {
    const stop = clipSkipNodes[0].node.inputs?.stop_at_clip_layer;
    result.clip_skip = typeof stop === 'number' ? stop : null;
  }

  // 5. LoRAs
  for (const t of ['LoraLoader', 'LoraLoaderModelOnly', 'LoraLoader|pysssss']) {
    for (const { node } of byType[t] || []) {
      result.loras.push({
        name: node.inputs?.lora_name,
        strength_model: node.inputs?.strength_model,
        strength_clip: node.inputs?.strength_clip,
      });
    }
  }

  // 6. Find sampler nodes (by known class_type OR by positive/negative link arrays)
  const samplerCandidates: Array<{
    id: string;
    node: ComfyPromptNode;
    isPrimarySampler: boolean;
    isKnownSampler: boolean;
    hasPosNeg: boolean;
  }> = [];

  for (const [id, node] of Object.entries(prompt)) {
    if (!node || !node.inputs) continue;
    const cls = node.class_type || '';
    const clsLower = cls.toLowerCase();
    const isPrimarySampler = PRIMARY_SAMPLER_TYPES.has(cls);
    const isKnownSampler =
      SAMPLER_CLASS_TYPES.has(cls) ||
      (clsLower.includes('sampler') &&
        (node.inputs.steps !== undefined || node.inputs.sampler_name !== undefined || node.inputs.guider !== undefined));
    const hasPosNeg =
      isLinkArray(node.inputs.positive) && isLinkArray(node.inputs.negative);

    if (isKnownSampler || hasPosNeg) {
      samplerCandidates.push({ id, node, isPrimarySampler, isKnownSampler, hasPosNeg });
    }
  }

  samplerCandidates.sort((a, b) => {
    const score = (s: typeof a) =>
      (s.isPrimarySampler ? 4 : 0) + (s.isKnownSampler ? 2 : 0) + (s.hasPosNeg ? 1 : 0);
    return score(b) - score(a);
  });

  result.samplers_found = samplerCandidates.map((s) => ({
    id: s.id,
    class_type: s.node.class_type || 'Unknown',
  }));

  // 7. Extract from best sampler (and fill missing fields from secondary samplers if split, e.g. SamplerCustomAdvanced)
  if (samplerCandidates.length > 0) {
    for (const candidate of samplerCandidates) {
      const inputs = candidate.node.inputs || {};
      if (result.seed === null) {
        result.seed = resolveScalarFromInput(prompt, inputs.seed ?? inputs.noise_seed);
      }
      if (result.steps === null) {
        result.steps = resolveScalarFromInput(prompt, inputs.steps);
      }
      if (result.cfg === null) {
        result.cfg = resolveScalarFromInput(prompt, inputs.cfg ?? inputs.cfg_scale);
      }
      if (result.sampler_name === null) {
        const s = resolveScalarFromInput(prompt, inputs.sampler_name ?? inputs.sampler);
        if (typeof s === 'string') result.sampler_name = s;
      }
      if (result.scheduler === null) {
        const sch = resolveScalarFromInput(prompt, inputs.scheduler);
        if (typeof sch === 'string') result.scheduler = sch;
      }
      if (result.denoise === null) {
        result.denoise = resolveScalarFromInput(prompt, inputs.denoise);
      }
      if (result.positive === null) {
        result.positive = resolveSamplerGuidanceText(prompt, inputs, 'positive');
      }
      if (result.negative === null) {
        result.negative = resolveSamplerGuidanceText(prompt, inputs, 'negative');
      }
    }
  }

  // 8. Fallback: if no sampler resolved positive/negative, inspect text-encode nodes sorted longest-first
  if (result.positive === null || result.negative === null) {
    const textEntries: Array<{ text: string }> = [];
    const seenIds = new Set<string>();

    for (const t of TEXT_ENCODE_TYPES) {
      for (const entry of byType[t] || []) {
        seenIds.add(entry.id);
        const text = entry.node.inputs ? extractDirectNodeText(entry.node.inputs) : null;
        if (text !== null && text.trim()) {
          textEntries.push({ text });
        }
      }
    }

    for (const [id, node] of Object.entries(prompt)) {
      if (seenIds.has(id) || !node?.inputs) continue;
      const clsLower = (node.class_type || '').toLowerCase();
      if (clsLower.includes('textencode') || clsLower.includes('prompt')) {
        const text = extractDirectNodeText(node.inputs);
        if (text !== null && text.trim()) {
          textEntries.push({ text });
        }
      }
    }

    textEntries.sort((a, b) => b.text.length - a.text.length);
    if (result.positive === null && textEntries[0]) {
      result.positive = textEntries[0].text;
    }
    if (result.negative === null && textEntries[1]) {
      result.negative = textEntries[1].text;
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Fallbacks: LiteGraph workflow-only, A1111 parameters, NovelAI Comment
// ---------------------------------------------------------------------------

function extractFromLiteGraphWorkflow(rawWorkflow: string): Partial<SourceMetadata> | null {
  try {
    const wf = JSON.parse(sanitizeComfyJSON(rawWorkflow)) as {
      nodes?: Array<{
        id?: number;
        type?: string;
        widgets_values?: unknown[];
      }>;
    };
    if (!wf || !Array.isArray(wf.nodes)) return null;

    const textCandidates: string[] = [];
    let model = '';
    let seed = '';
    let steps = '';
    let cfg = '';
    let sampler = '';
    let scheduler = '';

    for (const node of wf.nodes) {
      if (!node || !node.type || !Array.isArray(node.widgets_values)) continue;
      const t = node.type.toLowerCase();

      if (t.includes('cliptextencode') || t.includes('text encode')) {
        const firstStr = node.widgets_values.find((v): v is string => typeof v === 'string' && v.trim().length > 0);
        if (firstStr) textCandidates.push(firstStr.trim());
      } else if (t.includes('checkpointloader') && typeof node.widgets_values[0] === 'string') {
        model = node.widgets_values[0];
      } else if (t.includes('ksampler')) {
        const wv = node.widgets_values;
        if (typeof wv[0] === 'number' || typeof wv[0] === 'string') seed = String(wv[0]);
        // Standard KSampler widgets: [seed, control_after_generate, steps, cfg, sampler_name, scheduler, denoise]
        if (typeof wv[2] === 'number') steps = String(wv[2]);
        if (typeof wv[3] === 'number') cfg = String(wv[3]);
        if (typeof wv[4] === 'string') sampler = wv[4];
        if (typeof wv[5] === 'string') scheduler = wv[5];
      }
    }

    textCandidates.sort((a, b) => b.length - a.length);
    if (!textCandidates.length && !model && !steps) return null;

    return {
      positivePrompt: textCandidates[0] || '',
      negativePrompt: textCandidates[1] || '',
      model,
      seed,
      steps,
      cfg,
      sampler,
      scheduler,
    };
  } catch {
    return null;
  }
}

function parseA1111Parameters(raw: string): Partial<SourceMetadata> {
  const lines = raw.split(/\r?\n/);
  const negIdx = lines.findIndex((l) => l.startsWith('Negative prompt:'));
  const stepsIdx = lines.findIndex((l) => l.includes('Steps:') && l.includes('Sampler:'));

  const posEnd = negIdx >= 0 ? negIdx : stepsIdx >= 0 ? stepsIdx : lines.length;
  const positivePrompt = lines.slice(0, posEnd).join('\n').trim();
  let negativePrompt = '';
  if (negIdx >= 0) {
    const negEnd = stepsIdx >= 0 ? stepsIdx : lines.length;
    negativePrompt = lines
      .slice(negIdx, negEnd)
      .join('\n')
      .replace(/^Negative prompt:\s*/i, '')
      .trim();
  }

  let steps = '';
  let sampler = '';
  let cfg = '';
  let seed = '';
  let model = '';
  if (stepsIdx >= 0) {
    const paramLine = lines.slice(stepsIdx).join(' ');
    steps = paramLine.match(/Steps:\s*([^,]+)/i)?.[1]?.trim() || '';
    sampler = paramLine.match(/Sampler:\s*([^,]+)/i)?.[1]?.trim() || '';
    cfg = paramLine.match(/CFG scale:\s*([^,]+)/i)?.[1]?.trim() || '';
    seed = paramLine.match(/Seed:\s*([^,]+)/i)?.[1]?.trim() || '';
    model = paramLine.match(/Model:\s*([^,]+)/i)?.[1]?.trim() || '';
  }

  return { positivePrompt, negativePrompt, steps, sampler, cfg, seed, model };
}

function parseNovelAIComment(raw: string): Partial<SourceMetadata> | null {
  try {
    const data = JSON.parse(sanitizeComfyJSON(raw)) as Record<string, unknown>;
    if (!data || typeof data !== 'object' || typeof data.prompt !== 'string') return null;
    return {
      positivePrompt: data.prompt,
      negativePrompt: typeof data.uc === 'string' ? data.uc : '',
      steps: data.steps !== undefined ? String(data.steps) : '',
      cfg: data.scale !== undefined ? String(data.scale) : '',
      seed: data.seed !== undefined ? String(data.seed) : '',
      sampler: typeof data.sampler === 'string' ? data.sampler : '',
    };
  } catch {
    return null;
  }
}

function getChunkValueCaseInsensitive(chunks: Record<string, string>, targetKey: string): string | undefined {
  if (chunks[targetKey] !== undefined) return chunks[targetKey];
  const lower = targetKey.toLowerCase();
  const matchedKey = Object.keys(chunks).find((k) => k.toLowerCase() === lower);
  return matchedKey ? chunks[matchedKey] : undefined;
}

/**
 * Unified standalone entry point matching the ComfyUI PNG Metadata Extractor API.
 */
export async function extractComfyUIFromPNG(
  pngData: ArrayBuffer | Uint8Array
): Promise<ComfyPngExtractionResult> {
  const textChunks = await parsePNGTextChunks(pngData);
  const rawKeys = Object.keys(textChunks);

  const result: ComfyPngExtractionResult = {
    has_metadata: false,
    raw_keys: rawKeys,
    prompt_raw: null,
    workflow_raw: null,
    parameters: null,
    workflow_summary: null,
    error: null,
    warnings: [],
  };

  const promptRaw = getChunkValueCaseInsensitive(textChunks, 'prompt');
  const workflowRaw = getChunkValueCaseInsensitive(textChunks, 'workflow');
  const paramsRaw = getChunkValueCaseInsensitive(textChunks, 'parameters');
  const commentRaw = getChunkValueCaseInsensitive(textChunks, 'Comment');

  if (promptRaw) {
    result.has_metadata = true;
    result.prompt_raw = promptRaw;

    if (/\b(?:-?Infinity|NaN)\b/.test(promptRaw)) {
      result.warnings.push(
        'prompt JSON contained non-standard NaN/Infinity tokens. Sanitized to null.'
      );
    }

    try {
      const promptObj = JSON.parse(sanitizeComfyJSON(promptRaw)) as ComfyPromptGraph;
      result.parameters = extractFromPromptGraph(promptObj);
    } catch (e) {
      result.error = 'Failed to parse prompt JSON: ' + (e instanceof Error ? e.message : String(e));
    }
  }

  if (workflowRaw) {
    result.has_metadata = true;
    result.workflow_raw = workflowRaw;
    try {
      const wf = JSON.parse(sanitizeComfyJSON(workflowRaw)) as {
        id?: unknown;
        last_node_id?: unknown;
        last_link_id?: unknown;
        nodes?: unknown[];
        version?: unknown;
        extra?: { frontendVersion?: unknown };
      };
      result.workflow_summary = {
        id: wf.id ?? null,
        last_node_id: wf.last_node_id ?? null,
        last_link_id: wf.last_link_id ?? null,
        node_count: Array.isArray(wf.nodes) ? wf.nodes.length : null,
        version: wf.version ?? null,
        frontendVersion: wf.extra?.frontendVersion ?? null,
      };
    } catch (e) {
      result.workflow_summary = { error: e instanceof Error ? e.message : String(e) };
    }
  }

  if (paramsRaw) {
    result.has_metadata = true;
    result.a1111_parameters = paramsRaw;
  }
  if (commentRaw) {
    result.comment = commentRaw;
    if (!result.has_metadata && commentRaw.trim().startsWith('{')) {
      result.has_metadata = true;
    }
  }

  if (!result.has_metadata) {
    result.error = result.error || 'No ComfyUI metadata (prompt / workflow) found in PNG text chunks';
  }

  return result;
}

// ---------------------------------------------------------------------------
// App import entry point
// ---------------------------------------------------------------------------

export async function parseImportedImageFile(file: File): Promise<ParsedImageResult> {
  const buffer = await file.arrayBuffer();
  const isPngBuffer = hasPngSignature(buffer);
  const resolvedMime =
    file.type ||
    (isPngBuffer
      ? 'image/png'
      : file.name.toLowerCase().endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg');
  // Create a detached in-memory Blob copy so preview and storage never depend on the disk File handle
  const imageBlob = new Blob([buffer], { type: resolvedMime });
  const previewUrl = URL.createObjectURL(imageBlob);
  const [fileHash, dims] = await Promise.all([
    computeBufferHash(buffer, file.size),
    measureImageDimensions(previewUrl),
  ]);

  const emptyMeta: SourceMetadata = {
    positivePrompt: '',
    negativePrompt: '',
    model: '',
    sampler: '',
    steps: '',
    cfg: '',
    seed: '',
    scheduler: '',
    rawPromptJson: '',
    rawWorkflowJson: '',
    extractionStatus: 'none',
    extractionNote:
      'No embedded ComfyUI metadata found in file. You can enter prompt metadata manually.',
  };

  try {
    const isPng =
      hasPngSignature(buffer) ||
      file.type === 'image/png' ||
      file.name.toLowerCase().endsWith('.png');

    if (!isPng || !hasPngSignature(buffer)) {
      return {
        fileName: file.name,
        fileHash,
        mimeType: file.type || 'image/jpeg',
        fileSize: file.size,
        width: dims.width,
        height: dims.height,
        previewUrl,
        imageBlob,
        sourceMetadata: {
          ...emptyMeta,
          extractionNote:
            'Non-PNG image imported cleanly. Embedded PNG ComfyUI chunks are not present; enter prompt details manually if needed.',
        },
      };
    }

    const extracted = await extractComfyUIFromPNG(buffer);
    if (!extracted.has_metadata) {
      return {
        fileName: file.name,
        fileHash,
        mimeType: file.type || 'image/png',
        fileSize: file.size,
        width: dims.width,
        height: dims.height,
        previewUrl,
        imageBlob,
        sourceMetadata: emptyMeta,
      };
    }

    let positivePrompt = extracted.parameters?.positive || '';
    let negativePrompt = extracted.parameters?.negative || '';
    let model = extracted.parameters?.model || '';
    let sampler = extracted.parameters?.sampler_name || '';
    let steps =
      extracted.parameters?.steps !== null && extracted.parameters?.steps !== undefined
        ? String(extracted.parameters.steps)
        : '';
    let cfg =
      extracted.parameters?.cfg !== null && extracted.parameters?.cfg !== undefined
        ? String(extracted.parameters.cfg)
        : '';
    let seed =
      extracted.parameters?.seed !== null && extracted.parameters?.seed !== undefined
        ? String(extracted.parameters.seed)
        : '';
    let scheduler = extracted.parameters?.scheduler || '';

    // Fallback 1: parameters chunk (could be A1111 text OR embedded ComfyUI JSON)
    if (!positivePrompt.trim() && extracted.a1111_parameters) {
      const trimmedParams = extracted.a1111_parameters.trim();
      if (trimmedParams.startsWith('{')) {
        try {
          const graph = JSON.parse(sanitizeComfyJSON(trimmedParams)) as ComfyPromptGraph;
          const fromParamsGraph = extractFromPromptGraph(graph);
          positivePrompt = fromParamsGraph.positive || positivePrompt;
          negativePrompt = fromParamsGraph.negative || negativePrompt;
          model = fromParamsGraph.model || model;
          sampler = fromParamsGraph.sampler_name || sampler;
          steps = fromParamsGraph.steps !== null ? String(fromParamsGraph.steps) : steps;
          cfg = fromParamsGraph.cfg !== null ? String(fromParamsGraph.cfg) : cfg;
          seed = fromParamsGraph.seed !== null ? String(fromParamsGraph.seed) : seed;
          scheduler = fromParamsGraph.scheduler || scheduler;
        } catch {
          const a1111 = parseA1111Parameters(trimmedParams);
          positivePrompt = a1111.positivePrompt || positivePrompt;
          negativePrompt = a1111.negativePrompt || negativePrompt;
          model = a1111.model || model;
          sampler = a1111.sampler || sampler;
          steps = a1111.steps || steps;
          cfg = a1111.cfg || cfg;
          seed = a1111.seed || seed;
        }
      } else {
        const a1111 = parseA1111Parameters(trimmedParams);
        positivePrompt = a1111.positivePrompt || positivePrompt;
        negativePrompt = a1111.negativePrompt || negativePrompt;
        model = a1111.model || model;
        sampler = a1111.sampler || sampler;
        steps = a1111.steps || steps;
        cfg = a1111.cfg || cfg;
        seed = a1111.seed || seed;
      }
    }

    // Fallback 2: LiteGraph workflow-only PNG
    if (!positivePrompt.trim() && extracted.workflow_raw) {
      const wfMeta = extractFromLiteGraphWorkflow(extracted.workflow_raw);
      if (wfMeta) {
        positivePrompt = wfMeta.positivePrompt || positivePrompt;
        negativePrompt = wfMeta.negativePrompt || negativePrompt;
        model = wfMeta.model || model;
        sampler = wfMeta.sampler || sampler;
        steps = wfMeta.steps || steps;
        cfg = wfMeta.cfg || cfg;
        seed = wfMeta.seed || seed;
        scheduler = wfMeta.scheduler || scheduler;
      }
    }

    // Fallback 3: NovelAI JSON Comment
    if (!positivePrompt.trim() && extracted.comment) {
      const nai = parseNovelAIComment(extracted.comment);
      if (nai) {
        positivePrompt = nai.positivePrompt || positivePrompt;
        negativePrompt = nai.negativePrompt || negativePrompt;
        sampler = nai.sampler || sampler;
        steps = nai.steps || steps;
        cfg = nai.cfg || cfg;
        seed = nai.seed || seed;
      }
    }

    const hasPositive = Boolean(positivePrompt.trim());
    const hasWorkflow = Boolean(extracted.workflow_raw || extracted.prompt_raw);

    return {
      fileName: file.name,
      fileHash,
      mimeType: file.type || 'image/png',
      fileSize: file.size,
      width: dims.width,
      height: dims.height,
      previewUrl,
      imageBlob,
      sourceMetadata: {
        positivePrompt,
        negativePrompt,
        model,
        sampler,
        steps,
        cfg,
        seed,
        scheduler,
        rawPromptJson: extracted.prompt_raw || '',
        rawWorkflowJson: extracted.workflow_raw || '',
        extractionStatus: hasPositive ? 'success' : hasWorkflow ? 'partial' : 'none',
        extractionNote: hasPositive
          ? 'ComfyUI prompt and generation metadata extracted cleanly.'
          : hasWorkflow
          ? 'Workflow JSON found, but no direct Positive Prompt text node could be resolved. Review or enter prompt manually.'
          : 'PNG metadata chunks present, but no ComfyUI prompt fields found.',
      },
    };
  } catch (err) {
    return {
      fileName: file.name,
      fileHash,
      mimeType: file.type || 'image/png',
      fileSize: file.size,
      width: dims.width,
      height: dims.height,
      previewUrl,
      imageBlob,
      sourceMetadata: {
        ...emptyMeta,
        extractionStatus: 'error',
        extractionNote: `Metadata inspection encountered an issue (${
          err instanceof Error ? err.message : 'unknown error'
        }). Original image preserved; enter prompt manually.`,
      },
    };
  }
}
