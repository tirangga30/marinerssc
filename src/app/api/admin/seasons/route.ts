import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { handleNewSeasonCreated } from '@/lib/seasonTemplates';

export async function GET() {
  try {
    const seasons = await prisma.season.findMany({
      orderBy: [{ year: 'desc' }, { name: 'desc' }],
      include: {
        _count: {
          select: {
            matches: true,
            competitions: true,
            players: true,
          },
        },
      },
    });
    const parsedSeasons = seasons.map((s) => ({
      ...s,
      featuredPlayerIds: typeof s.featuredPlayerIds === 'string'
        ? (() => { try { return JSON.parse(s.featuredPlayerIds); } catch { return []; } })()
        : (Array.isArray(s.featuredPlayerIds) ? s.featuredPlayerIds : []),
    }));
    return NextResponse.json(parsedSeasons);
  } catch (error: any) {
    console.error('Failed to fetch admin seasons:', error);
    return NextResponse.json({ error: 'Gagal mengambil data musim' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const body = await req.json();
    const { name, year, isCurrent, copyFromSeasonId } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Nama musim harus diisi' }, { status: 400 });
    }

    const cleanName = name.trim();
    const cleanYear = parseInt(year) || new Date().getFullYear();

    const existing = await prisma.season.findUnique({
      where: { name: cleanName },
    });
    if (existing) {
      return NextResponse.json({ error: `Musim ${cleanName} sudah terdaftar` }, { status: 400 });
    }

    // If marked current, unset current on other seasons
    if (isCurrent) {
      await prisma.season.updateMany({
        data: { isCurrent: false },
      });
    }

    // Create the season
    const season = await prisma.season.create({
      data: {
        name: cleanName,
        year: cleanYear,
        isCurrent: Boolean(isCurrent),
      },
    });

    // Auto-create default FRIENDLY competition for this season
    const friendlySlug = `friendly-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;
    await prisma.competition.create({
      data: {
        name: 'FRIENDLY',
        slug: friendlySlug,
        season: cleanName,
        seasonId: season.id,
        type: 'Friendly',
        isPrimary: true,
      },
    });

    // If copyFromSeasonId provided, copy squad connections
    let copiedPlayerIds: string[] = [];
    if (copyFromSeasonId) {
      const sourceSeason = await prisma.season.findUnique({
        where: { id: copyFromSeasonId },
        include: { players: { select: { id: true } } },
      });
      if (sourceSeason && sourceSeason.players.length > 0) {
        copiedPlayerIds = sourceSeason.players.map((p) => p.id);
        await prisma.season.update({
          where: { id: season.id },
          data: {
            players: {
              connect: sourceSeason.players.map((p) => ({ id: p.id })),
            },
          },
        });
      }
    }

    // Freeze old seasons' template photos & isolate new season template
    await handleNewSeasonCreated(season.name, copiedPlayerIds);

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath('/players');
    revalidatePath('/stats');

    return NextResponse.json(season);
  } catch (error: any) {
    console.error('Failed to create season:', error);
    return NextResponse.json({ error: error.message || 'Gagal membuat musim' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const body = await req.json();
    const { id, name, year, isCurrent } = body;

    if (!id) {
      return NextResponse.json({ error: 'ID musim wajib diisi' }, { status: 400 });
    }

    const existing = await prisma.season.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Musim tidak ditemukan' }, { status: 404 });
    }

    if (name && name.trim() !== existing.name) {
      const duplicate = await prisma.season.findUnique({
        where: { name: name.trim() },
      });
      if (duplicate && duplicate.id !== id) {
        return NextResponse.json({ error: `Nama musim "${name.trim()}" sudah digunakan` }, { status: 400 });
      }
    }

    if (isCurrent) {
      await prisma.season.updateMany({
        where: { id: { not: id } },
        data: { isCurrent: false },
      });
    }

    const updated = await prisma.season.update({
      where: { id },
      data: {
        ...(name ? { name: name.trim() } : {}),
        ...(year ? { year: parseInt(year) } : {}),
        ...(isCurrent !== undefined ? { isCurrent: Boolean(isCurrent) } : {}),
      },
    });

    // If name changed, update seasonName in related matches and competitions
    if (name && name.trim() !== existing.name) {
      const oldName = existing.name;
      const newName = name.trim();

      await prisma.footballMatch.updateMany({
        where: { seasonId: id },
        data: { seasonName: newName },
      });
      await prisma.competition.updateMany({
        where: { seasonId: id },
        data: { season: newName },
      });

      // Synchronize player seasonData keys so photos and numbers transfer to the renamed season
      try {
        const playersWithSd = await prisma.player.findMany({
          where: { seasonData: { not: null } },
          select: { id: true, seasonData: true },
        });
        for (const p of playersWithSd) {
          if (!p.seasonData) continue;
          let sd: any = {};
          try {
            sd = typeof p.seasonData === 'string' ? JSON.parse(p.seasonData) : p.seasonData;
          } catch {
            continue;
          }
          if (sd && typeof sd === 'object' && sd[oldName]) {
            sd[newName] = { ...sd[oldName], ...(sd[newName] || {}) };
            await prisma.player.update({
              where: { id: p.id },
              data: { seasonData: JSON.stringify(sd) },
            });
          }
        }
      } catch (errSdSync) {
        console.warn('Failed to sync player seasonData on season rename:', errSdSync);
      }
    }

    revalidatePath('/');
    revalidatePath('/matches');

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Failed to update season:', error);
    return NextResponse.json({ error: error.message || 'Gagal memperbarui musim' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID musim wajib' }, { status: 400 });
    }

    const season = await prisma.season.findUnique({
      where: { id },
      include: {
        _count: { select: { matches: true } },
      },
    });

    if (!season) {
      return NextResponse.json({ error: 'Musim tidak ditemukan' }, { status: 404 });
    }

    if (season._count.matches > 0) {
      return NextResponse.json(
        { error: `Musim ini memiliki ${season._count.matches} pertandingan. Hapus atau pindahkan pertandingan terlebih dahulu.` },
        { status: 400 }
      );
    }

    await prisma.season.delete({ where: { id } });

    revalidatePath('/');
    revalidatePath('/matches');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Failed to delete season:', error);
    return NextResponse.json({ error: error.message || 'Gagal menghapus musim' }, { status: 500 });
  }
}
