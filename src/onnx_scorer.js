// Browser ONNX Runtime Web scorer for Qwen3.5-0.8B-Base (Q4) with baked last-token circuit hooks.
// Implements Opal's exact scorer contract:
//   score(text) -> Promise<{
//     tokens: [{ text, bits, expected }],
//     verdict: 'keysmash' | 'salad' | 'bullshit' | 'actual',
//     features: Float32Array,
//     timings: { tokenizeMs, inferMs, provider:activeProvider }
//   }>

const EOS_START_TOKEN_ID = 248044; // <|endoftext|>
const LN2 = Math.LN2;

let ortPromise = null;
let sessionPromise = null;
let tokenizerPromise = null;
let activeProvider = 'unknown';

// The Q4 embedding gather uses half precision even if session creation succeeds.
async function supportsGraphGPU() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    return adapter?.features.has('shader-f16') === true;
  } catch { return false; }
}

async function loadOrt(cpuOnly) {
  if (!ortPromise) {
    ortPromise = cpuOnly ? import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs') : import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs');
  }
  return ortPromise;
}

// User text must never inject model controls. Split reserved tokens into
// ordinary vocabulary pieces, preserving exactly what the player typed.
function playerIds(tokenizer, text) {
  const encode = s => tokenizer.encode(s, {add_special_tokens:false});
  return encode(text).flatMap(id => {
    if (id < EOS_START_TOKEN_ID) return id;
    const literal = tokenizer.decode([id], {skip_special_tokens:false});
    return [...encode(literal.slice(0,1)), ...encode(literal.slice(1))];
  });
}

async function loadTokenizer(baseUrl) {
  if (!tokenizerPromise) {
    tokenizerPromise = (async () => {
      const { PreTrainedTokenizer } = await import(
        'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js'
      );
      const [tokJson, tokCfg] = await Promise.all([
        cachedJSON(`${baseUrl}/tokenizer.json`),
        cachedJSON(`${baseUrl}/tokenizer_config.json`),
      ]);
      return new PreTrainedTokenizer(tokJson, tokCfg);
    })();
  }
  return tokenizerPromise;
}

export function resetSession() {
  sessionPromise = null;
}

export async function initModel({
  modelUrl = '/onnx_out/qwen35_08b_q4.onnx',
  tokenizerBaseUrl = '/onnx_out',
  preferWebGPU = true,
  forceProvider = null,
  onStatus = () => {},
} = {}) {
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    onStatus('loading runtime + tokenizer');
    const gpu = forceProvider !== 'wasm' && preferWebGPU && await supportsGraphGPU();
    const [ort, tokenizer] = await Promise.all([loadOrt(!gpu), loadTokenizer(tokenizerBaseUrl)]);
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 4, 4) : 1;

    onStatus('fetching Q4 model (~624 MB, cached after first load)');
    let modelBytes = await fetchModelCached(modelUrl);
    const providers = gpu ? ['webgpu', 'wasm'] : ['wasm'];
    const create = async (bytes,ep) => {
      if (ep === 'wasm' && typeof DecompressionStream === 'function') {
        // Parse only the small graph in WASM. Read tensors from the original
        // download instead of copying the entire protobuf into the WASM heap.
        const packed = Uint8Array.from(atob('__CPU_GRAPH__'), c=>c.charCodeAt(0));
        const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
        const graph = new Uint8Array(await new Response(stream).arrayBuffer());
        const cpuSession = await ort.InferenceSession.create(graph, {
          externalData: [{path:'weights.bin',data:bytes}],
          executionProviders: [ep], graphOptimizationLevel:'disabled',
          enableCpuMemArena:false, enableMemPattern:false,
          extra: {session: {disable_prepacking: '1'}},
        });
        discardBuffer(bytes);
        return cpuSession;
      }
      return ort.InferenceSession.create(applyLens(bytes), {
      executionProviders: [ep],
      graphOptimizationLevel: ep === 'wasm' ? 'disabled' : 'all',
      ...(ep === 'wasm' ? {enableCpuMemArena:false, enableMemPattern:false} : {}),
      });
    };
    let session = null;
    for (const ep of providers) {
      try {
        onStatus(`compiling session (${ep})`);
        session = await create(modelBytes, ep);
        activeProvider = ep;
        break;
      } catch (err) {
        // GPU lens edits were in-place. Restore the original offsets for CPU.
        if (ep === 'webgpu') {
          modelBytes = null;
          modelBytes = await fetchModelCached(modelUrl);
        }
        console.warn(`[onnx_scorer] ${ep} failed, trying fallback:`, err);
      }
    }
    if (!session) throw new Error('No ONNX Runtime Web execution provider succeeded');
    onStatus(`ready (${activeProvider})`);
    modelBytes = null;
    // Inference is serialized by the game queue. Retry the same input on CPU
    // if a driver rejects a shader at first dispatch, then stay there.
    async function run(feeds) {
      try { return await session.run(feeds); }
      catch (error) {
        if (activeProvider !== 'webgpu') throw error;
        console.warn('WebGPU inference failed. Switching to CPU.', error);
        activeProvider = 'wasm';
        loading.hidden = false;
        downloadMessage('Switching to CPU...');
        try {
          await session.release().catch(()=>{});
          session = await create(await fetchModelCached(modelUrl), 'wasm');
          return await session.run(feeds);
        } finally { loading.hidden = true; }
      }
    }
    return { ort, run, tokenizer };

  })();
  return sessionPromise;
}

const VERDICT_LABELS = ['keysmash', 'salad', 'bullshit', 'actual'];

// v3 margins already include the thresholds. Use signs for the hard
// cascade and conditional probabilities only for the soft readout.
function decodeVerdict(logits) {
  const [spam, grammar, actual] = logits;
  const idx = spam >= 0 ? 0 : grammar < 0 ? 1 : actual >= 0 ? 3 : 2;
  const [k, g, a] = [.55, .60, .65].map((threshold, i) =>
    1 / (1 + Math.exp(-logits[i]) * (1 - threshold) / threshold));
  const probs = [k, (1-k)*(1-g), (1-k)*g*(1-a), (1-k)*g*a];
  return { verdict: VERDICT_LABELS[idx], confidence: probs[idx], probs };
}

export async function score(text, opts = {}) {
  const { ort, run, tokenizer } = await initModel(opts);

  const tTok0 = performance.now();
  const encodedIds = playerIds(tokenizer, text);
  const ids = [EOS_START_TOKEN_ID, ...encodedIds].slice(0, 64);
  const tokenizeMs = performance.now() - tTok0;

  const inputTensor = new ort.Tensor(
    'int64',
    BigInt64Array.from(ids, id => BigInt(id)),
    [1, ids.length]
  );

  const tInf0 = performance.now();
  const out = await run({ input_ids: inputTensor });
  const inferMs = performance.now() - tInf0;

  const logprobs = out.token_logprobs.data; // Float32Array [seq_len - 1]
  const expectedIds = out.expected_ids.data; // BigInt64Array [seq_len - 1]
  const circuitLogits = out.circuit_logits.data; // Float32Array [3]
  const features = out.circuit_acts.data; // Float32Array [19]

  const tokens = [];
  for (let i = 0; i < logprobs.length; i++) {
    const tokId = ids[i + 1];
    const expId = Number(expectedIds[i]);
    const tokText = tokenizer.decode([tokId], { skip_special_tokens: false });
    const expText = expId === EOS_START_TOKEN_ID ? '' : tokenizer.decode([expId], { skip_special_tokens: true });
    const bits = -logprobs[i] / LN2;
    tokens.push({
      text: tokText,
      bits,
      expected: expText.trim() || undefined,
    });
  }

  const { verdict, confidence, probs } = decodeVerdict(circuitLogits);
  const probsObj = {
    keysmash: probs[0],
    salad: probs[1],
    bullshit: probs[2],
    actual: probs[3],
  };
  return {
    tokens,
    verdict,
    confidence,
    probs: probsObj,
    units: Array.from(features),
    features,
    timings: { tokenizeMs, inferMs, provider:activeProvider },
  };
}

// Opal's lens.js live-typing contract:
//   classify(text) -> Promise<{ probs: { keysmash, salad, bullshit, actual }, units: [19 floats] }>
// Runs raw unprompted (no <|endoftext|>) when len >= 2, matching the v3 training spec.
export async function classify(text, opts = {}) {
  const { ort, run, tokenizer } = await initModel(opts);
  const encodedIds = playerIds(tokenizer, text);
  if (encodedIds.length === 0) {
    return {
      probs: { keysmash: 0.25, salad: 0.25, bullshit: 0.25, actual: 0.25 },
      units: new Array(19).fill(0),
    };
  }
  const ids = (encodedIds.length === 1 ? [EOS_START_TOKEN_ID, ...encodedIds] : encodedIds).slice(0, 64);
  const inputTensor = new ort.Tensor(
    'int64',
    BigInt64Array.from(ids, id => BigInt(id)),
    [1, ids.length]
  );
  const out = await run({ input_ids: inputTensor });
  const { probs, verdict } = decodeVerdict(out.circuit_logits.data);
  return {
    verdict,
    probs: {
      keysmash: probs[0],
      salad: probs[1],
      bullshit: probs[2],
      actual: probs[3],
    },
    units: Array.from(out.circuit_acts.data),
  };
}
