// Browser ONNX Runtime Web scorer for Qwen3.5-0.8B-Base (Q4) with baked last-token circuit hooks.
// Implements Opal's exact scorer contract:
//   score(text) -> Promise<{
//     tokens: [{ text, bits, expected }],
//     verdict: 'keysmash' | 'salad' | 'bullshit' | 'actual',
//     features: Float32Array,
//     timings: { tokenizeMs, inferMs, provider }
//   }>

const EOS_START_TOKEN_ID = 248044; // <|endoftext|>
const LN2 = Math.LN2;

let ortPromise = null;
let sessionPromise = null;
let tokenizerPromise = null;
let activeProvider = 'unknown';

async function loadOrt() {
  if (!ortPromise) {
    ortPromise = useCPU ? import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs') : import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs');
  }
  return ortPromise;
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
    const [ort, tokenizer] = await Promise.all([loadOrt(), loadTokenizer(tokenizerBaseUrl)]);
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 4, 4) : 1;

    onStatus('fetching Q4 model (~624 MB, cached after first load)');
    const modelBytes = await fetchModelCached(modelUrl);

    const providers = forceProvider
      ? [forceProvider]
      : (preferWebGPU && navigator.gpu ? ['webgpu', 'wasm'] : ['wasm']);
    let session = null;
    for (const ep of providers) {
      try {
        onStatus(`compiling session (${ep})`);
        session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: [ep],
          graphOptimizationLevel: useCPU ? 'disabled' : 'all',
          ...(useCPU ? {enableCpuMemArena:false, enableMemPattern:false} : {}),
        });
        activeProvider = ep;
        break;
      } catch (err) {
        console.warn(`[onnx_scorer] ${ep} failed, trying fallback:`, err);
      }
    }
    if (!session) throw new Error('No ONNX Runtime Web execution provider succeeded');
    onStatus(`ready (${activeProvider})`);
    return { ort, session, tokenizer, provider: activeProvider };
  })();
  return sessionPromise;
}

const VERDICT_LABELS = ['keysmash', 'salad', 'bullshit', 'actual'];

// The first logit is a binary gate. Only the remaining three compete.
function decodeVerdict(logits) {
  const ks = 1 / (1 + Math.exp(-logits[0]));
  const best = Math.max(logits[1], logits[2], logits[3]);
  const rest = Array.from(logits.slice(1), x => Math.exp(x - best));
  const sum = rest.reduce((a,b) => a+b, 0);
  const probs = [ks, ...rest.map(x => (1-ks)*x/sum)];
  const idx = logits[0] > 0 ? 0 : 1 + rest.indexOf(Math.max(...rest));
  return { verdict: VERDICT_LABELS[idx], confidence: probs[idx], probs };
}

export async function score(text, opts = {}) {
  const { ort, session, tokenizer, provider } = await initModel(opts);

  const tTok0 = performance.now();
  const encodedIds = tokenizer.encode(text, { add_special_tokens: false });
  const ids = [EOS_START_TOKEN_ID, ...encodedIds].slice(0, 64);
  const tokenizeMs = performance.now() - tTok0;

  const inputTensor = new ort.Tensor(
    'int64',
    BigInt64Array.from(ids, id => BigInt(id)),
    [1, ids.length]
  );

  const tInf0 = performance.now();
  const out = await session.run({ input_ids: inputTensor });
  const inferMs = performance.now() - tInf0;

  const logprobs = out.token_logprobs.data; // Float32Array [seq_len - 1]
  const expectedIds = out.expected_ids.data; // BigInt64Array [seq_len - 1]
  const circuitLogits = out.circuit_logits.data; // Float32Array [4]
  const features = out.circuit_acts.data; // Float32Array [15]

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
    timings: { tokenizeMs, inferMs, provider },
  };
}

// Opal's lens.js live-typing contract:
//   classify(text) -> Promise<{ probs: { keysmash, salad, bullshit, actual }, units: [15 floats] }>
// Runs raw unprompted (no <|endoftext|>) when len >= 2, matching the circuit's 96% training spec.
export async function classify(text, opts = {}) {
  const { ort, session, tokenizer } = await initModel(opts);
  const encodedIds = tokenizer.encode(text, { add_special_tokens: false });
  if (encodedIds.length === 0) {
    return {
      probs: { keysmash: 0.25, salad: 0.25, bullshit: 0.25, actual: 0.25 },
      units: new Array(15).fill(0),
    };
  }
  const ids = (encodedIds.length === 1 ? [EOS_START_TOKEN_ID, ...encodedIds] : encodedIds).slice(0, 64);
  const inputTensor = new ort.Tensor(
    'int64',
    BigInt64Array.from(ids, id => BigInt(id)),
    [1, ids.length]
  );
  const out = await session.run({ input_ids: inputTensor });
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
