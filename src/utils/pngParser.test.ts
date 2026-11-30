import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  extractComfyUIFromPNG,
  extractFromPromptGraph,
  parsePNGTextChunks,
  sanitizeComfyJSON,
} from './pngParser';
import { ensureDetachedBlob } from '../db/indexedDb';
import {
  parseCharacterAndFranchiseFromTags,
  parsePromptToFourBlocks,
} from './promptEngine';

function buildPngWithChunks(chunks: Array<{ type: string; data: Uint8Array }>): Uint8Array {
  const sig = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  // Minimal 1x1 IHDR (13 bytes)
  const ihdrData = Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const allChunks = [{ type: 'IHDR', data: ihdrData }, ...chunks, { type: 'IEND', data: new Uint8Array(0) }];

  const parts: Uint8Array[] = [sig];
  for (const chunk of allChunks) {
    const buf = new Uint8Array(12 + chunk.data.length);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, chunk.data.length, false);
    for (let i = 0; i < 4; i++) {
      buf[4 + i] = chunk.type.charCodeAt(i);
    }
    buf.set(chunk.data, 8);
    // CRC bytes left zero (PNG text chunk reader does not enforce CRC on extraction)
    parts.push(buf);
  }

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function makeTextChunk(keyword: string, text: string): { type: string; data: Uint8Array } {
  const data = new Uint8Array(keyword.length + 1 + text.length);
  for (let i = 0; i < keyword.length; i++) data[i] = keyword.charCodeAt(i) & 0xff;
  data[keyword.length] = 0;
  for (let i = 0; i < text.length; i++) data[keyword.length + 1 + i] = text.charCodeAt(i) & 0xff;
  return { type: 'tEXt', data };
}

function makeZtxtChunk(keyword: string, text: string): { type: string; data: Uint8Array } {
  const rawBytes = Uint8Array.from(Array.from(text).map((c) => c.charCodeAt(0) & 0xff));
  const compressed = deflateSync(rawBytes);
  const data = new Uint8Array(keyword.length + 2 + compressed.length);
  for (let i = 0; i < keyword.length; i++) data[i] = keyword.charCodeAt(i) & 0xff;
  data[keyword.length] = 0; // null separator
  data[keyword.length + 1] = 0; // compressionMethod = 0 (zlib/deflate)
  data.set(compressed, keyword.length + 2);
  return { type: 'zTXt', data };
}

function makeItxtChunk(
  keyword: string,
  text: string,
  compressed: boolean
): { type: string; data: Uint8Array } {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(keyword);
  const textRaw = enc.encode(text);
  const payload = compressed ? deflateSync(textRaw) : textRaw;
  // keyword \0 compFlag compMethod \0 \0 payload
  const data = new Uint8Array(keyBytes.length + 1 + 2 + 2 + payload.length);
  data.set(keyBytes, 0);
  let pos = keyBytes.length;
  data[pos++] = 0;
  data[pos++] = compressed ? 1 : 0;
  data[pos++] = 0;
  data[pos++] = 0; // empty language tag
  data[pos++] = 0; // empty translated keyword
  data.set(payload, pos);
  return { type: 'iTXt', data };
}

test('sanitizeComfyJSON converts bare NaN/Infinity tokens to null without altering string literals', () => {
  const raw = '{"1":{"inputs":{"value":NaN,"max":Infinity,"min":-Infinity,"text":"keep NaN and Infinity inside prompt"}}}';
  const parsed = JSON.parse(sanitizeComfyJSON(raw));
  assert.equal(parsed['1'].inputs.value, null);
  assert.equal(parsed['1'].inputs.max, null);
  assert.equal(parsed['1'].inputs.min, null);
  assert.equal(parsed['1'].inputs.text, 'keep NaN and Infinity inside prompt');
});

test('extractComfyUIFromPNG handles NaN in tEXt prompt and integrates with 4-block organizer', async () => {
  const comfyPrompt = `{
    "3": {
      "class_type": "KSampler",
      "inputs": {
        "seed": 424242,
        "steps": 28,
        "cfg": 6.5,
        "sampler_name": "euler_ancestral",
        "scheduler": "normal",
        "denoise": 1,
        "positive": ["6", 0],
        "negative": ["7", 0]
      }
    },
    "4": {
      "class_type": "CheckpointLoaderSimple",
      "inputs": { "ckpt_name": "illustrious_v3.safetensors" }
    },
    "6": {
      "class_type": "CLIPTextEncode",
      "inputs": {
        "text": "masterpiece, best quality BREAK 1girl, (android 18 (dragon ball):1.1), blue denim jacket BREAK standing, smiling BREAK sunlit city rooftop"
      }
    },
    "7": {
      "class_type": "CLIPTextEncode",
      "inputs": { "text": "worst quality, lowres" }
    },
    "12": {
      "class_type": "LoadImage",
      "inputs": { "width": NaN, "height": Infinity }
    }
  }`;

  const png = buildPngWithChunks([makeTextChunk('prompt', comfyPrompt)]);
  const extracted = await extractComfyUIFromPNG(png);

  assert.equal(extracted.has_metadata, true);
  assert.equal(extracted.error, null);
  assert.ok(extracted.warnings.length > 0);
  assert.equal(extracted.parameters?.model, 'illustrious_v3.safetensors');
  assert.equal(extracted.parameters?.steps, 28);
  assert.equal(extracted.parameters?.cfg, 6.5);
  assert.equal(extracted.parameters?.seed, 424242);
  assert.equal(extracted.parameters?.sampler_name, 'euler_ancestral');
  assert.match(extracted.parameters?.positive || '', /android 18/);
  assert.equal(extracted.parameters?.negative, 'worst quality, lowres');

  // Verify Neon Atelier's 4-block organizer & character recognition consume it seamlessly
  const blocks = parsePromptToFourBlocks(extracted.parameters?.positive || '');
  assert.equal(blocks.quality, 'masterpiece, best quality');
  assert.equal(blocks.characterAttire, '1girl, (android 18 (dragon ball):1.1), blue denim jacket');
  assert.equal(blocks.bpe, 'standing, smiling');
  assert.equal(blocks.bgLighting, 'sunlit city rooftop');

  const proposal = parseCharacterAndFranchiseFromTags(blocks.characterAttire);
  assert.equal(proposal.characterName, 'Android 18');
  assert.equal(proposal.franchiseName, 'Dragon Ball');
});

test('parsePNGTextChunks decompresses large zTXt and compressed UTF-8 iTXt without stream deadlock', async () => {
  const paddingTags = Array.from({ length: 800 }, (_, i) => `tag_${i}`).join(', ');
  const bigPrompt = JSON.stringify({
    '10': {
      class_type: 'CLIPTextEncode',
      inputs: { text: `masterpiece, (videl (dragon ball):1.2), cafe apron, ${paddingTags}` },
    },
    '11': {
      class_type: 'CLIPTextEncode',
      inputs: { text: 'bad anatomy' },
    },
    '20': {
      class_type: 'KSampler',
      inputs: { positive: ['10', 0], negative: ['11', 0], steps: 20, cfg: 7, seed: 99 },
    },
  });

  const utf8Note = 'Café scene — テスト';
  const pngZtxt = buildPngWithChunks([makeZtxtChunk('prompt', bigPrompt), makeItxtChunk('Comment', utf8Note, true)]);
  const chunks = await parsePNGTextChunks(pngZtxt);
  assert.equal(chunks.Comment, utf8Note);

  const extracted = await extractComfyUIFromPNG(pngZtxt);
  assert.equal(extracted.has_metadata, true);
  assert.ok((extracted.parameters?.positive || '').includes('videl (dragon ball)'));
  assert.equal(extracted.parameters?.negative, 'bad anatomy');

  const pngCompressedItxt = buildPngWithChunks([makeItxtChunk('prompt', bigPrompt, true)]);
  const extractedItxt = await extractComfyUIFromPNG(pngCompressedItxt);
  assert.ok((extractedItxt.parameters?.positive || '').includes('cafe apron'));
});

test('extractFromPromptGraph traverses custom samplers, SamplerCustomAdvanced/CFGGuider, passthrough nodes, and longest fallback', () => {
  const customGraph = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'flux1-dev.safetensors' } },
    '2': { class_type: 'CLIPTextEncodeSDXL', inputs: { text_g: '1girl, bulma (dragon ball)', text_l: 'white lab coat' } },
    '3': { class_type: 'ConditioningConcat', inputs: { conditioning_to: [2, 0] } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: 'blurry' } },
    '5': { class_type: 'CFGGuider', inputs: { positive: ['3', 0], negative: ['4', 0], cfg: 4.5 } },
    '6': { class_type: 'SamplerCustomAdvanced', inputs: { guider: ['5', 0], noise_seed: 777, steps: 24, sampler_name: 'dpmpp_2m', scheduler: 'karras' } },
    '7': { class_type: 'FaceDetailer', inputs: { positive: ['3', 0], negative: ['4', 0], steps: 10, seed: 111 } },
  };

  const res = extractFromPromptGraph(customGraph);
  assert.equal(res.model, 'flux1-dev.safetensors');
  assert.equal(res.positive, '1girl, bulma (dragon ball), white lab coat');
  assert.equal(res.negative, 'blurry');
  assert.equal(res.seed, 777);
  assert.equal(res.steps, 24);
  assert.equal(res.sampler_name, 'dpmpp_2m');

  // No sampler links -> fallback sorts CLIPTextEncode by length descending so longest is positive
  const unlinkedGraph = {
    '1': { class_type: 'CLIPTextEncode', inputs: { text: 'worst quality' } },
    '2': { class_type: 'BNK_CLIPTextEncodeAdvanced', inputs: { text: 'masterpiece, best quality, 1girl, spider-gwen, hood up' } },
  };
  const fallback = extractFromPromptGraph(unlinkedGraph);
  assert.equal(fallback.positive, 'masterpiece, best quality, 1girl, spider-gwen, hood up');
  assert.equal(fallback.negative, 'worst quality');
});

test('ensureDetachedBlob converts File handles into standalone Blob copies preserving bytes and MIME type', async () => {
  const payload = Uint8Array.from([137, 80, 78, 71, 1, 2, 3, 4]);
  const file = new File([payload], 'disk-ref.png', { type: 'image/png' });
  assert.equal(file instanceof File, true);

  const detached = await ensureDetachedBlob(file);
  assert.equal(detached instanceof File, false);
  assert.equal(detached.constructor.name, 'Blob');
  assert.equal(detached.type, 'image/png');
  assert.deepEqual(new Uint8Array(await detached.arrayBuffer()), payload);

  // Already-detached Blob passes through unchanged
  const same = await ensureDetachedBlob(detached);
  assert.equal(same, detached);
});

