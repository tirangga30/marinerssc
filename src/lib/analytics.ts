import crypto from 'crypto';
import { prisma } from '@/lib/db';

let visitTableReady = false;

function isPostgresDb(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://') || Boolean(process.env.VERCEL);
}

export function getWibDateKey(offsetDays = 0): string {
  const now = new Date();
  const target = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);

  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export async function ensurePageVisitTable(): Promise<void> {
  if (visitTableReady) return;
  try {
    if (isPostgresDb()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PageVisit" (
          "id" TEXT PRIMARY KEY,
          "visitorKey" TEXT NOT NULL,
          "visitDate" TEXT NOT NULL,
          "path" TEXT NOT NULL DEFAULT '/',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "PageVisit_visitorKey_visitDate_idx"
        ON "PageVisit" ("visitorKey", "visitDate")
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "PageVisit_visitDate_idx"
        ON "PageVisit" ("visitDate")
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PageVisit" (
          "id" TEXT PRIMARY KEY,
          "visitorKey" TEXT NOT NULL,
          "visitDate" TEXT NOT NULL,
          "path" TEXT NOT NULL DEFAULT '/',
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "PageVisit_visitorKey_visitDate_idx"
        ON "PageVisit" ("visitorKey", "visitDate")
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "PageVisit_visitDate_idx"
        ON "PageVisit" ("visitDate")
      `);
    }
    visitTableReady = true;
  } catch (err) {
    console.warn('[analytics] ensurePageVisitTable warning:', err);
  }
}

export async function recordPageVisit(visitorKey: string, path: string): Promise<void> {
  if (!visitorKey) return;
  await ensurePageVisitTable();

  const visitDate = getWibDateKey(0);
  const safePath = (path || '/').slice(0, 200);
  const id = crypto.randomUUID();

  try {
    if (isPostgresDb()) {
      await prisma.$executeRaw`
        INSERT INTO "PageVisit" ("id", "visitorKey", "visitDate", "path")
        VALUES (${id}, ${visitorKey}, ${visitDate}, ${safePath})
        ON CONFLICT ("visitorKey", "visitDate") DO NOTHING
      `;
    } else {
      await prisma.$executeRaw`
        INSERT OR IGNORE INTO "PageVisit" ("id", "visitorKey", "visitDate", "path")
        VALUES (${id}, ${visitorKey}, ${visitDate}, ${safePath})
      `;
    }
  } catch (err) {
    console.warn('[analytics] recordPageVisit warning:', err);
  }
}

export interface VisitorStats {
  daily: number;
  weekly: number;
  monthly: number;
}

export async function getVisitorStats(): Promise<VisitorStats> {
  await ensurePageVisitTable();

  const todayKey = getWibDateKey(0);
  const weekStartKey = getWibDateKey(-6);
  const monthStartKey = getWibDateKey(-29);

  try {
    const [dailyRows, weeklyRows, monthlyRows] = await Promise.all([
      prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
        SELECT COUNT(*) as cnt FROM "PageVisit" WHERE "visitDate" = ${todayKey}
      `,
      prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
        SELECT COUNT(*) as cnt FROM "PageVisit" WHERE "visitDate" >= ${weekStartKey}
      `,
      prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
        SELECT COUNT(*) as cnt FROM "PageVisit" WHERE "visitDate" >= ${monthStartKey}
      `,
    ]);

    return {
      daily: Number(dailyRows?.[0]?.cnt ?? 0),
      weekly: Number(weeklyRows?.[0]?.cnt ?? 0),
      monthly: Number(monthlyRows?.[0]?.cnt ?? 0),
    };
  } catch (err) {
    console.warn('[analytics] getVisitorStats warning:', err);
    return { daily: 0, weekly: 0, monthly: 0 };
  }
}
