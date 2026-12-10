/**
 * Shared approximate spelling / fuzzy search utility for backend routes, stops, buses, and colleges.
 * Prioritizes exact matches > prefix/substring matches > bounded Damerau-Levenshtein similarity.
 */

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function scoreFieldMatch(queryNorm, rawField) {
  const field = normalizeText(rawField);
  if (!field || !queryNorm) return 0;

  if (field === queryNorm) return 100;
  if (field.startsWith(queryNorm)) return 92;
  if (field.includes(queryNorm)) return 82;

  const qTokens = queryNorm.split(' ').filter((t) => t.length >= 2);
  const fTokens = field.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0 || fTokens.length === 0) return 0;

  let totalBest = 0;
  for (const qt of qTokens) {
    let bestTokenScore = 0;
    for (const ft of fTokens) {
      if (ft === qt) {
        bestTokenScore = 100;
        break;
      }
      if (ft.startsWith(qt) || (qt.length >= 4 && ft.includes(qt))) {
        bestTokenScore = Math.max(bestTokenScore, 85);
        continue;
      }
      const maxLen = Math.max(qt.length, ft.length);
      if (maxLen < 3) continue;
      const maxDist = maxLen <= 4 ? 1 : maxLen <= 8 ? 2 : 3;
      const dist = damerauLevenshtein(qt, ft);
      if (dist <= maxDist) {
        const sim = Math.round(((maxLen - dist) / maxLen) * 76);
        bestTokenScore = Math.max(bestTokenScore, sim);
      }
    }
    if (bestTokenScore < 42) return 0;
    totalBest += bestTokenScore;
  }

  return Math.round(totalBest / qTokens.length);
}

/**
 * Rank and filter items based on extracted searchable string arrays.
 */
function fuzzyFilterAndRank(items = [], query = '', getFieldsFn) {
  const qNorm = normalizeText(query);
  if (!qNorm) return items;

  const scored = [];
  for (const item of items) {
    const fields = getFieldsFn(item) || [];
    let best = 0;
    for (const f of fields) {
      const s = scoreFieldMatch(qNorm, f);
      if (s > best) best = s;
    }
    if (best >= 45) {
      scored.push({ item, score: best });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}

module.exports = {
  normalizeText,
  scoreFieldMatch,
  fuzzyFilterAndRank,
};
