import { prisma } from './db';
import {
  ManualMatchClock,
  MatchControlMode,
  ManualClockPhase,
  computeManualClockSnapshot,
} from './manualMatchClockUtils';

export * from './manualMatchClockUtils';

let manualClockTableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensureManualClockTable(): Promise<void> {
  if (manualClockTableEnsured) return;

  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ManualMatchClock" (
          "matchId" TEXT PRIMARY KEY,
          "mode" TEXT NOT NULL DEFAULT 'live',
          "phase" TEXT NOT NULL DEFAULT 'not_started',
          "isRunning" BOOLEAN NOT NULL DEFAULT FALSE,
          "accumulatedSeconds" INTEGER NOT NULL DEFAULT 0,
          "startedAt" TEXT,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ManualMatchClock" (
          "matchId" TEXT PRIMARY KEY,
          "mode" TEXT NOT NULL DEFAULT 'live',
          "phase" TEXT NOT NULL DEFAULT 'not_started',
          "isRunning" INTEGER NOT NULL DEFAULT 0,
          "accumulatedSeconds" INTEGER NOT NULL DEFAULT 0,
          "startedAt" TEXT,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    manualClockTableEnsured = true;
  } catch (err) {
    console.warn('ensureManualClockTable error:', err);
  }
}

function mapClockRow(r: any): ManualMatchClock {
  const rawMode = String(r.mode || 'live').toLowerCase();
  const mode: MatchControlMode =
    rawMode === 'manual' ? 'manual' : rawMode === 'non_live' ? 'non_live' : 'live';

  const rawPhase = String(r.phase || 'not_started').toLowerCase();
  const phase: ManualClockPhase =
    rawPhase === 'first_half' ||
    rawPhase === 'halftime' ||
    rawPhase === 'second_half' ||
    rawPhase === 'finished'
      ? rawPhase
      : 'not_started';

  return {
    matchId: String(r.matchId),
    mode,
    phase,
    isRunning: Boolean(r.isRunning === true || r.isRunning === 1 || r.isRunning === '1'),
    accumulatedSeconds: Math.max(0, Number(r.accumulatedSeconds) || 0),
    startedAt: r.startedAt ? String(r.startedAt) : null,
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function getManualMatchClock(matchId: string): Promise<ManualMatchClock | null> {
  if (!matchId) return null;
  await ensureManualClockTable();
  try {
    const rows = await prisma
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM "ManualMatchClock" WHERE "matchId" = $1 LIMIT 1`,
        matchId
      )
      .catch(async () => {
        return prisma.$queryRawUnsafe<any[]>(
          `SELECT * FROM "ManualMatchClock" WHERE "matchId" = ? LIMIT 1`,
          matchId
        );
      });
    if (rows && rows.length > 0) {
      return mapClockRow(rows[0]);
    }
  } catch (err) {
    console.warn('getManualMatchClock error:', err);
  }
  return null;
}

export async function getAllManualMatchClocks(): Promise<Record<string, ManualMatchClock>> {
  await ensureManualClockTable();
  const map: Record<string, ManualMatchClock> = {};
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(`SELECT * FROM "ManualMatchClock"`);
    for (const r of rows || []) {
      const mapped = mapClockRow(r);
      map[mapped.matchId] = mapped;
    }
  } catch (err) {
    console.warn('getAllManualMatchClocks error:', err);
  }
  return map;
}

export async function upsertManualMatchClock(
  clock: Omit<ManualMatchClock, 'updatedAt'>
): Promise<ManualMatchClock> {
  await ensureManualClockTable();
  const isRunningBool = Boolean(clock.isRunning);
  const accSec = Math.max(0, Math.floor(Number(clock.accumulatedSeconds) || 0));
  const startedAtVal = isRunningBool ? (clock.startedAt || new Date().toISOString()) : null;

  if (isPostgresEnv()) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ManualMatchClock" ("matchId", "mode", "phase", "isRunning", "accumulatedSeconds", "startedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
       ON CONFLICT ("matchId") DO UPDATE SET
         "mode" = EXCLUDED."mode",
         "phase" = EXCLUDED."phase",
         "isRunning" = EXCLUDED."isRunning",
         "accumulatedSeconds" = EXCLUDED."accumulatedSeconds",
         "startedAt" = EXCLUDED."startedAt",
         "updatedAt" = CURRENT_TIMESTAMP`,
      clock.matchId,
      clock.mode,
      clock.phase,
      isRunningBool,
      accSec,
      startedAtVal
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ManualMatchClock" ("matchId", "mode", "phase", "isRunning", "accumulatedSeconds", "startedAt", "updatedAt")
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT ("matchId") DO UPDATE SET
         "mode" = excluded."mode",
         "phase" = excluded."phase",
         "isRunning" = excluded."isRunning",
         "accumulatedSeconds" = excluded."accumulatedSeconds",
         "startedAt" = excluded."startedAt",
         "updatedAt" = CURRENT_TIMESTAMP`,
      clock.matchId,
      clock.mode,
      clock.phase,
      isRunningBool ? 1 : 0,
      accSec,
      startedAtVal
    );
  }

  return {
    matchId: clock.matchId,
    mode: clock.mode,
    phase: clock.phase,
    isRunning: isRunningBool,
    accumulatedSeconds: accSec,
    startedAt: startedAtVal,
    updatedAt: new Date().toISOString(),
  };
}

export async function applyManualClockAction(
  matchId: string,
  action: string,
  payload: {
    mode?: MatchControlMode;
    minutes?: number;
    seconds?: number;
    duration?: number;
    phase?: ManualClockPhase;
  } = {}
): Promise<ManualMatchClock> {
  const existing = (await getManualMatchClock(matchId)) || {
    matchId,
    mode: 'manual' as MatchControlMode,
    phase: 'not_started' as ManualClockPhase,
    isRunning: false,
    accumulatedSeconds: 0,
    startedAt: null,
    updatedAt: new Date().toISOString(),
  };

  const nowMs = Date.now();
  const snap = computeManualClockSnapshot(existing, nowMs);
  const halfSec = Math.floor(((payload.duration || 60) / 2)) * 60;

  let next: Omit<ManualMatchClock, 'updatedAt'> = {
    matchId,
    mode: existing.mode,
    phase: existing.phase,
    isRunning: existing.isRunning,
    accumulatedSeconds: existing.accumulatedSeconds,
    startedAt: existing.startedAt,
  };

  switch (action) {
    case 'set_mode': {
      const m = payload.mode || 'live';
      next.mode = m;
      if (m !== 'manual') {
        next.isRunning = false;
        next.startedAt = null;
      }
      break;
    }
    case 'play': {
      next.mode = 'manual';
      if (next.phase === 'not_started' || next.phase === 'finished') {
        next.phase = 'first_half';
      } else if (next.phase === 'halftime') {
        next.phase = 'second_half';
      }
      next.accumulatedSeconds = snap.totalSeconds;
      next.isRunning = true;
      next.startedAt = new Date(nowMs).toISOString();
      break;
    }
    case 'pause':
    case 'stop': {
      next.mode = 'manual';
      next.accumulatedSeconds = snap.totalSeconds;
      next.isRunning = false;
      next.startedAt = null;
      break;
    }
    case 'halftime': {
      next.mode = 'manual';
      next.accumulatedSeconds = snap.totalSeconds;
      next.isRunning = false;
      next.startedAt = null;
      next.phase = 'halftime';
      break;
    }
    case 'second_half': {
      next.mode = 'manual';
      const targetSec = Math.max(snap.totalSeconds, halfSec);
      next.accumulatedSeconds = targetSec;
      next.phase = 'second_half';
      next.isRunning = true;
      next.startedAt = new Date(nowMs).toISOString();
      break;
    }
    case 'fulltime': {
      next.mode = 'manual';
      next.accumulatedSeconds = snap.totalSeconds;
      next.isRunning = false;
      next.startedAt = null;
      next.phase = 'finished';
      break;
    }
    case 'set_time': {
      next.mode = 'manual';
      const m = Math.max(0, Math.floor(Number(payload.minutes) || 0));
      const s = Math.max(0, Math.min(59, Math.floor(Number(payload.seconds) || 0)));
      next.accumulatedSeconds = m * 60 + s;
      if (payload.phase) {
        next.phase = payload.phase;
      } else if (next.phase === 'not_started' && next.accumulatedSeconds > 0) {
        next.phase = 'first_half';
      }
      if (next.isRunning) {
        next.startedAt = new Date(nowMs).toISOString();
      }
      break;
    }
    case 'reset': {
      next.mode = 'manual';
      next.phase = 'not_started';
      next.isRunning = false;
      next.accumulatedSeconds = 0;
      next.startedAt = null;
      break;
    }
    default:
      break;
  }

  return upsertManualMatchClock(next);
}
