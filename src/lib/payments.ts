import crypto from 'crypto';
import { prisma } from './db';

export type PaymentRecordType = 'MATCH' | 'JERSEY' | 'OTHER';

export interface PaymentInstallment {
  id: string;
  amount: number;
  date: string;
  note?: string;
}

export interface PaymentPlayerItem {
  playerId: string;
  name: string;
  number: number;
  photoUrl?: string;
  position?: string;
  isLoan?: boolean;
  isStarter?: boolean;
  paid: boolean;
  paidAt?: string | null;
  installments?: PaymentInstallment[];
}

export interface PaymentConfig {
  // MATCH & OTHER
  fieldPrice?: number;
  pricePerPerson?: number;
  // JERSEY
  jerseyCount?: number;
  unitPrice?: number;
  sponsorDiscount?: number;
  // General notes
  notes?: string;
}

export interface PaymentRecord {
  id: string;
  type: PaymentRecordType;
  title: string;
  matchId: string | null;
  seasonName: string | null;
  config: PaymentConfig;
  items: PaymentPlayerItem[];
  createdAt: string;
  updatedAt: string;
}

let paymentTableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensurePaymentTable(): Promise<void> {
  if (paymentTableEnsured) return;

  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PaymentRecord" (
          "id" TEXT PRIMARY KEY,
          "type" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "matchId" TEXT,
          "seasonName" TEXT,
          "configJson" TEXT NOT NULL DEFAULT '{}',
          "itemsJson" TEXT NOT NULL DEFAULT '[]',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PaymentRecord" (
          "id" TEXT PRIMARY KEY,
          "type" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "matchId" TEXT,
          "seasonName" TEXT,
          "configJson" TEXT NOT NULL DEFAULT '{}',
          "itemsJson" TEXT NOT NULL DEFAULT '[]',
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    paymentTableEnsured = true;
  } catch (err) {
    console.warn('[payments] ensurePaymentTable warning:', err);
  }
}

function parseRow(row: any): PaymentRecord {
  let config: PaymentConfig = {};
  let items: PaymentPlayerItem[] = [];
  try {
    config = JSON.parse(String(row.configJson || '{}')) || {};
  } catch {
    config = {};
  }
  try {
    const parsed = JSON.parse(String(row.itemsJson || '[]'));
    items = Array.isArray(parsed) ? parsed : [];
  } catch {
    items = [];
  }

  const rawType = String(row.type || 'MATCH').toUpperCase();
  const type: PaymentRecordType =
    rawType === 'JERSEY' ? 'JERSEY' : rawType === 'OTHER' ? 'OTHER' : 'MATCH';

  return {
    id: String(row.id),
    type,
    title: String(row.title || ''),
    matchId: row.matchId ? String(row.matchId) : null,
    seasonName: row.seasonName ? String(row.seasonName) : null,
    config,
    items,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function getAllPaymentRecords(): Promise<PaymentRecord[]> {
  await ensurePaymentTable();
  const rows: any[] = await prisma.$queryRawUnsafe(`
    SELECT "id", "type", "title", "matchId", "seasonName", "configJson", "itemsJson", "createdAt", "updatedAt"
    FROM "PaymentRecord"
    ORDER BY "updatedAt" DESC
  `);
  return (rows || []).map(parseRow);
}

export async function savePaymentRecord(input: {
  id?: string | null;
  type: PaymentRecordType;
  title: string;
  matchId?: string | null;
  seasonName?: string | null;
  config: PaymentConfig;
  items: PaymentPlayerItem[];
}): Promise<PaymentRecord> {
  await ensurePaymentTable();

  const cleanType: PaymentRecordType =
    input.type === 'JERSEY' ? 'JERSEY' : input.type === 'OTHER' ? 'OTHER' : 'MATCH';
  const cleanTitle = String(input.title || '').trim() || 'Catatan Pembayaran';
  const cleanMatchId = input.matchId ? String(input.matchId).trim() : null;
  const cleanSeason = input.seasonName ? String(input.seasonName).trim() : null;
  const configJson = JSON.stringify(input.config || {});
  const itemsJson = JSON.stringify(Array.isArray(input.items) ? input.items : []);

  let existingId: string | null = null;

  if (input.id && String(input.id).trim()) {
    const rows: any[] = await prisma.$queryRaw`
      SELECT "id" FROM "PaymentRecord" WHERE "id" = ${String(input.id).trim()} LIMIT 1
    `;
    if (rows && rows.length > 0) {
      existingId = String(rows[0].id);
    }
  } else if (cleanType === 'MATCH' && cleanMatchId) {
    // Keep 1 record per match if saving a match payment sheet
    const rows: any[] = await prisma.$queryRaw`
      SELECT "id" FROM "PaymentRecord" WHERE "type" = 'MATCH' AND "matchId" = ${cleanMatchId} LIMIT 1
    `;
    if (rows && rows.length > 0) {
      existingId = String(rows[0].id);
    }
  }

  const targetId = existingId || crypto.randomUUID();

  if (existingId) {
    await prisma.$executeRaw`
      UPDATE "PaymentRecord"
      SET "type" = ${cleanType},
          "title" = ${cleanTitle},
          "matchId" = ${cleanMatchId},
          "seasonName" = ${cleanSeason},
          "configJson" = ${configJson},
          "itemsJson" = ${itemsJson},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${targetId}
    `;
  } else {
    await prisma.$executeRaw`
      INSERT INTO "PaymentRecord" ("id", "type", "title", "matchId", "seasonName", "configJson", "itemsJson", "createdAt", "updatedAt")
      VALUES (${targetId}, ${cleanType}, ${cleanTitle}, ${cleanMatchId}, ${cleanSeason}, ${configJson}, ${itemsJson}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `;
  }

  const savedRows: any[] = await prisma.$queryRaw`
    SELECT "id", "type", "title", "matchId", "seasonName", "configJson", "itemsJson", "createdAt", "updatedAt"
    FROM "PaymentRecord"
    WHERE "id" = ${targetId}
    LIMIT 1
  `;

  return parseRow(savedRows[0]);
}

export async function deletePaymentRecord(id: string): Promise<void> {
  await ensurePaymentTable();
  await prisma.$executeRaw`
    DELETE FROM "PaymentRecord" WHERE "id" = ${id}
  `;
}
