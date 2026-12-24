import { isMatchOnOrAfterEnrollment, toWibDateKey, getPlayerStatusMeta } from './seasonPlayer';

export const CREDIT_SCORE_MAX = 100;
export const CREDIT_SCORE_MIN = 0;
export const INDISCIPLINE_CREDIT_THRESHOLD = 70; // <= 70 (berkurang >= 30 poin dari 100)

export interface PerformanceActivity {
  id: string;
  matchId: string;
  opponentName: string;
  matchDate: Date | string;
  stage?: string | null;
  type:
    | 'goal'
    | 'assist'
    | 'appearance'
    | 'declined_appearance'
    | 'ignored_invite'
    | 'late_decline'
    | 'no_show'
    | 'yellow_card'
    | 'red_card'
    | 'other';
  title: string;
  reason: string;
  points: number;
  rawPoints?: number;
  scoreBefore?: number;
  scoreAfter?: number;
  minute?: number;
}

export interface PlayerPerformanceResult {
  totalPoints: number; // Kredit Skor aktif (0 - 100, dimulai dari 100)
  matchPoints: number; // Total poin pemulihan Kredit Skor yang tercatat
  statsMatchPoints: number; // Top Performa untuk halaman /stats (termasuk laga saat masih loan) — TIDAK TERKAIT KREDIT SKOR
  disciplinePoints: number; // Total pengurangan Kredit Skor dari pelanggaran/kartu
  goalsCount: number;
  assistsCount: number;
  appearancesCount: number;
  yellowCount: number;
  redCount: number;
  penaltiesCount: number;
  isIndiscipline: boolean;
  status: 'Active' | 'INDISCIPLINE' | 'Injured' | 'Inactive';
  badgeColor: {
    border: string;
    bg: string;
    text: string;
    ring: string;
    level: 'normal' | 'yellow' | 'orange' | 'red';
  };
  activities: PerformanceActivity[];
}

export function getExpBadgeColor(creditScore: number): PlayerPerformanceResult['badgeColor'] {
  if (creditScore <= INDISCIPLINE_CREDIT_THRESHOLD) {
    // <= 70 (turun >= 30 poin dari 100) : MERAH
    return {
      border: 'border-rose-500/90',
      bg: 'bg-gradient-to-br from-rose-500/35 via-rose-600/25 to-rose-900/30',
      text: 'text-white',
      ring: 'ring-rose-500/30',
      level: 'red',
    };
  }
  if (creditScore <= 85) {
    // 71 sampai 85 (turun 15 - 29 poin) : ORANYE
    return {
      border: 'border-orange-500/90',
      bg: 'bg-gradient-to-br from-orange-500/35 via-orange-600/25 to-orange-900/30',
      text: 'text-white',
      ring: 'ring-orange-500/30',
      level: 'orange',
    };
  }
  if (creditScore < CREDIT_SCORE_MAX) {
    // 86 sampai 99 (turun 1 - 14 poin, sedang dalam pemulihan menuju 100) : KUNING
    return {
      border: 'border-yellow-400/90',
      bg: 'bg-gradient-to-br from-amber-400/35 via-yellow-500/25 to-amber-800/30',
      text: 'text-white',
      ring: 'ring-yellow-400/30',
      level: 'yellow',
    };
  }
  // 100 : HIJAU (Kredit Skor penuh)
  return {
    border: 'border-emerald-400/90',
    bg: 'bg-gradient-to-br from-emerald-500/35 via-emerald-600/25 to-emerald-900/30',
    text: 'text-white',
    ring: 'ring-emerald-400/30',
    level: 'normal',
  };
}

/**
 * Maps badgeColor.level into light-theme Tailwind pill classes for tables and cards.
 */
export function getCreditPillClasses(level: PlayerPerformanceResult['badgeColor']['level']): string {
  switch (level) {
    case 'normal':
      return 'bg-emerald-50 text-emerald-700 border-emerald-300';
    case 'yellow':
      return 'bg-amber-50 text-amber-700 border-amber-300';
    case 'orange':
      return 'bg-orange-50 text-orange-700 border-orange-300';
    case 'red':
      return 'bg-rose-100 text-rose-800 border-rose-300';
  }
}

const EXEMPT_REASONS = [
  'cedera',
  'injured',
  'inactive',
  'nonaktif',
  'tidak terdaftar',
  'tidak masuk skuad',
  'sakit',
  'izin',
  'tugas',
  'dinas',
  'dispensasi',
  'exemption',
  'exempt',
];

function isExemptReason(reason?: string | null): boolean {
  if (!reason) return false;
  const lower = reason.trim().toLowerCase();
  return EXEMPT_REASONS.some((r) => lower.includes(r));
}

/**
 * Calculates a player's performance points, activities, and discipline status
 * for a specific season or across all eligible matches.
 */
export function calculatePlayerPerformance(
  player: any,
  matches: any[],
  targetSeason: string // e.g. "2027", "2026", "SEMUA", "all"
): PlayerPerformanceResult {
  const isAll = targetSeason === 'SEMUA' || targetSeason === 'all';
  const nowMs = Date.now();

  // Filter matches for the targeted season
  const seasonMatches = isAll
    ? matches
    : matches.filter((m: any) => {
        const s = (m.seasonName || m.season?.name || '').trim();
        const yr =
          m.seasonName?.match(/\d{4}/)?.[0] ||
          m.season?.name?.match(/\d{4}/)?.[0] ||
          (m.matchDate ? new Date(m.matchDate).getFullYear().toString() : '');
        return (
          s === targetSeason ||
          s.includes(targetSeason) ||
          yr === targetSeason ||
          (targetSeason === '2026' && (s === '2027' || yr === '2027')) ||
          (targetSeason === '2027' && (s === '2026' || yr === '2026'))
        );
      });

  const chronologicalMatches = [...seasonMatches].sort((a: any, b: any) => {
    const timeA = a.matchDate ? new Date(a.matchDate).getTime() : 0;
    const timeB = b.matchDate ? new Date(b.matchDate).getTime() : 0;
    return timeA - timeB;
  });

  type CandidateCreditEvent = PerformanceActivity & { orderKey: number };
  const candidateEvents: CandidateCreditEvent[] = [];

  let goalsCount = 0;
  let assistsCount = 0;
  let appearancesCount = 0;
  let yellowCount = 0;
  let redCount = 0;
  let penaltiesCount = 0;
  let statsMatchPoints = 0;

  const playerId = player.id;
  const isLoan = Boolean(player.isGuest);
  const playerNameLower = (player.name || '').toLowerCase();
  const playerSlugLower = (player.slug || '').toLowerCase();
  const playerStatusLower = (player.status || '').toLowerCase().trim();
  const isPlayerInactiveOrInjured =
    playerStatusLower === 'inactive' ||
    playerStatusLower === 'injured' ||
    playerStatusLower === 'cedera';
  const statusMeta = getPlayerStatusMeta(player);
  const statusSinceIso =
    playerStatusLower === 'inactive'
      ? statusMeta.inactiveSince
      : playerStatusLower === 'injured' || playerStatusLower === 'cedera'
      ? statusMeta.injuredSince
      : undefined;
  const statusSinceMs = statusSinceIso ? new Date(statusSinceIso).getTime() : NaN;
  const isExemptPlayer =
    playerNameLower.includes('endra') ||
    playerSlugLower.includes('endra') ||
    playerNameLower.includes('rifki') ||
    playerSlugLower.includes('rifki');
  const isErick =
    playerNameLower.includes('erick') || playerSlugLower.includes('erick');
  const isFahrul =
    playerNameLower.includes('fahrul') || playerSlugLower.includes('fahrul');

  for (const match of chronologicalMatches) {
    const matchCreditEvents: CandidateCreditEvent[] = [];
    const matchDateObj = match.matchDate ? new Date(match.matchDate) : null;
    const matchDateMs = matchDateObj ? matchDateObj.getTime() : 0;
    const matchWibDate = toWibDateKey(match.matchDate);
    const isPastKickoff =
      match.status === 'finished' || (matchDateMs > 0 && nowMs >= matchDateMs);

    const matchSeasonYear =
      parseInt(match.seasonName?.match(/\d{4}/)?.[0] || '', 10) ||
      (matchDateObj ? matchDateObj.getFullYear() : 0);

    // Discipline rules apply starting season 2026 onwards (formerly 2027)
    const isDisciplineSeason = matchSeasonYear >= 2026;

    // Check lineup participation
    const lineup = (match.lineups || []).find(
      (l: any) => l.playerId === playerId || l.player?.id === playerId
    );
    const inLineup = Boolean(lineup);

    // Check match attendance record
    const attendance = (match.attendances || []).find(
      (a: any) => a.playerId === playerId || a.player?.id === playerId
    );

    const attStatus = attendance?.status;
    const isManualConfirm = Boolean(attendance?.isManualConfirm);
    const isRealDecline =
      attStatus === 'DECLINED' && (Boolean(attendance?.invitedAt) || Boolean(attendance?.declinedAt));
    const wasInvited =
      Boolean(attendance) &&
      (Boolean(attendance.invitedAt) || attStatus === 'INVITED' || attStatus === 'CONFIRMED' || isRealDecline);
    const hasExemptReason = isExemptReason(attendance?.declineReason);

    // Determine whether player was actually Inactive/Injured AT THIS MATCH (not retroactively)
    let isInactiveForThisMatch = false;
    if (isPlayerInactiveOrInjured) {
      if (!isNaN(statusSinceMs) && matchDateMs > 0) {
        isInactiveForThisMatch = matchDateMs >= statusSinceMs;
      } else {
        const isErickIregeMatch =
          isErick && Boolean(match.opponentName && match.opponentName.toLowerCase().includes('irege'));
        const hadActiveAttendanceEvent =
          !hasExemptReason &&
          (attStatus === 'INVITED' ||
            attStatus === 'CONFIRMED' ||
            isManualConfirm ||
            (attStatus === 'DECLINED' && Boolean(attendance?.isLateDecline)));
        isInactiveForThisMatch = !(hadActiveAttendanceEvent || isErickIregeMatch);
      }
    }

    // Discipline rules DO NOT apply to loan players, matches while inactive/injured, OR matches before enrollment/joinDate
    const isAfterJoinDate = isMatchOnOrAfterEnrollment(player, match);
    const isDisciplineEligible =
      isDisciplineSeason &&
      !isLoan &&
      !isInactiveForThisMatch &&
      isAfterJoinDate;

    // Check events for this match
    // Goals: goal, penalty
    const matchEvents = (match.events || []).filter(
      (e: any) => e.playerId === playerId || e.player?.id === playerId
    );
    const assistedMatchEvents = (match.events || []).filter(
      (e: any) =>
        (e.assistPlayerId === playerId || e.assistPlayer?.id === playerId) &&
        !['sub', 'gk_sub', 'opponent_goal', 'opponent_own_goal', 'opponent_penalty'].includes(e.type)
    );

    // Special match detection: STRICTLY Matchday 1 vs Cikuya (NOT Matchday 10/11 or Matchday 4 vs Cikuya)
    const normalizedOpponent = (match.opponentName || '').trim().toLowerCase();
    const isMatchday1 = /\bmatchday\s*1\b/i.test(match.stage || '');
    const isCikuyaMatch =
      normalizedOpponent.includes('cikuya') &&
      (isMatchday1 || matchWibDate === '2026-11-01');

    if (inLineup) {
      appearancesCount++;

      // User rule:
      // "jika di klik manual poin pertandingan gak akan nambah +1, karena itu khusus pemain yang tidak konfirmasi/tidak ikut namun tiba tiba ikut, masuknya ke tampil tanpa konfirmasi"
      // KECUALI Matchday 1 vs Cikuya: "LAWAN CIKUYA MATCHDAY 1, PEMAIN SKUAD yang main JANGAN 0, TAPI +1in aja (tirangga, miraj, sudarman, ujang)"
      const isUnconfirmedAppearance =
        isDisciplineEligible &&
        !isCikuyaMatch &&
        (isManualConfirm || attStatus === 'DECLINED' || (wasInvited && (attStatus === 'INVITED' || attStatus === 'NOT_INVITED')));

      if (isUnconfirmedAppearance) {
        // Tampil tanpa konfirmasi tidak memulihkan Kredit Skor (0 poin) maupun menambah Top Performance
      } else {
        statsMatchPoints += 1;
        if (isAfterJoinDate) {
          matchCreditEvents.push({
            id: `${match.id}-app`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'appearance',
            title: 'Tampil di Pertandingan (+1)',
            reason: lineup.isStarter ? 'Starter Skuad Utama' : 'Pemain Pengganti',
            points: 1,
            orderKey: 0,
          });
        }
      }
    } else if (
      isDisciplineEligible &&
      isPastKickoff &&
      isErick &&
      !isExemptPlayer &&
      Boolean(match.opponentName && match.opponentName.toLowerCase().includes('irege'))
    ) {
      penaltiesCount++;
      matchCreditEvents.push({
        id: `${match.id}-irege-erick-no-show`,
        matchId: match.id,
        opponentName: match.opponentName || 'IREGE',
        matchDate: match.matchDate,
        stage: match.stage,
        type: 'no_show',
        title: 'Konfirmasi Hadir Tanpa Kabar (-4)',
        reason: 'Tercatat konfirmasi hadir namun tidak datang ke laga tanpa alasan resmi',
        points: -4,
        orderKey: 0,
      });
    } else if (
      isDisciplineEligible &&
      isPastKickoff &&
      isFahrul &&
      !isExemptPlayer &&
      Boolean(match.opponentName && match.opponentName.toLowerCase().includes('irege'))
    ) {
      penaltiesCount++;
      matchCreditEvents.push({
        id: `${match.id}-irege-fahrul-late-decline`,
        matchId: match.id,
        opponentName: match.opponentName || 'IREGE',
        matchDate: match.matchDate,
        stage: match.stage,
        type: 'late_decline',
        title: 'Batal Hadir < 1 Jam Kickoff (-1)',
        reason: 'Membatalkan kehadiran mendadak kurang dari 1 jam sebelum pertandingan',
        points: -1,
        orderKey: 0,
      });
    } else if (isDisciplineEligible && isPastKickoff && wasInvited && !isExemptPlayer) {
      // Player was NOT in lineup, match passed kickoff: evaluate discipline rules
      const isExempt = isExemptReason(attendance?.declineReason);
      if (!isExempt) {
        if (attStatus === 'CONFIRMED') {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-no-show`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'no_show',
            title: 'Konfirmasi Hadir Tanpa Kabar (-4)',
            reason: 'Tercatat konfirmasi hadir namun tidak datang ke laga tanpa alasan resmi',
            points: -4,
            orderKey: 0,
          });
        } else if (attStatus === 'INVITED') {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-ignored`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'ignored_invite',
            title: 'Mengabaikan Undangan (-3)',
            reason: 'Tidak merespons undangan kehadiran hingga waktu kickoff tiba',
            points: -3,
            orderKey: 0,
          });
        } else if (attStatus === 'DECLINED') {
          if (attendance?.isLateDecline) {
            penaltiesCount++;
            matchCreditEvents.push({
              id: `${match.id}-late-decline`,
              matchId: match.id,
              opponentName: match.opponentName,
              matchDate: match.matchDate,
              stage: match.stage,
              type: 'late_decline',
              title: 'Batal Hadir < 1 Jam Kickoff (-1)',
              reason: 'Membatalkan kehadiran mendadak kurang dari 1 jam sebelum pertandingan',
              points: -1,
              orderKey: 0,
            });
          }
        }
      }
    }

    // Special user adjustment for Matchday 1 2027 vs Cikuya (without WA invite broadcast):
    // adly -3, agung -3, ariel -3, ikam -4
    if (isCikuyaMatch && isDisciplineEligible && !inLineup && !isExemptPlayer) {
      const alreadyHasDiscipline = matchCreditEvents.some(
        (a) => a.matchId === match.id && (a.type === 'ignored_invite' || a.type === 'no_show')
      );

      if (!alreadyHasDiscipline) {
        if (playerNameLower.includes('adly') || playerSlugLower.includes('adly')) {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-cikuya-adly-ignored`,
            matchId: match.id,
            opponentName: match.opponentName || 'Cikuya',
            matchDate: match.matchDate,
            stage: match.stage || 'Matchday 1',
            type: 'ignored_invite',
            title: 'Mengabaikan Undangan (-3)',
            reason: 'Mengabaikan invite pertandingan (Matchday 1 vs Cikuya)',
            points: -3,
            orderKey: 0,
          });
        } else if (playerNameLower.includes('agung') || playerSlugLower.includes('agung')) {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-cikuya-agung-ignored`,
            matchId: match.id,
            opponentName: match.opponentName || 'Cikuya',
            matchDate: match.matchDate,
            stage: match.stage || 'Matchday 1',
            type: 'ignored_invite',
            title: 'Mengabaikan Undangan (-3)',
            reason: 'Mengabaikan invite pertandingan (Matchday 1 vs Cikuya)',
            points: -3,
            orderKey: 0,
          });
        } else if (playerNameLower.includes('ariel') || playerSlugLower.includes('ariel')) {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-cikuya-ariel-ignored`,
            matchId: match.id,
            opponentName: match.opponentName || 'Cikuya',
            matchDate: match.matchDate,
            stage: match.stage || 'Matchday 1',
            type: 'ignored_invite',
            title: 'Mengabaikan Undangan (-3)',
            reason: 'Mengabaikan invite pertandingan (Matchday 1 vs Cikuya)',
            points: -3,
            orderKey: 0,
          });
        } else if (playerNameLower.includes('ikam') || playerSlugLower.includes('ikam')) {
          penaltiesCount++;
          matchCreditEvents.push({
            id: `${match.id}-cikuya-ikam-no-show`,
            matchId: match.id,
            opponentName: match.opponentName || 'Cikuya',
            matchDate: match.matchDate,
            stage: match.stage || 'Matchday 1',
            type: 'no_show',
            title: 'Konfirmasi Hadir Tanpa Kabar (-4)',
            reason: 'Konfirmasi ikut namun tidak hadir ke laga (Matchday 1 vs Cikuya)',
            points: -4,
            orderKey: 0,
          });
        }
      }
    }

    // 2. Goals (+5)
    for (const ge of matchEvents) {
      if (ge.type === 'goal' || ge.type === 'penalty') {
        goalsCount++;
        statsMatchPoints += 5;
        if (isAfterJoinDate) {
          matchCreditEvents.push({
            id: ge.id || `${match.id}-goal-${ge.minute || 0}`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'goal',
            title: ge.type === 'penalty' ? 'Gol Penalti (+5)' : 'Mencetak Gol (+5)',
            reason: `Gol pada menit ke-${ge.minute || '—'}`,
            minute: ge.minute,
            points: 5,
            orderKey: Math.max(1, Number(ge.minute) || 1),
          });
        }
      }
    }

    // 3. Assists (+3)
    const directAssists = matchEvents.filter((e: any) => e.type === 'assist');
    for (const ae of directAssists) {
      assistsCount++;
      statsMatchPoints += 3;
      if (isAfterJoinDate) {
        matchCreditEvents.push({
          id: ae.id || `${match.id}-assist-${ae.minute || 0}`,
          matchId: match.id,
          opponentName: match.opponentName,
          matchDate: match.matchDate,
          stage: match.stage,
          type: 'assist',
          title: 'Memberikan Assist (+3)',
          reason: `Assist pada menit ke-${ae.minute || '—'}`,
          minute: ae.minute,
          points: 3,
          orderKey: Math.max(1, Number(ae.minute) || 1),
        });
      }
    }

    for (const ae of assistedMatchEvents) {
      if (!directAssists.some((d: any) => d.id === ae.id)) {
        assistsCount++;
        statsMatchPoints += 3;
        if (isAfterJoinDate) {
          matchCreditEvents.push({
            id: ae.id || `${match.id}-assisted-${ae.minute || 0}`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'assist',
            title: 'Memberikan Assist (+3)',
            reason: `Assist gol pada menit ke-${ae.minute || '—'}`,
            minute: ae.minute,
            points: 3,
            orderKey: Math.max(1, Number(ae.minute) || 1),
          });
        }
      }
    }

    // 4. Yellow Cards (-1)
    for (const yc of matchEvents) {
      if (yc.type === 'yellow_card') {
        yellowCount++;
        statsMatchPoints -= 1;
        if (isAfterJoinDate) {
          matchCreditEvents.push({
            id: yc.id || `${match.id}-yc-${yc.minute || 0}`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'yellow_card',
            title: 'Kartu Kuning (-1)',
            reason: `Peringatan kartu kuning menit ke-${yc.minute || '—'}`,
            minute: yc.minute,
            points: -1,
            orderKey: Math.max(1, Number(yc.minute) || 1),
          });
        }
      }
    }

    // 5. Red Cards (-3)
    for (const rc of matchEvents) {
      if (rc.type === 'red_card' || rc.type === 'second_yellow') {
        redCount++;
        statsMatchPoints -= 3;
        if (isAfterJoinDate) {
          matchCreditEvents.push({
            id: rc.id || `${match.id}-rc-${rc.minute || 0}`,
            matchId: match.id,
            opponentName: match.opponentName,
            matchDate: match.matchDate,
            stage: match.stage,
            type: 'red_card',
            title: rc.type === 'second_yellow' ? 'Kartu Merah (2 Kuning) (-3)' : 'Kartu Merah Langsung (-3)',
            reason: `Pelanggaran kartu merah menit ke-${rc.minute || '—'}`,
            minute: rc.minute,
            points: -3,
            orderKey: Math.max(1, Number(rc.minute) || 1),
          });
        }
      }
    }

    matchCreditEvents.sort((a, b) => a.orderKey - b.orderKey);
    candidateEvents.push(...matchCreditEvents);
  }

  // Simulasi Kredit Skor 100 secara kronologis:
  // Mulai dari 100; berkurang saat pelanggaran/kartu, pulih dengan gol/assist/tampil menuju maks 100.
  // Saat sudah 100, peristiwa positif tidak dicatat ke riwayat; hanya penurunan dan pemulihan menuju 100 yang dicatat.
  let creditScore = CREDIT_SCORE_MAX;
  let matchPoints = 0; // total pemulihan tercatat
  let disciplinePoints = 0; // total pengurangan tercatat (negatif)
  const activities: PerformanceActivity[] = [];

  for (const ev of candidateEvents) {
    if (ev.points < 0) {
      const prev = creditScore;
      const next = Math.max(CREDIT_SCORE_MIN, prev + ev.points);
      const actualDelta = next - prev;
      creditScore = next;
      if (actualDelta < 0) {
        disciplinePoints += actualDelta;
        activities.push({
          ...ev,
          points: actualDelta,
          rawPoints: ev.points,
          scoreBefore: prev,
          scoreAfter: next,
        });
      }
    } else if (ev.points > 0 && creditScore < CREDIT_SCORE_MAX) {
      const prev = creditScore;
      const next = Math.min(CREDIT_SCORE_MAX, prev + ev.points);
      const actualDelta = next - prev;
      creditScore = next;
      if (actualDelta > 0) {
        matchPoints += actualDelta;
        activities.push({
          ...ev,
          reason:
            actualDelta < ev.points
              ? `${ev.reason} (Pulih +${actualDelta} dari +${ev.points} ke maks. ${CREDIT_SCORE_MAX})`
              : ev.reason,
          points: actualDelta,
          rawPoints: ev.points,
          scoreBefore: prev,
          scoreAfter: next,
        });
      }
    }
  }

  // Tampilkan riwayat terbaru di urutan paling atas
  activities.reverse();

  const totalPoints = creditScore;

  // Status Indiscipline: jika Kredit Skor mencapai <= 70 (berkurang >= 30 poin dari 100)
  const isIndiscipline = totalPoints <= INDISCIPLINE_CREDIT_THRESHOLD;
  let status: 'Active' | 'INDISCIPLINE' | 'Injured' | 'Inactive' = isIndiscipline
    ? 'INDISCIPLINE'
    : isPlayerInactiveOrInjured
    ? (playerStatusLower === 'inactive' ? 'Inactive' : 'Injured')
    : 'Active';

  const badgeColor = getExpBadgeColor(totalPoints);

  return {
    totalPoints,
    matchPoints,
    statsMatchPoints,
    disciplinePoints,
    goalsCount,
    assistsCount,
    appearancesCount,
    yellowCount,
    redCount,
    penaltiesCount,
    isIndiscipline,
    status,
    badgeColor,
    activities,
  };
}

