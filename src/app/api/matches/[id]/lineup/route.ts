import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { recalculateAllPlayerStats } from '@/lib/stats';
import { revalidateMatchAndStatsCaches } from '@/lib/articleCache';
import { ensureDbColumns } from '@/lib/dbMigrations';
import {
  isMatchOnOrAfterEnrollment,
  getMatchSeasonYear,
  getPlayerStatusMeta,
} from '@/lib/seasonPlayer';
import { applyManualClockAction } from '@/lib/manualMatchClock';

function parseNullableInt(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const parsed = parseInt(val, 10);
  return isNaN(parsed) ? null : parsed;
}

function parseIntDef(val: any, def: number): number {
  if (val === null || val === undefined || val === '') return def;
  const parsed = parseInt(val, 10);
  return isNaN(parsed) ? def : parsed;
}

function parseNullableFloat(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const parsed = parseFloat(val);
  return isNaN(parsed) ? null : parsed;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: matchId } = await params;
    const body = await req.json();
    const { lineups, events, formation, status, homeScore, awayScore, duration, isLiveEnabled, matchMode, nonSquadReasons, pin } = body;

    const session = await getAdminSession();
    let isAuthorized = Boolean(session);

    if (!isAuthorized && pin) {
      let expectedPin = '1234';
      try {
        const setting = await (prisma as any).systemSetting?.findUnique({
          where: { id: 'default' },
        });
        if (setting?.securityPin) {
          expectedPin = setting.securityPin;
        }
      } catch (dbErr) {
        console.warn('DB error reading securityPin:', dbErr);
      }
      if (String(pin).trim() === String(expectedPin).trim()) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: 'Tidak sah: Sesi admin atau PIN keamanan diperlukan' }, { status: 401 });
    }

    await ensureDbColumns().catch(() => {});
    const updateData: any = {};
    if (formation !== undefined) updateData.formation = formation;
    if (status !== undefined) updateData.status = status;
    if (homeScore !== undefined) updateData.homeScore = parseNullableInt(homeScore);
    if (awayScore !== undefined) updateData.awayScore = parseNullableInt(awayScore);
    if (duration !== undefined) updateData.duration = parseIntDef(duration, 60);
    if (isLiveEnabled !== undefined) updateData.isLiveEnabled = Boolean(isLiveEnabled);

    if (Object.keys(updateData).length > 0) {
      await prisma.footballMatch.update({
        where: { id: matchId },
        data: updateData,
      });
    }

    if (matchMode === 'manual' || matchMode === 'live' || matchMode === 'non_live') {
      await applyManualClockAction(matchId, 'set_mode', { mode: matchMode }).catch(() => {});
      if (matchMode === 'manual' && status === 'finished') {
        await applyManualClockAction(matchId, 'fulltime', { duration: parseIntDef(duration, 60) }).catch(() => {});
      }
    }

    // Reset old lineups
    await prisma.matchLineup.deleteMany({ where: { matchId } });
    if (events !== undefined) {
      await prisma.matchEvent.deleteMany({ where: { matchId } });
    }

    // Insert new lineups (pastikan setiap playerId unik, starters diprioritaskan)
    if (Array.isArray(lineups) && lineups.length > 0) {
      const seenPlayerIds = new Set<string>();
      const sanitizedLineups: any[] = [];

      // Starters first
      for (const l of lineups.filter((x: any) => x.isStarter)) {
        if (l.playerId && !seenPlayerIds.has(l.playerId)) {
          seenPlayerIds.add(l.playerId);
          sanitizedLineups.push(l);
        }
      }
      // Bench second (tidak boleh ada yang sudah masuk starter)
      for (const l of lineups.filter((x: any) => !x.isStarter)) {
        if (l.playerId && !seenPlayerIds.has(l.playerId)) {
          seenPlayerIds.add(l.playerId);
          sanitizedLineups.push(l);
        }
      }

      await prisma.matchLineup.createMany({
        data: sanitizedLineups.map((l: any) => ({
          matchId,
          playerId: l.playerId,
          isStarter: Boolean(l.isStarter),
          pitchPosition: l.pitchPosition || 'SUB',
          positionName: l.positionName || 'Substitute',
          x: parseNullableFloat(l.x),
          y: parseNullableFloat(l.y),
        })),
      });
    }

    // Insert new events
    if (Array.isArray(events) && events.length > 0) {
      const hasUnknown = events.some(
        (e: any) => e.playerId === 'unknown' || e.playerId === 'unknown-player' || e.assistPlayerId === 'unknown' || e.assistPlayerId === 'unknown-player'
      );
      if (hasUnknown) {
        await prisma.player.upsert({
          where: { id: 'unknown-player' },
          update: { isGuest: true, hidePhoto: true },
          create: {
            id: 'unknown-player',
            name: 'Tidak Diketahui',
            slug: 'tidak-diketahui',
            number: 0,
            position: 'FORWARD',
            photoUrl: '/playertemplate.webp',
            bio: 'Pemain Tidak Diketahui',
            isGuest: true,
            hidePhoto: true,
            status: 'Inactive',
          },
        });
      }

      await prisma.matchEvent.createMany({
        data: events.map((e: any) => ({
          matchId,
          playerId: (e.playerId === 'unknown' || e.playerId === 'unknown-player') ? 'unknown-player' : e.playerId,
          assistPlayerId: (e.assistPlayerId === 'unknown' || e.assistPlayerId === 'unknown-player')
            ? 'unknown-player'
            : (e.assistPlayerId || null),
          type: e.type,
          minute: parseIntDef(e.minute, 0),
          description: e.description || '',
        })),
      });
    }

    // Handle non-squad player reasons in MatchAttendance
    const activePlayerIds = new Set(Array.isArray(lineups) ? lineups.map((l: any) => l.playerId) : []);
    const explicitlyHandledNonSquadIds = new Set<string>();

    if (nonSquadReasons && typeof nonSquadReasons === 'object') {
      for (const [pId, reasonVal] of Object.entries(nonSquadReasons)) {
        if (activePlayerIds.has(pId)) continue;

        const reason = typeof reasonVal === 'string' ? reasonVal.trim() : '';
        const existing = await prisma.matchAttendance.findFirst({
          where: { matchId, playerId: pId },
        });

        if (!reason) {
          if (existing && existing.declineReason) {
            await prisma.matchAttendance.update({
              where: { id: existing.id },
              data: {
                status: 'DECLINED',
                declineReason: 'Tidak terdaftar',
              },
            });
            explicitlyHandledNonSquadIds.add(pId);
          }
          continue;
        }
        explicitlyHandledNonSquadIds.add(pId);

        const normalizedReason =
          reason === 'Tidak terdaftar' || reason === 'Tidak masuk skuad'
            ? 'Tidak terdaftar'
            : reason;

        if (existing) {
          await prisma.matchAttendance.update({
            where: { id: existing.id },
            data: {
              status: 'DECLINED',
              declineReason: normalizedReason,
            },
          });
        } else {
          const pRec = await prisma.player.findUnique({ where: { id: pId } });
          await prisma.matchAttendance.create({
            data: {
              matchId,
              playerId: pId,
              playerName: pRec?.name || 'Player',
              playerType: 'SQUAD',
              status: 'DECLINED',
              declineReason: normalizedReason,
              isLateDecline: false,
            },
          });
        }
      }
    }

    // Snapshot per-match "Inactive" / "Cedera" status for past/finished matches
    // so toggling a player back to Active later never overwrites this match's status.
    const matchForSnapshot = await prisma.footballMatch.findUnique({
      where: { id: matchId },
      select: { id: true, status: true, matchDate: true, seasonName: true },
    });
    const isMatchPastOrFinished =
      status === 'finished' ||
      matchForSnapshot?.status === 'finished' ||
      (matchForSnapshot?.matchDate ? new Date(matchForSnapshot.matchDate).getTime() <= Date.now() : false);

    const matchSeasonYear = getMatchSeasonYear(matchForSnapshot);
    const isPre2026Season = matchSeasonYear > 0 && matchSeasonYear <= 2025;
    const matchDateMs = matchForSnapshot?.matchDate ? new Date(matchForSnapshot.matchDate).getTime() : NaN;

    if (matchForSnapshot && isMatchPastOrFinished && !isPre2026Season) {
      const mSeason = (matchForSnapshot.seasonName || '').trim().toLowerCase();
      const mYear =
        matchForSnapshot.seasonName?.match(/\d{4}/)?.[0] ||
        (matchForSnapshot.matchDate ? new Date(matchForSnapshot.matchDate).getFullYear().toString() : '');

      const inactiveOrInjuredPlayers = await prisma.player.findMany({
        where: {
          isGuest: false,
          NOT: { id: 'unknown-player' },
          status: { in: ['Inactive', 'inactive', 'INACTIVE', 'Injured', 'injured', 'Cedera', 'cedera'] },
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          joinDate: true,
          seasonData: true,
          seasons: { select: { name: true, year: true } },
        },
      });

      if (inactiveOrInjuredPlayers.length > 0) {
        const existingMatchAtts = await prisma.matchAttendance.findMany({
          where: {
            matchId,
            playerId: { in: inactiveOrInjuredPlayers.map((p) => p.id) },
          },
          select: { id: true, playerId: true, declineReason: true },
        });
        const attByPlayer = new Map(existingMatchAtts.map((a) => [a.playerId, a]));

        for (const p of inactiveOrInjuredPlayers) {
          if (activePlayerIds.has(p.id) || explicitlyHandledNonSquadIds.has(p.id)) continue;

          const hasSeasons = p.seasons.length > 0;
          if (hasSeasons) {
            const inSeason = p.seasons.some((s) => {
              const sName = (s.name || '').trim().toLowerCase();
              const sYear = s.year?.toString() || s.name?.match(/\d{4}/)?.[0] || '';
              return (mSeason && sName === mSeason) || (mYear && sYear === mYear);
            });
            if (!inSeason) continue;
          }

          if (!isMatchOnOrAfterEnrollment(p, matchForSnapshot)) continue;

          const pStatusLower = (p.status || '').trim().toLowerCase();
          const isInactive = pStatusLower === 'inactive';
          const meta = getPlayerStatusMeta(p);
          const sinceIso = isInactive ? meta.inactiveSince : meta.injuredSince;
          if (sinceIso && !isNaN(matchDateMs)) {
            const sinceMs = new Date(sinceIso).getTime();
            if (!isNaN(sinceMs) && matchDateMs < sinceMs) continue;
          }

          const existingAtt = attByPlayer.get(p.id);
          if (existingAtt?.declineReason?.trim()) continue;

          const snapshotReason = isInactive ? 'Inactive' : 'Cedera';

          if (existingAtt) {
            await prisma.matchAttendance.update({
              where: { id: existingAtt.id },
              data: {
                status: 'DECLINED',
                declineReason: snapshotReason,
                isLateDecline: false,
              },
            });
          } else {
            await prisma.matchAttendance.create({
              data: {
                matchId,
                playerId: p.id,
                playerName: p.name,
                playerType: 'SQUAD',
                status: 'DECLINED',
                declineReason: snapshotReason,
                isLateDecline: false,
              },
            });
          }
        }
      }
    }

    // For active squad players in the lineup:
    // 1) Remove auto status-snapshot rows (no invite/decline timestamp) so they don't get flagged unconfirmed
    // 2) If they previously declined a real invite, mark as manual confirm so they stay 0 recovery pts
    if (activePlayerIds.size > 0) {
      const activeIdsArr = Array.from(activePlayerIds);
      await prisma.matchAttendance.deleteMany({
        where: {
          matchId,
          playerId: { in: activeIdsArr },
          status: 'DECLINED',
          invitedAt: null,
          declinedAt: null,
        },
      });
      await prisma.matchAttendance.updateMany({
        where: {
          matchId,
          playerId: { in: activeIdsArr },
          status: 'DECLINED',
          OR: [{ invitedAt: { not: null } }, { declinedAt: { not: null } }],
        },
        data: {
          status: 'CONFIRMED',
          isManualConfirm: true,
          isLateDecline: false,
          declineReason: null,
        },
      });
    }

    await recalculateAllPlayerStats();

    try {
      revalidateMatchAndStatsCaches(matchId);
    } catch (revErr) {
      console.warn('Lineup revalidatePath warning:', revErr);
    }

    const updatedMatch = await prisma.footballMatch.findUnique({
      where: { id: matchId },
      include: {
        lineups: { include: { player: true } },
        events: { include: { player: true, assistPlayer: true } },
        attendances: true,
      },
    });

    return NextResponse.json(updatedMatch);
  } catch (error: any) {
    console.error('Lineup Save Error:', error);
    return NextResponse.json({ error: error?.message || 'Gagal memperbarui susunan pemain & event' }, { status: 500 });
  }
}
