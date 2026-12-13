export const MULTIPLIER = { keysmash: 1, salad: 1, bullshit: 1.2, actual: 1.5 };

// Bonuses multiply average bits before conversion to perplexity.
export function finalScore(tokens, verdict) {
  const ppl = perplexity(tokens);
  return Math.pow(ppl, MULTIPLIER[verdict] ?? 1);
}

export function perplexity(tokens) {
  const scored = tokens.filter(t => t.text.trim());
  if (!scored.length) return 0;
  const mean = scored.reduce((s, t) => s + t.bits, 0) / scored.length;
  return Math.pow(2, mean);
}

