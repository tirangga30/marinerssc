import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { parsePlayerSeasonData } from '@/lib/seasonPlayer';
import { getAllKnownTemplateUrls, getSeasonTemplateMap } from '@/lib/seasonTemplates';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const season = await prisma.season.findUnique({
      where: { id },
      include: {
        players: {
          select: {
            id: true,
            name: true,
            number: true,
            position: true,
            photoUrl: true,
          },
        },
      },
    });

    if (!season) {
      return NextResponse.json({ error: 'Musim tidak ditemukan' }, { status: 404 });
    }

    const allPlayers = await prisma.player.findMany({
      where: {
        NOT: { id: 'unknown-player' },
        isGuest: false,
      },
      orderBy: [{ number: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        number: true,
        position: true,
        photoUrl: true,
      },
    });

    const enrolledPlayerIds = season.players.map((p) => p.id);

    return NextResponse.json({
      season,
      enrolledPlayerIds,
      allPlayers,
    });
  } catch (error: any) {
    console.error('Failed to get season players:', error);
    return NextResponse.json({ error: 'Gagal mengambil skuad musim' }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { id } = await params;
    const { playerIds } = await req.json();

    if (!Array.isArray(playerIds)) {
      return NextResponse.json({ error: 'Data playerIds tidak valid' }, { status: 400 });
    }

    const existingSeason = await prisma.season.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        players: { select: { id: true } },
      },
    });

    if (!existingSeason) {
      return NextResponse.json({ error: 'Musim tidak ditemukan' }, { status: 404 });
    }

    const existingPlayerIds = new Set(existingSeason.players.map((p) => p.id));
    const newlyAddedIds = new Set(playerIds.filter((pid: string) => !existingPlayerIds.has(pid)));

    // If any loan/guest players are enrolled into the official season squad, promote them (isGuest: false)
    if (playerIds.length > 0) {
      await prisma.player.updateMany({
        where: { id: { in: playerIds }, isGuest: true },
        data: { isGuest: false, guestMatchId: null },
      });
    }

    // Validate that no two enrolled players share the same jersey number in this season
    const playersToEnroll = await prisma.player.findMany({
      where: { id: { in: playerIds } },
      select: {
        id: true,
        name: true,
        number: true,
        slug: true,
        photoUrl: true,
        seasonData: true,
        seasons: { select: { name: true } },
      },
    });

    const seenNumbers = new Map<number, string>();
    for (const p of playersToEnroll) {
      if (seenNumbers.has(p.number)) {
        return NextResponse.json(
          {
            error: `Konflik nomor punggung di musim ini: Nomor #${p.number} digunakan oleh lebih dari 1 pemain (${seenNumbers.get(p.number)} & ${p.name}). Sesuaikan nomor punggung salah satu pemain terlebih dahulu.`,
          },
          { status: 400 }
        );
      }
      seenNumbers.set(p.number, p.name);
    }

    const updated = await prisma.season.update({
      where: { id },
      data: {
        players: {
          set: playerIds.map((pid: string) => ({ id: pid })),
        },
      },
      include: {
        _count: { select: { players: true } },
      },
    });

    // Record per-season enrollment timestamp for players newly pulled into this season
    // so earlier matches in this season (before they were pulled) are excluded while
    // preserving their previous seasons' match history intact.
    if (newlyAddedIds.size > 0) {
      const enrolledAtIso = new Date().toISOString();
      const [knownTemplates, seasonTemplateMap] = await Promise.all([
        getAllKnownTemplateUrls(),
        getSeasonTemplateMap(),
      ]);
      const newlyAddedPlayers = playersToEnroll.filter((p) => newlyAddedIds.has(p.id));
      await Promise.all(
        newlyAddedPlayers.map(async (p) => {
          const seasonMap = parsePlayerSeasonData(p.seasonData);
          const globalPhoto = (p.photoUrl || '').trim();
          const wasUsingTemplate = !globalPhoto || knownTemplates.has(globalPhoto);

          // Snapshot EVERY previous season's photoUrl & number before pulling into the new season
          // so editing the player in the new season can NEVER affect older seasons!
          for (const prevS of p.seasons || []) {
            const prevName = prevS.name;
            if (prevName === existingSeason.name) continue;
            const prevEntry = seasonMap[prevName] || {};
            const nextPrev: any = { ...prevEntry };
            let prevModified = false;

            if (wasUsingTemplate) {
              if (!nextPrev.photoUrl || nextPrev.photoUrl === '/playertemplate.webp') {
                const lockedTemplate =
                  seasonTemplateMap[prevName] ||
                  (globalPhoto && globalPhoto !== '/playertemplate.webp' ? globalPhoto : '');
                if (lockedTemplate) {
                  nextPrev.photoUrl = lockedTemplate;
                  prevModified = true;
                }
              }
            } else if (!nextPrev.photoUrl && globalPhoto) {
              nextPrev.photoUrl = globalPhoto;
              prevModified = true;
            }

            if (typeof nextPrev.number !== 'number' && typeof p.number === 'number') {
              nextPrev.number = p.number;
              prevModified = true;
            }

            if (prevModified) {
              seasonMap[prevName] = nextPrev;
            }
          }

          seasonMap[existingSeason.name] = {
            ...(seasonMap[existingSeason.name] || {}),
            enrolledAt: enrolledAtIso,
            ...(wasUsingTemplate ? { photoUrl: '/playertemplate.webp' } : {}),
          };
          await prisma.player.update({
            where: { id: p.id },
            data: {
              seasonData: JSON.stringify(seasonMap),
              ...(wasUsingTemplate ? { photoUrl: '/playertemplate.webp' } : {}),
            },
          });
          if (p.slug) {
            revalidatePath(`/players/${p.slug}`);
          }
        })
      );
    }

    revalidatePath('/');
    revalidatePath('/players');
    revalidatePath('/stats');

    return NextResponse.json({
      success: true,
      playerCount: updated._count.players,
    });
  } catch (error: any) {
    console.error('Failed to update season squad:', error);
    return NextResponse.json({ error: error.message || 'Gagal menyimpan skuad musim' }, { status: 500 });
  }
}
