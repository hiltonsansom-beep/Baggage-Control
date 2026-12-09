// Search matching for the Masterfile. Case and accents are ignored, so "cafe"
// finds "Café mug". Every word typed must appear somewhere in the item's name,
// in any order, so "socks ski" finds "Ski socks". An empty search matches all.

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesSearch(name: string, query: string): boolean {
  const terms = normalizeText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = normalizeText(name);
  return terms.every((term) => haystack.includes(term));
}
