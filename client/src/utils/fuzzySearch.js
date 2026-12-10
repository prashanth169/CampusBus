import Fuse from 'fuse.js';

function norm(v) {
  return String(v ?? '').toLowerCase().trim();
}

function getNestedValue(obj, path) {
  if (!obj || !path) return '';
  if (typeof path === 'function') return path(obj);
  return String(path)
    .split('.')
    .reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function extractStrings(val) {
  if (val === null || val === undefined) return [];
  if (Array.isArray(val)) return val.flatMap(extractStrings);
  if (typeof val === 'object') return [];
  return [String(val)];
}

/**
 * Smart fuzzy search using Fuse.js with exact & prefix match prioritization.
 * Matches minor misspellings (e.g. "Gachibowly" -> "Gachibowli") without noisy junk results.
 */
export function smartFuzzyFilter(items = [], query = '', keys = []) {
  const rawQuery = String(query || '').trim();
  if (!rawQuery) return items;
  if (!Array.isArray(items) || items.length === 0) return [];

  const q = norm(rawQuery);
  const directMatches = [];
  const directSet = new Set();

  items.forEach((item, index) => {
    let bestTier = 99;
    for (const keyCfg of keys) {
      const getter = typeof keyCfg === 'string' ? keyCfg : keyCfg.getFn || keyCfg.name;
      const values = extractStrings(getNestedValue(item, getter));
      for (const v of values) {
        const valNorm = norm(v);
        if (!valNorm) continue;
        if (valNorm === q) bestTier = Math.min(bestTier, 0);
        else if (valNorm.startsWith(q)) bestTier = Math.min(bestTier, 1);
        else if (valNorm.includes(q)) bestTier = Math.min(bestTier, 2);
      }
    }
    if (bestTier < 99) {
      directMatches.push({ item, bestTier, index });
      directSet.add(index);
    }
  });

  directMatches.sort((a, b) => a.bestTier - b.bestTier || a.index - b.index);

  const fuseKeys = keys.map((k) => {
    if (typeof k === 'string') return k;
    if (k.getFn) return { name: k.name || '_fn', getFn: k.getFn, weight: k.weight || 1 };
    return k;
  });

  const fuse = new Fuse(items, {
    keys: fuseKeys,
    includeScore: true,
    ignoreLocation: true,
    threshold: 0.38,
    minMatchCharLength: 2,
    distance: 100,
  });

  const fuseHits = fuse
    .search(rawQuery)
    .filter((hit) => !directSet.has(hit.refIndex) && (hit.score ?? 1) <= 0.44);

  return [...directMatches.map((m) => m.item), ...fuseHits.map((h) => h.item)];
}

/**
 * Check whether an individual string matches a query via exact/substring or fuzzy similarity.
 */
export function isApproximateTextMatch(text, query) {
  const t = norm(text);
  const q = norm(query);
  if (!t || !q) return false;
  if (t.includes(q)) return true;
  if (q.length < 3) return false;
  const fuse = new Fuse([{ text }], {
    keys: ['text'],
    includeScore: true,
    ignoreLocation: true,
    threshold: 0.36,
    minMatchCharLength: 2,
  });
  const res = fuse.search(q);
  return res.length > 0 && (res[0].score ?? 1) <= 0.4;
}
