export const MULTIPLIER = { keysmash: 1, salad: 1, bullshit: 1.2, actual: 1.5 };

// The opening establishes context. Smooth short entries with four zero-bit slots.
export function finalScore(tokens, verdict) {
  const scored = tokens.filter(t => t.text.trim());
  if (!scored.length) return 0;
  // Limit individual spikes to roughly log2(vocabulary size). Discount
  // sustained noise using the three neighbors on either side, excluding
  // the surprise itself. Keep original bits for the heatmap and history.
  const capped = scored.map(t => Math.min(18, t.bits));
  const bits = capped.reduce((sum, value, i) => {
    const start = Math.max(0, i - 3), end = Math.min(capped.length, i + 4);
    let neighbors = 0;
    for (let j = start; j < end; j++) if (j !== i) neighbors += capped[j];
    const mean = neighbors / Math.max(1, end - start - 1);
    const weight = (10 / Math.max(10, mean)) ** 3;
    return sum + value * weight * Math.min(1, (i + 1) / 4);
  }, 0);
  return 2 ** (bits * (MULTIPLIER[verdict] ?? 1) / (scored.length + 4));
}
