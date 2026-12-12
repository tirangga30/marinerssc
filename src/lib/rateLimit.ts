import crypto from 'crypto';
import { prisma } from '@/lib/db';

/**
 * Progressive Auth Lockout Policy:
 * - 3x failed  -> wait 1 minute   (60s)
 * - 5x failed  -> wait 3 minutes  (180s)
 * - 7x failed  -> wait 30 minutes (1800s)
 * - 10x+ failed -> wait 1 day     (86400s)
 *
 * Persisted in DB table "AuthRateLimit" (supports both PostgreSQL & SQLite)
 * with in-memory fallback so lockouts survive Vercel serverless cold starts.
 */

const RESET_WINDOW_MS = 24 * 60 * 60 * 1000; // Auto-reset failure count after 24h of inactivity

interface LockoutRecord {
  failCount: number;
  lockedUntil: number;
  lastFailedAt: number;
}

const memoryLockoutStore = new Map<string, LockoutRecord>();
const memoryWindowStore = new Map<string, number[]>();

let tableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

async function ensureRateLimitTable(): Promise<void> {
  if (tableEnsured) return;
  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "AuthRateLimit" (
          "key" TEXT PRIMARY KEY,
          "failCount" INTEGER NOT NULL DEFAULT 0,
          "lockedUntil" BIGINT NOT NULL DEFAULT 0,
          "lastFailedAt" BIGINT NOT NULL DEFAULT 0,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "AuthRateLimit" (
          "key" TEXT PRIMARY KEY,
          "failCount" INTEGER NOT NULL DEFAULT 0,
          "lockedUntil" INTEGER NOT NULL DEFAULT 0,
          "lastFailedAt" INTEGER NOT NULL DEFAULT 0,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    tableEnsured = true;
  } catch (err) {
    console.warn('AuthRateLimit table init fallback to memory:', err);
  }
}

export function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  return 'unknown';
}

export function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Still run timingSafeEqual on equal-length buffer to avoid timing leak
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getLockoutDurationSeconds(failCount: number): number {
  if (failCount >= 10) return 86400; // 1 hari (24 jam)
  if (failCount === 7) return 1800;  // 30 menit
  if (failCount === 5) return 180;   // 3 menit
  if (failCount === 3) return 60;    // 1 menit
  return 0;
}

export function formatWaitDuration(seconds: number): string {
  const secs = Math.max(1, Math.ceil(seconds));
  if (secs < 60) {
    return `${secs} detik`;
  }
  if (secs < 3600) {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return remSecs > 0 ? `${mins} menit ${remSecs} detik` : `${mins} menit`;
  }
  if (secs >= 86400) {
    return '1 hari';
  }
  const hours = Math.floor(secs / 3600);
  const remMins = Math.ceil((secs % 3600) / 60);
  return remMins > 0 ? `${hours} jam ${remMins} menit` : `${hours} jam`;
}

async function readRecord(key: string): Promise<LockoutRecord | null> {
  try {
    await ensureRateLimitTable();
    const rows: any[] = await prisma.$queryRaw`
      SELECT "failCount", "lockedUntil", "lastFailedAt"
      FROM "AuthRateLimit"
      WHERE "key" = ${key}
      LIMIT 1
    `;
    if (rows && rows.length > 0) {
      const rec: LockoutRecord = {
        failCount: Number(rows[0].failCount || 0),
        lockedUntil: Number(rows[0].lockedUntil || 0),
        lastFailedAt: Number(rows[0].lastFailedAt || 0),
      };
      memoryLockoutStore.set(key, rec);
      return rec;
    }
    return null;
  } catch {
    return memoryLockoutStore.get(key) || null;
  }
}

async function writeRecord(key: string, rec: LockoutRecord): Promise<void> {
  memoryLockoutStore.set(key, rec);
  try {
    await ensureRateLimitTable();
    const existing: any[] = await prisma.$queryRaw`
      SELECT "key" FROM "AuthRateLimit" WHERE "key" = ${key} LIMIT 1
    `;
    if (existing && existing.length > 0) {
      await prisma.$executeRaw`
        UPDATE "AuthRateLimit"
        SET "failCount" = ${rec.failCount},
            "lockedUntil" = ${rec.lockedUntil},
            "lastFailedAt" = ${rec.lastFailedAt},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "key" = ${key}
      `;
    } else {
      await prisma.$executeRaw`
        INSERT INTO "AuthRateLimit" ("key", "failCount", "lockedUntil", "lastFailedAt", "updatedAt")
        VALUES (${key}, ${rec.failCount}, ${rec.lockedUntil}, ${rec.lastFailedAt}, CURRENT_TIMESTAMP)
      `;
    }
  } catch {
    // Already persisted in memory fallback
  }
}

async function deleteRecord(key: string): Promise<void> {
  memoryLockoutStore.delete(key);
  try {
    await ensureRateLimitTable();
    await prisma.$executeRaw`
      DELETE FROM "AuthRateLimit" WHERE "key" = ${key}
    `;
  } catch {
    // Ignore
  }
}

export interface LockoutCheckResult {
  blocked: boolean;
  retryAfterSeconds: number;
  failCount: number;
  message?: string;
}

/**
 * Checks if a login/PIN key is currently locked out.
 */
export async function checkProgressiveLockout(key: string): Promise<LockoutCheckResult> {
  const now = Date.now();
  const rec = await readRecord(key);
  if (!rec) {
    return { blocked: false, retryAfterSeconds: 0, failCount: 0 };
  }

  // If lock is still active
  if (rec.lockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000));
    return {
      blocked: true,
      retryAfterSeconds,
      failCount: rec.failCount,
      message: `Terlalu banyak percobaan salah (${rec.failCount}x). Silakan tunggu ${formatWaitDuration(retryAfterSeconds)} lagi.`,
    };
  }

  // Auto-reset if last failure was > 24 hours ago
  if (rec.lastFailedAt > 0 && now - rec.lastFailedAt > RESET_WINDOW_MS) {
    await deleteRecord(key);
    return { blocked: false, retryAfterSeconds: 0, failCount: 0 };
  }

  return { blocked: false, retryAfterSeconds: 0, failCount: rec.failCount };
}

/**
 * Records a failed password/PIN attempt and applies progressive lockout:
 * 3x -> 1 min, 5x -> 3 min, 7x -> 30 min, 10x+ -> 1 day.
 */
export async function recordProgressiveFailure(key: string): Promise<{
  failCount: number;
  lockedSeconds: number;
  warningMessage: string;
}> {
  const now = Date.now();
  const existing = await readRecord(key);

  let nextFailCount = 1;
  if (existing && now - existing.lastFailedAt <= RESET_WINDOW_MS) {
    nextFailCount = existing.failCount + 1;
  }

  const lockedSeconds = getLockoutDurationSeconds(nextFailCount);
  const lockedUntil = lockedSeconds > 0 ? now + lockedSeconds * 1000 : 0;

  await writeRecord(key, {
    failCount: nextFailCount,
    lockedUntil,
    lastFailedAt: now,
  });

  if (lockedSeconds > 0) {
    return {
      failCount: nextFailCount,
      lockedSeconds,
      warningMessage: `Percobaan salah ${nextFailCount}x. Silakan tunggu ${formatWaitDuration(lockedSeconds)} sebelum mencoba lagi.`,
    };
  }

  return {
    failCount: nextFailCount,
    lockedSeconds: 0,
    warningMessage: '',
  };
}

/**
 * Clears lockout counter after a successful login / PIN verification.
 */
export async function clearProgressiveLockout(key: string): Promise<void> {
  await deleteRecord(key);
}

/**
 * Lightweight sliding-window rate limiter for public write endpoints
 * (registration, article like/share, attendance, public upload).
 */
export function checkSlidingWindowRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  // Periodic cleanup if map grows large
  if (memoryWindowStore.size > 2000) {
    for (const [k, stamps] of memoryWindowStore.entries()) {
      const recent = stamps.filter((t) => t > cutoff);
      if (recent.length === 0) {
        memoryWindowStore.delete(k);
      } else {
        memoryWindowStore.set(k, recent);
      }
    }
  }

  const timestamps = (memoryWindowStore.get(key) || []).filter((t) => t > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    memoryWindowStore.set(key, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  memoryWindowStore.set(key, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}
