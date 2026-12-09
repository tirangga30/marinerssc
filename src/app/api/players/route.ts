import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { cleanupUnusedUploads } from '@/lib/cleanup';
import { resolvePlayerForSeason } from '@/lib/seasonPlayer';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const matchId = searchParams.get('matchId');
    const guestsOnly = searchParams.get('guestsOnly') === 'true';

    const unknownExclusion = [
      { id: 'unknown-player' },
      { slug: 'tidak-diketahui' },
      { name: 'Tidak Diketahui' },
    ];

    // Auto-heal: Pastikan pemain yang sudah ditarik / terdaftar di skuad musim resmi tidak tertinggal berstatus isGuest: true
    try {
      await prisma.player.updateMany({
        where: {
          isGuest: true,
          seasons: { some: {} },
        },
        data: {
          isGuest: false,
          guestMatchId: null,
        },
      });
    } catch {}

    let whereClause: any = {
      isGuest: false,
      NOT: unknownExclusion,
      OR: [
        { member: null },
        { member: { isPermanent: true } },
      ],
    };

    if (guestsOnly) {
      whereClause = {
        isGuest: true,
        NOT: unknownExclusion,
      };
    } else if (matchId) {
      whereClause = {
        NOT: unknownExclusion,
      }; // Ambil semua pemain agar dapat memisahkan skuad utama, tamu match ini, dan rekomendasi tamu match lain

      // Auto-sync confirmed members for this match into Player table so they can be dragged in lineup
      try {
        const confirmedMemberAttendances = await prisma.matchAttendance.findMany({
          where: {
            matchId,
            status: 'CONFIRMED',
            memberId: { not: null },
          },
          include: { member: true },
        });

        for (const att of confirmedMemberAttendances) {
          if (att.member) {
            let p = att.member.playerId
              ? await prisma.player.findUnique({ where: { id: att.member.playerId } })
              : null;

            if (!p) {
              p = await prisma.player.findFirst({
                where: { name: att.member.fullName },
              });
            }

            if (!p) {
              let baseSlug = att.member.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
              let slug = baseSlug;
              if (await prisma.player.findUnique({ where: { slug } })) {
                slug = `${baseSlug}-${att.member.jerseyNumber}`;
              }

              let num = att.member.jerseyNumber;
              if (await prisma.player.findFirst({ where: { number: num } })) {
                let altNum = 30;
                while (await prisma.player.findFirst({ where: { number: altNum } })) {
                  altNum++;
                }
                num = altNum;
              }

              p = await prisma.player.create({
                data: {
                  name: att.member.fullName,
                  slug,
                  number: num,
                  position: (() => {
                    const pos = (att.member.position || '').toUpperCase();
                    if (pos === 'GK' || pos === 'GOALKEEPER') return 'GOALKEEPER';
                    if (pos === 'DF' || pos === 'DEFENDER') return 'DEFENDER';
                    if (pos === 'MF' || pos === 'MIDFIELDER') return 'MIDFIELDER';
                    return 'FORWARD';
                  })(),
                  photoUrl: att.member.photoUrl || '/defaultplayer.webp',
                  isGuest: false,
                  bio: `Member Soccer Community (${att.member.tier})`,
                },
              });
            }

            if (att.member.playerId !== p.id) {
              await prisma.member.update({
                where: { id: att.member.id },
                data: { playerId: p.id },
              });
            }

            if (att.playerId !== p.id) {
              await prisma.matchAttendance.update({
                where: { id: att.id },
                data: { playerId: p.id },
              });
            }
          }
        }

        // Auto-sync guest players created specifically for this match into matchAttendance
        const matchHasAttendance = await prisma.matchAttendance.count({ where: { matchId } });
        if (matchHasAttendance > 0) {
          const matchGuests = await prisma.player.findMany({
            where: { isGuest: true, guestMatchId: matchId },
          });
          for (const g of matchGuests) {
            const hasAtt = await prisma.matchAttendance.findFirst({
              where: { matchId, playerId: g.id },
            });
            if (!hasAtt) {
              await prisma.matchAttendance.create({
                data: {
                  matchId,
                  playerId: g.id,
                  playerType: 'GUEST',
                  playerName: g.name,
                  status: 'CONFIRMED',
                },
              });
            }
          }
        }
      } catch (syncErr) {
        console.error('Error syncing confirmed members to player table:', syncErr);
      }
    }

    const season = searchParams.get('season');
    const seasonId = searchParams.get('seasonId');
    if (seasonId) {
      whereClause.seasons = { some: { id: seasonId } };
    } else if (season && season !== 'all') {
      whereClause.seasons = { some: { name: season } };
    }

    const players = await prisma.player.findMany({
      where: whereClause,
      include: {
        member: {
          select: {
            id: true,
            isPermanent: true,
            tier: true,
          },
        },
        seasons: {
          select: {
            id: true,
            name: true,
            year: true,
            isCurrent: true,
          },
        },
      },
      orderBy: { number: 'asc' },
    });

    const getPositionWeight = (pos: string): number => {
      const p = (pos || '').toUpperCase();
      if (p === 'GK' || p === 'GOALKEEPER') return 1;
      if (p === 'DF' || p === 'DEFENDER' || p.includes('CB') || p.includes('LB') || p.includes('RB')) return 2;
      if (p === 'MF' || p === 'MIDFIELDER' || p.includes('CM') || p.includes('CAM') || p.includes('CDM')) return 3;
      if (p === 'FW' || p === 'FORWARD' || p.includes('ST') || p.includes('LW') || p.includes('RW')) return 4;
      return 5;
    };

    const mappedPlayers = (season || seasonId)
      ? players.map((p) => resolvePlayerForSeason(p, season || seasonId))
      : players;

    mappedPlayers.sort((a, b) => {
      const wA = getPositionWeight(a.position);
      const wB = getPositionWeight(b.position);
      if (wA !== wB) return wA - wB;
      return a.number - b.number;
    });

    const isUnknown = (p: any) =>
      p.id === 'unknown-player' ||
      p.slug === 'tidak-diketahui' ||
      (p.name && p.name.trim().toLowerCase() === 'tidak diketahui');

    const cleanPlayers = mappedPlayers.filter((p) => !isUnknown(p));

    return NextResponse.json(cleanPlayers);
  } catch (error) {
    return NextResponse.json({ error: 'Gagal mengambil data pemain' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Sesi berakhir. Silakan login ulang di portal admin.' }, { status: 401 });
    }

    const data = await req.json();
    const requestedNumber = parseInt(data.number);
    let finalNumber = requestedNumber;

    let baseSlug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    let slug = baseSlug;
    if (data.isGuest) {
      slug = `${baseSlug}-guest-${Date.now()}`;
    } else {
      const existingSlug = await prisma.player.findUnique({ where: { slug } });
      if (existingSlug) {
        slug = `${baseSlug}-${requestedNumber || Date.now().toString().slice(-4)}`;
      }
      const existingSlug2 = await prisma.player.findUnique({ where: { slug } });
      if (existingSlug2) {
        slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
      }
    }

    // Resolve target season for number separation (only for regular squad players)
    const targetSeasonId = data.seasonId;
    const targetSeasonName = data.seasonName;
    let targetSeason = null;
    if (!data.isGuest) {
      if (targetSeasonId) {
        targetSeason = await prisma.season.findUnique({ where: { id: targetSeasonId } });
      } else if (targetSeasonName) {
        targetSeason = await prisma.season.findUnique({ where: { name: targetSeasonName } });
      } else {
        targetSeason = await prisma.season.findFirst({ where: { isCurrent: true } })
          || await prisma.season.findFirst({ orderBy: { year: 'desc' } });
      }
    }

    if (data.isGuest) {
      const existingInGuest = await prisma.player.findFirst({
        where: { number: requestedNumber, isGuest: true, guestMatchId: data.guestMatchId || null },
      });
      if (existingInGuest) {
        const maxPlayer = await prisma.player.findFirst({ orderBy: { number: 'desc' } });
        finalNumber = (maxPlayer?.number || 99) + 1;
      }
    } else {
      // Validate number conflict strictly within target season
      if (targetSeason) {
        const existingInSeason = await prisma.player.findFirst({
          where: {
            number: requestedNumber,
            isGuest: false,
            seasons: {
              some: { id: targetSeason.id },
            },
          },
        });
        if (existingInSeason) {
          return NextResponse.json(
            { error: `Nomor punggung ${requestedNumber} sudah digunakan oleh ${existingInSeason.name} di musim ${targetSeason.name}.` },
            { status: 400 }
          );
        }
      } else {
        // Fallback if no seasons configured
        const existingPlayer = await prisma.player.findFirst({
          where: { number: requestedNumber, isGuest: false },
        });
        if (existingPlayer) {
          return NextResponse.json(
            { error: `Nomor punggung ${requestedNumber} sudah digunakan oleh ${existingPlayer.name}.` },
            { status: 400 }
          );
        }
      }
    }

    // Check for duplicate photo file (ignore default placeholders / template photos)
    const rawPhotoUrl = (data.photoUrl || '').trim();
    const systemSetting = await (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null);
    const clubDefaultTemplate = (systemSetting?.playerDefaultPhoto || '').trim();

    const isDefaultTemplate =
      !rawPhotoUrl ||
      rawPhotoUrl === '/playertemplate.webp' ||
      rawPhotoUrl === clubDefaultTemplate ||
      rawPhotoUrl.includes('playertemplate') ||
      rawPhotoUrl.includes('unsplash.com');

    if (!isDefaultTemplate) {
      const existingPhotoPlayer = await prisma.player.findFirst({
        where: { photoUrl: rawPhotoUrl },
      });
      if (existingPhotoPlayer) {
        return NextResponse.json(
          { error: `Foto ini sudah digunakan oleh pemain lain (${existingPhotoPlayer.name}). Silakan gunakan file foto lain.` },
          { status: 400 }
        );
      }
    }

    const finalPhotoUrl = isDefaultTemplate ? '/playertemplate.webp' : rawPhotoUrl;

    const player = await prisma.player.create({
      data: {
        name: data.name,
        slug,
        number: finalNumber,
        position: (() => {
          const p = (data.position || '').trim().toUpperCase();
          if (p === 'GK' || p === 'GOALKEEPER') return 'GOALKEEPER';
          if (p === 'DF' || p === 'DEFENDER' || p.includes('CB') || p.includes('LB') || p.includes('RB')) return 'DEFENDER';
          if (p === 'MF' || p === 'MIDFIELDER' || p.includes('CM') || p.includes('CAM') || p.includes('CDM')) return 'MIDFIELDER';
          return 'FORWARD';
        })(),
        nationality: typeof data.nationality === 'string' ? data.nationality.trim() : '',
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        joinDate: data.joinDate ? new Date(data.joinDate) : null,
        heightCm: data.heightCm ? parseInt(data.heightCm) : null,
        weightKg: data.weightKg ? parseInt(data.weightKg) : null,
        photoUrl: finalPhotoUrl,
        bio: data.bio || '',
        isCaptain: Boolean(data.isCaptain),
        isFeatured: Boolean(data.isFeatured),
        status: data.status || 'Active',
        phone: data.phone ? String(data.phone).trim() : null,
        isGuest: Boolean(data.isGuest),
        guestMatchId: data.guestMatchId || null,
        goals: parseInt(data.goals || 0),
        assists: parseInt(data.assists || 0),
        appearances: parseInt(data.appearances || 0),
        yellowCards: parseInt(data.yellowCards || 0),
        redCards: parseInt(data.redCards || 0),
        seasonData: (() => {
          const initialStatusLower = String(data.status || 'Active').trim().toLowerCase();
          const nowIso = new Date().toISOString();
          const statusSinceIso = data.joinDate ? new Date(data.joinDate).toISOString() : nowIso;
          const sd: Record<string, any> = {};
          if (targetSeason) {
            sd[targetSeason.name] = {
              photoUrl: finalPhotoUrl,
              number: finalNumber,
              ...(!data.joinDate && !data.isGuest ? { enrolledAt: nowIso } : {}),
            };
          }
          if (!data.isGuest && initialStatusLower === 'inactive') {
            sd._meta = { inactiveSince: statusSinceIso };
          } else if (!data.isGuest && (initialStatusLower === 'injured' || initialStatusLower === 'cedera')) {
            sd._meta = { injuredSince: statusSinceIso };
          }
          return JSON.stringify(sd);
        })(),
      },
    });

    // Auto-connect to resolved target season (only for non-loan squad players)
    if (targetSeason && !data.isGuest) {
      try {
        await prisma.season.update({
          where: { id: targetSeason.id },
          data: { players: { connect: { id: player.id } } },
        });
      } catch (seasonErr) {
        console.error('Failed to link player to season:', seasonErr);
      }
    }

    // Auto-add guest player to match attendance if this match has attendance active
    if (data.isGuest && data.guestMatchId) {
      try {
        const attCount = await prisma.matchAttendance.count({
          where: { matchId: data.guestMatchId },
        });
        if (attCount > 0) {
          const hasAtt = await prisma.matchAttendance.findFirst({
            where: { matchId: data.guestMatchId, playerId: player.id },
          });
          if (!hasAtt) {
            await prisma.matchAttendance.create({
              data: {
                matchId: data.guestMatchId,
                playerId: player.id,
                playerType: 'GUEST',
                playerName: player.name,
                status: 'CONFIRMED',
              },
            });
          }
        }
      } catch (attErr) {
        console.warn('Failed to auto-create matchAttendance for new guest player:', attErr);
      }
    }

    await cleanupUnusedUploads();

    revalidatePath('/');
    revalidatePath('/players');
    revalidatePath('/stats');

    return NextResponse.json(player);
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: error?.message || 'Gagal menambah pemain' }, { status: 500 });
  }
}
