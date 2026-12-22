export function parseMatchIds(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const clean = String(item || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function serializeMatchIds(raw?: string | string[] | null): string | null {
  const list = parseMatchIds(raw);
  return list.length > 0 ? list.join(',') : null;
}
