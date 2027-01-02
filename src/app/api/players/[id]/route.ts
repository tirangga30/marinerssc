import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { cleanupUnusedUploads } from '@/lib/cleanup';
import { renamePlayerPhotoFile } from '@/lib/fileNaming';
import {
  parsePlayerSeasonData,
  isMatchOnOrAfterEnrollment,
  getMatchSeasonYear,
  getPlayerStatusMeta,
} from '@/lib/seasonPlayer';
import { getAllKnownTemplateUrls } from '@/lib/seasonTemplates';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const player = await prisma.player.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
      },
      include: {
        seasons: true,
      },
    });

    if (!player) {
      return NextResponse.json({ error: 'Pemain tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(player);
  } catch (error) {
    console.error('GET /api/players/[id] error:', error);
    return NextResponse.json({ error: 'Gagal mengambil data pemain' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Sesi berakhir. Silakan login ulang di portal admin.' }, { status: 401 });
    }

    const { id } = await params;
    const data = await req.json();

    const existingPlayer = await prisma.player.findUnique({
      where: { id },
      include: { seasons: true },
    });
    if (!existingPlayer) {
      return NextResponse.json({ error: 'Pemain tidak ditemukan' }, { status: 404 });
    }

    const updateData: any = {};
    if (data.name !== undefined) {
      updateData.name = data.name;
      let baseSlug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      let slug = baseSlug;
      const existingSlug = await prisma.player.findFirst({
        where: { slug, NOT: { id } },
      });
      if (existingSlug) {
        slug = `${baseSlug}-${parseInt(data.number) || existingPlayer.number}`;
      }
      const existingSlug2 = await prisma.player.findFirst({
        where: { slug, NOT: { id } },
      });
      if (existingSlug2) {
        slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
      }
      updateData.slug = slug;
    }

    // Determine target season if provided
    const targetSeason = (data.seasonName || data.seasonId || '').trim();

    // 1. Number validation and season override
    let targetNumber = existingPlayer.number;
    if (data.number !== undefined) {
      const newNum = parseInt(data.number);
      targetNumber = newNum;

      if (!existingPlayer.isGuest) {
        if (targetSeason) {
          // Check conflict strictly among other players in this target season
          const otherPlayersInSeason = await prisma.player.findMany({
            where: {
              isGuest: false,
              NOT: { id },
              seasons: { some: { OR: [{ name: targetSeason }, { id: targetSeason }] } },
            },
            select: { id: true, name: true, number: true, seasonData: true },
          });

          const conflictPlayer = otherPlayersInSeason.find((p) => {
            const sd = parsePlayerSeasonData(p.seasonData);
            const resolvedNum = typeof sd[targetSeason]?.number === 'number' ? sd[targetSeason].number : p.number;
            return resolvedNum === newNum;
          });

          if (conflictPlayer) {
            return NextResponse.json(
              { error: `Nomor punggung ${newNum} sudah digunakan oleh ${conflictPlayer.name} di musim ${targetSeason}.` },
              { status: 400 }
            );
          }
        } else if (newNum !== existingPlayer.number) {
          const conflict = await prisma.player.findFirst({
            where: {
              number: newNum,
              isGuest: false,
              NOT: { id },
            },
          });
          if (conflict) {
            return NextResponse.json(
              { error: `Nomor punggung ${newNum} sudah digunakan oleh ${conflict.name}.` },
              { status: 400 }
            );
          }
        }
      }
    }

    if (data.position !== undefined) {
      const p = (data.position || '').trim().toUpperCase();
      if (p === 'GK' || p === 'GOALKEEPER') updateData.position = 'GOALKEEPER';
      else if (p === 'DF' || p === 'DEFENDER' || p.includes('CB') || p.includes('LB') || p.includes('RB')) updateData.position = 'DEFENDER';
      else if (p === 'MF' || p === 'MIDFIELDER' || p.includes('CM') || p.includes('CAM') || p.includes('CDM')) updateData.position = 'MIDFIELDER';
      else updateData.position = 'FORWARD';
    }
    if (data.nationality !== undefined) updateData.nationality = typeof data.nationality === 'string' ? data.nationality.trim() : '';
    if (data.birthDate !== undefined) updateData.birthDate = data.birthDate ? new Date(data.birthDate) : null;
    if (data.joinDate !== undefined) updateData.joinDate = data.joinDate ? new Date(data.joinDate) : null;
    if (data.heightCm !== undefined) updateData.heightCm = data.heightCm ? parseInt(data.heightCm) : null;
    if (data.weightKg !== undefined) updateData.weightKg = data.weightKg ? parseInt(data.weightKg) : null;

    // 2. Photo validation
    let targetPhotoUrl = existingPlayer.photoUrl;
    const knownTemplateUrls = await getAllKnownTemplateUrls();
    if (data.photoUrl !== undefined) {
      const rawPhotoUrl = (data.photoUrl || '').trim();
      const systemSetting = await (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null);
      const clubDefaultTemplate = (systemSetting?.playerDefaultPhoto || '').trim();

      const isHistoricalSeasonTemplate = Boolean(
        rawPhotoUrl &&
          rawPhotoUrl !== '/playertemplate.webp' &&
          rawPhotoUrl !== clubDefaultTemplate &&
          knownTemplateUrls.has(rawPhotoUrl)
      );

      const isCurrentDefaultTemplate =
        !isHistoricalSeasonTemplate &&
        (!rawPhotoUrl ||
          rawPhotoUrl === '/playertemplate.webp' ||
          rawPhotoUrl === clubDefaultTemplate ||
          rawPhotoUrl.includes('playertemplate') ||
          rawPhotoUrl.includes('unsplash.com'));

      if (!isCurrentDefaultTemplate && !isHistoricalSeasonTemplate) {
        const existingPhotoPlayer = await prisma.player.findFirst({
          where: {
            photoUrl: rawPhotoUrl,
            NOT: { id },
          },
        });
        if (existingPhotoPlayer) {
          return NextResponse.json(
            { error: `Foto ini sudah digunakan oleh pemain lain (${existingPhotoPlayer.name}). Silakan gunakan file foto lain.` },
            { status: 400 }
          );
        }
      }
      targetPhotoUrl = isCurrentDefaultTemplate ? '/playertemplate.webp' : rawPhotoUrl;
    }

    if (data.bio !== undefined) updateData.bio = data.bio;
    if (data.isCaptain !== undefined) updateData.isCaptain = Boolean(data.isCaptain);
    if (data.isFeatured !== undefined) updateData.isFeatured = Boolean(data.isFeatured);
    if (data.status !== undefined) updateData.status = data.status;
    if (data.phone !== undefined) updateData.phone = data.phone ? String(data.phone).trim() : null;
    if (data.isGuest !== undefined) {
      updateData.isGuest = Boolean(data.isGuest);
      if (!updateData.isGuest) {
        updateData.guestMatchId = null;
      }
    }
    if (data.goals !== undefined) updateData.goals = parseInt(data.goals || 0);
    if (data.assists !== undefined) updateData.assists = parseInt(data.assists || 0);
    if (data.appearances !== undefined) updateData.appearances = parseInt(data.appearances || 0);
    if (data.yellowCards !== undefined) updateData.yellowCards = parseInt(data.yellowCards || 0);
    if (data.redCards !== undefined) updateData.redCards = parseInt(data.redCards || 0);

    // 3. Handle season-specific data isolation & safe photo rename
    let seasonToConnect = targetSeason
      ? await prisma.season.findFirst({
          where: { OR: [{ name: targetSeason }, { id: targetSeason }] },
        })
      : null;

    const targetSeasonKey = seasonToConnect?.name || targetSeason;

    const finalPos = updateData.position || existingPlayer.position;
    const finalName = updateData.name || existingPlayer.name;
    const existingSeasonMapPre = parsePlayerSeasonData(existingPlayer.seasonData);
    const isPhotoUsedByOtherSeason = Boolean(
      targetPhotoUrl &&
        Object.entries(existingSeasonMapPre).some(
          ([k, v]) => k !== '_meta' && k !== targetSeasonKey && v?.photoUrl === targetPhotoUrl
        )
    );

    if (
      targetPhotoUrl &&
      targetPhotoUrl.startsWith('/uploads/players/') &&
      !knownTemplateUrls.has(targetPhotoUrl) &&
      !isPhotoUsedByOtherSeason
    ) {
      const renamedUrl = renamePlayerPhotoFile(targetPhotoUrl, finalPos, targetNumber, finalName, targetSeasonKey || null);
      if (renamedUrl) {
        targetPhotoUrl = renamedUrl;
      }
    }

    const isLoanPlayer = data.isGuest !== undefined ? Boolean(data.isGuest) : existingPlayer.isGuest;

    if (!isLoanPlayer) {
      if (!seasonToConnect && (data.isGuest === false || existingPlayer.seasons.length === 0)) {
        seasonToConnect =
          (await prisma.season.findFirst({ where: { isCurrent: true } })) ||
          (await prisma.season.findFirst({ orderBy: { year: 'desc' } }));
      }

      if (seasonToConnect) {
        updateData.seasons = {
          connect: { id: seasonToConnect.id },
        };
      }
    }

    const normalizePlayerStatus = (s?: string | null) => {
      const lower = (s || '').trim().toLowerCase();
      if (lower === 'inactive') return 'inactive';
      if (lower === 'injured' || lower === 'cedera') return 'injured';
      return 'active';
    };

    const prevStatusNorm = normalizePlayerStatus(existingPlayer.status);
    const nextStatusNorm =
      data.status !== undefined ? normalizePlayerStatus(data.status) : prevStatusNorm;
    const statusChanged = data.status !== undefined && !isLoanPlayer && prevStatusNorm !== nextStatusNorm;
    const prevMeta = getPlayerStatusMeta(existingPlayer);
    const statusTransitionNowIso = new Date().toISOString();

    if (targetSeasonKey) {
      const seasonMap = parsePlayerSeasonData(existingPlayer.seasonData);

      // Snapshot EVERY other season per-field (photoUrl & number) if missing,
      // even when the other season already has an entry (e.g. { enrolledAt: "..." }).
      // This guarantees editing in 2027 will NEVER mutate 2026 (or earlier) data!
      const otherSeasonKeys = new Set<string>();
      existingPlayer.seasons.forEach((s) => {
        if (s.name && s.name !== targetSeasonKey) {
          otherSeasonKeys.add(s.name);
        }
      });
      Object.keys(seasonMap).forEach((k) => {
        if (k !== '_meta' && k !== targetSeasonKey) {
          otherSeasonKeys.add(k);
        }
      });

      otherSeasonKeys.forEach((sKey) => {
        const prevEntry = seasonMap[sKey] || {};
        const needsPhoto = !prevEntry.photoUrl;
        const needsNumber = typeof prevEntry.number !== 'number';
        if (needsPhoto || needsNumber) {
          seasonMap[sKey] = {
            ...prevEntry,
            ...(needsPhoto ? { photoUrl: existingPlayer.photoUrl } : {}),
            ...(needsNumber ? { number: existingPlayer.number } : {}),
          };
        }
      });

      // Set target season overrides (preserve enrolledAt and any other existing keys)
      const wasAlreadyInTargetSeason = existingPlayer.seasons.some(
        (s) => s.name === targetSeasonKey || s.id === targetSeason
      );
      const prevSeasonOverride = seasonMap[targetSeasonKey] || {};
      seasonMap[targetSeasonKey] = {
        ...prevSeasonOverride,
        photoUrl: targetPhotoUrl,
        number: targetNumber,
        ...(!wasAlreadyInTargetSeason && !isLoanPlayer && !prevSeasonOverride.enrolledAt
          ? { enrolledAt: statusTransitionNowIso }
          : {}),
      };

      if (statusChanged) {
        const nextMeta = { ...(seasonMap['_meta'] || {}) };
        if (nextStatusNorm === 'inactive') {
          nextMeta.inactiveSince = statusTransitionNowIso;
        } else if (prevStatusNorm === 'inactive') {
          delete nextMeta.inactiveSince;
        }
        if (nextStatusNorm === 'injured') {
          nextMeta.injuredSince = statusTransitionNowIso;
        } else if (prevStatusNorm === 'injured') {
          delete nextMeta.injuredSince;
        }
        seasonMap['_meta'] = nextMeta;
      }

      updateData.seasonData = JSON.stringify(seasonMap);

      // Also update baseline if target season is marked as current or is the only season
      const targetSeasonObj =
        seasonToConnect || existingPlayer.seasons.find((s) => s.name === targetSeasonKey || s.id === targetSeason);
      if (!targetSeasonObj || targetSeasonObj.isCurrent || existingPlayer.seasons.length <= 1) {
        updateData.photoUrl = targetPhotoUrl;
        updateData.number = targetNumber;
      }
    } else {
      if (data.photoUrl !== undefined) updateData.photoUrl = targetPhotoUrl;
      if (data.number !== undefined) updateData.number = targetNumber;

      if (statusChanged) {
        const seasonMap = parsePlayerSeasonData(existingPlayer.seasonData);
        const nextMeta = { ...(seasonMap['_meta'] || {}) };
        if (nextStatusNorm === 'inactive') {
          nextMeta.inactiveSince = statusTransitionNowIso;
        } else if (prevStatusNorm === 'inactive') {
          delete nextMeta.inactiveSince;
        }
        if (nextStatusNorm === 'injured') {
          nextMeta.injuredSince = statusTransitionNowIso;
        } else if (prevStatusNorm === 'injured') {
          delete nextMeta.injuredSince;
        }
        seasonMap['_meta'] = nextMeta;
        updateData.seasonData = JSON.stringify(seasonMap);
      }
    }

    const player = await prisma.player.update({
      where: { id },
      data: updateData,
      include: {
        seasons: true,
      },
    });

    // Freeze historical per-match status when player status toggles (Active <-> Inactive <-> Injured)
    // so past match history rows never retroactively flip between "Inactive" and "Tidak terdaftar".
    // Season 2025 (and earlier) NEVER gets "Inactive" snapshotted.
    if (statusChanged) {
      const snapshotLabel =
        prevStatusNorm === 'inactive'
          ? 'Inactive'
          : prevStatusNorm === 'injured'
          ? 'Cedera'
          : 'Tidak terdaftar';

      const enrolledSeasonNames = new Set(
        (existingPlayer.seasons || [])
          .map((s) => (s.name || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const enrolledSeasonYears = new Set(
        (existingPlayer.seasons || [])
          .map((s) => s.year?.toString() || s.name?.match(/\d{4}/)?.[0])
          .filter(Boolean)
      );
      const hasSeasons = enrolledSeasonNames.size > 0 || enrolledSeasonYears.size > 0;

      const prevInactiveSinceMs = prevMeta.inactiveSince ? new Date(prevMeta.inactiveSince).getTime() : NaN;
      const prevInjuredSinceMs = prevMeta.injuredSince ? new Date(prevMeta.injuredSince).getTime() : NaN;

      const now = new Date();
      const pastMatches = await prisma.footballMatch.findMany({
        where: {
          OR: [{ status: 'finished' }, { matchDate: { lte: now } }],
        },
        select: {
          id: true,
          matchDate: true,
          seasonName: true,
          status: true,
          lineups: {
            where: { playerId: id },
            select: { id: true },
          },
          attendances: {
            where: { playerId: id },
            select: { id: true, status: true, declineReason: true, invitedAt: true, declinedAt: true },
          },
        },
      });

      for (const m of pastMatches) {
        if (m.lineups.length > 0) continue;

        const matchSeasonYear = getMatchSeasonYear(m);
        const isPre2026Season = matchSeasonYear > 0 && matchSeasonYear <= 2025;
        const matchDateMs = m.matchDate ? new Date(m.matchDate).getTime() : NaN;

        // Clean up any accidental auto-snapshot "Inactive" on 2025 or earlier matches
        if (isPre2026Season) {
          const existingAtt = m.attendances[0];
          if (
            existingAtt &&
            existingAtt.declineReason?.trim().toLowerCase() === 'inactive' &&
            !existingAtt.invitedAt &&
            !existingAtt.declinedAt
          ) {
            await prisma.matchAttendance.delete({ where: { id: existingAtt.id } });
          }
          continue;
        }

        if (hasSeasons) {
          const mSeason = (m.seasonName || '').trim().toLowerCase();
          const mYear =
            m.seasonName?.match(/\d{4}/)?.[0] ||
            (m.matchDate ? new Date(m.matchDate).getFullYear().toString() : '');
          if (!enrolledSeasonNames.has(mSeason) && !enrolledSeasonYears.has(mYear)) {
            continue;
          }
        }

        if (!isMatchOnOrAfterEnrollment(existingPlayer, m)) continue;

        // Only snapshot "Inactive"/"Cedera" for matches that actually occurred while the player held that status
        if (
          prevStatusNorm === 'inactive' &&
          !isNaN(prevInactiveSinceMs) &&
          !isNaN(matchDateMs) &&
          matchDateMs < prevInactiveSinceMs
        ) {
          continue;
        }
        if (
          prevStatusNorm === 'injured' &&
          !isNaN(prevInjuredSinceMs) &&
          !isNaN(matchDateMs) &&
          matchDateMs < prevInjuredSinceMs
        ) {
          continue;
        }

        const existingAtt = m.attendances[0];
        if (existingAtt?.declineReason?.trim()) {
          if (
            prevStatusNorm === 'inactive' &&
            existingAtt.declineReason.trim().toLowerCase().includes('exempt')
          ) {
            await prisma.matchAttendance.update({
              where: { id: existingAtt.id },
              data: {
                status: 'DECLINED',
                declineReason: 'Inactive',
                isLateDecline: false,
              },
            });
          }
          continue;
        }

        if (existingAtt) {
          // Preserve existing attendance records when player was previously active
          // (so Kredit Skor discipline penalties on INVITED/CONFIRMED/late DECLINED stay intact)
          if (prevStatusNorm === 'inactive' || prevStatusNorm === 'injured') {
            await prisma.matchAttendance.update({
              where: { id: existingAtt.id },
              data: {
                status: 'DECLINED',
                declineReason: snapshotLabel,
                isLateDecline: false,
              },
            });
          }
        } else {
          await prisma.matchAttendance.create({
            data: {
              matchId: m.id,
              playerId: id,
              playerName: existingPlayer.name,
              playerType: 'SQUAD',
              status: 'DECLINED',
              declineReason: snapshotLabel,
              isLateDecline: false,
            },
          });
        }
      }

      // If reactivating, clear any auto-snapshot rows on future matches that haven't started yet
      if (prevStatusNorm === 'inactive' && nextStatusNorm === 'active') {
        const futureMatches = await prisma.footballMatch.findMany({
          where: {
            status: { not: 'finished' },
            matchDate: { gt: now },
          },
          select: { id: true },
        });
        if (futureMatches.length > 0) {
          await prisma.matchAttendance.deleteMany({
            where: {
              playerId: id,
              matchId: { in: futureMatches.map((fm) => fm.id) },
              status: 'DECLINED',
              declineReason: 'Inactive',
              invitedAt: null,
              declinedAt: null,
            },
          });
        }
      }

      revalidatePath('/matches');
    }

    // Automatically remove replaced unreferenced files from disk
    await cleanupUnusedUploads();

    revalidatePath('/');
    revalidatePath('/players');
    revalidatePath(`/players/${player.slug}`);
    revalidatePath('/admin/players');
    revalidatePath('/stats');

    return NextResponse.json(player);
  } catch (error: any) {
    console.error('PUT /api/players error:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui data pemain' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Sesi berakhir. Silakan login ulang di portal admin.' }, { status: 401 });
    }

    const { id } = await params;
    await prisma.player.delete({ where: { id } });

    // Automatically remove deleted player's files from disk
    await cleanupUnusedUploads();

    revalidatePath('/');
    revalidatePath('/players');
    revalidatePath('/stats');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/players error:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal menghapus pemain' },
      { status: 500 }
    );
  }
}
