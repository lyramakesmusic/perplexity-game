export const MULTIPLIER = { keysmash: 1, salad: 1, bullshit: 1.2, actual: 1.5 };

// The opening establishes context. Smooth short entries with four zero-bit slots.
export function finalScore(tokens, verdict) {
  const scored = tokens.filter(t => t.text.trim());
  if (!scored.length) return 0;
  const bits = scored.reduce((sum, t, i) => sum + t.bits * Math.min(1, (i + 1) / 4), 0);
  return 2 ** (bits * (MULTIPLIER[verdict] ?? 1) / (scored.length + 4));
}
