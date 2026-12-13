export const MULTIPLIER = { keysmash: 0, salad: 0.5, bullshit: 1, actual: 1.5 };

// Applied in log space (astra): ×0.5 is sqrt(ppl), ×1.5 is ppl^1.5. Keysmash is a flat zero.
export function finalScore(tokens, verdict) {
  const ppl = perplexity(tokens);
  if (verdict === 'keysmash') return 0;
  return Math.pow(ppl, MULTIPLIER[verdict] ?? 1);
}

export function perplexity(tokens) {
  const scored = tokens.filter(t => t.text.trim());
  if (!scored.length) return 0;
  const mean = scored.reduce((s, t) => s + t.bits, 0) / scored.length;
  return Math.pow(2, mean);
}

