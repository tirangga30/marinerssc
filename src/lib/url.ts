/**
 * Normalizes a club/opponent website URL into a safe http(s) URL.
 * Prepends https:// when the scheme is omitted and rejects unsafe schemes or malformed hosts.
 */
export function normalizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = hasScheme ? trimmed : `https://${trimmed.replace(/^\/+/, '')}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates and normalizes an optional external URL input field for API endpoints.
 * Empty/null values are valid and resolve to null; non-empty invalid inputs return isValid: false.
 */
export function parseValidatedExternalUrl(raw: unknown): { url: string | null; isValid: boolean } {
  if (typeof raw !== 'string') return { url: null, isValid: true };
  const trimmed = raw.trim();
  if (!trimmed) return { url: null, isValid: true };
  const url = normalizeExternalUrl(trimmed);
  return { url, isValid: url !== null };
}
