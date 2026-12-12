/**
 * Shared Edge-compatible JWT secret resolver.
 * Never embeds hardcoded production secrets in source code.
 * Uses process.env.JWT_SECRET / MEMBER_JWT_SECRET first, then derives
 * a unique deployment-specific key from server-only env vars if not yet set.
 */

function deriveFallbackKey(purpose: string): string {
  const serverEntropy =
    process.env.DATABASE_URL ||
    process.env.CLOUDINARY_API_SECRET ||
    process.env.BLOB_READ_WRITE_TOKEN ||
    '';

  if (serverEntropy) {
    return `${serverEntropy}::${purpose}::v2`;
  }

  // Local offline SQLite development only
  return `local-dev-only::${purpose}::v2`;
}

export function getAdminJwtSecret(): Uint8Array {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return new TextEncoder().encode(configured);
  }
  return new TextEncoder().encode(deriveFallbackKey('admin-auth'));
}

export function getMemberJwtSecret(): Uint8Array {
  const configured = process.env.MEMBER_JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return new TextEncoder().encode(configured);
  }
  const adminConfigured = process.env.JWT_SECRET?.trim();
  if (adminConfigured && adminConfigured.length >= 16) {
    return new TextEncoder().encode(`${adminConfigured}::member-auth`);
  }
  return new TextEncoder().encode(deriveFallbackKey('member-auth'));
}
