export type MatchControlMode = 'live' | 'non_live' | 'manual';
export type ManualClockPhase = 'not_started' | 'first_half' | 'halftime' | 'second_half' | 'finished';

export interface ManualMatchClock {
  matchId: string;
  mode: MatchControlMode;
  phase: ManualClockPhase;
  isRunning: boolean;
  accumulatedSeconds: number;
  startedAt: string | null;
  updatedAt: string;
}

export interface ManualClockSnapshot {
  totalSeconds: number;
  minute: number;
  timeString: string;
  babakLabel: string;
  isRunning: boolean;
  phase: ManualClockPhase;
  effectiveStatus: 'scheduled' | 'live' | 'finished';
}

export function createDefaultManualClock(
  matchId: string,
  isLiveEnabled = true
): ManualMatchClock {
  return {
    matchId,
    mode: isLiveEnabled === false ? 'non_live' : 'live',
    phase: 'not_started',
    isRunning: false,
    accumulatedSeconds: 0,
    startedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function computeManualClockSnapshot(
  clock: ManualMatchClock,
  nowMs: number = Date.now()
): ManualClockSnapshot {
  let totalSeconds = Math.max(0, Number(clock.accumulatedSeconds) || 0);
  if (clock.isRunning && clock.startedAt) {
    const startMs = Date.parse(clock.startedAt);
    if (!isNaN(startMs) && nowMs > startMs) {
      totalSeconds += Math.floor((nowMs - startMs) / 1000);
    }
  }

  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const timeString = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  let babakLabel = 'BELUM MULAI';
  if (clock.phase === 'first_half') babakLabel = 'BABAK 1';
  else if (clock.phase === 'halftime') babakLabel = 'HALFTIME';
  else if (clock.phase === 'second_half') babakLabel = 'BABAK 2';
  else if (clock.phase === 'finished') babakLabel = 'FULL TIME';
  else if (clock.isRunning || totalSeconds > 0) babakLabel = 'BABAK 1';

  let effectiveStatus: 'scheduled' | 'live' | 'finished' = 'scheduled';
  if (clock.phase === 'finished') {
    effectiveStatus = 'finished';
  } else if (
    clock.isRunning ||
    totalSeconds > 0 ||
    clock.phase === 'first_half' ||
    clock.phase === 'halftime' ||
    clock.phase === 'second_half'
  ) {
    effectiveStatus = 'live';
  }

  return {
    totalSeconds,
    minute: mins,
    timeString,
    babakLabel,
    isRunning: Boolean(clock.isRunning),
    phase: clock.phase,
    effectiveStatus,
  };
}
