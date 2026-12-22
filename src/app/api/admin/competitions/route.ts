import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath, revalidateTag } from 'next/cache';
import { getAllCompetitionHubLogos, saveCompetitionHubData, slugifyCompetitionName } from '@/lib/competitionHub';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const seasonId = searchParams.get('seasonId');
    const seasonName = searchParams.get('season');

    const where: any = {};
    if (seasonId) {
      where.seasonId = seasonId;
    } else if (seasonName) {
      where.season = seasonName;
    }

    const [competitions, hubMeta] = await Promise.all([
      prisma.competition.findMany({
        where,
        include: {
          seasonRef: {
            select: { id: true, name: true, year: true, isCurrent: true },
          },
          _count: {
            select: { matches: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }],
      }),
      getAllCompetitionHubLogos().catch(() => ({} as Record<string, { logoUrl: string | null; externalMatchCount: number; teamCount: number }>)),
    ]);

    const enriched = competitions.map((c) => ({
      ...c,
      hubLogoUrl: hubMeta[c.id]?.logoUrl || null,
      externalMatchCount: hubMeta[c.id]?.externalMatchCount || 0,
      teamCount: hubMeta[c.id]?.teamCount || 0,
    }));

    return NextResponse.json(enriched);
  } catch (error: any) {
    console.error('Failed to fetch competitions:', error);
    return NextResponse.json({ error: 'Gagal mengambil kompetisi' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const body = await req.json();
    const { name, seasonId, seasonName, type, isPrimary, logoUrl } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Nama kompetisi harus diisi' }, { status: 400 });
    }

    const cleanName = name.trim().toUpperCase();
    let targetSeasonId = seasonId;
    let targetSeasonName = seasonName;

    if (targetSeasonId && !targetSeasonName) {
      const s = await prisma.season.findUnique({ where: { id: targetSeasonId } });
      if (s) targetSeasonName = s.name;
    } else if (!targetSeasonId && targetSeasonName) {
      const s = await prisma.season.findUnique({ where: { name: targetSeasonName } });
      if (s) targetSeasonId = s.id;
    } else if (!targetSeasonId && !targetSeasonName) {
      const curr = await prisma.season.findFirst({ where: { isCurrent: true } }) || await prisma.season.findFirst();
      if (curr) {
        targetSeasonId = curr.id;
        targetSeasonName = curr.name;
      } else {
        targetSeasonName = '2026';
      }
    }

    // Slug generator
    const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const seasonSuffix = targetSeasonName ? `-${targetSeasonName}` : '';
    let slug = `${baseSlug}${seasonSuffix}`;
    let count = 1;
    while (await prisma.competition.findUnique({ where: { slug } })) {
      count++;
      slug = `${baseSlug}${seasonSuffix}-${count}`;
    }

    const competition = await prisma.competition.create({
      data: {
        name: cleanName,
        slug,
        season: targetSeasonName || '2026',
        seasonId: targetSeasonId || null,
        type: type || 'Turnamen',
        isPrimary: Boolean(isPrimary),
      },
    });

    if (logoUrl) {
      await saveCompetitionHubData(competition.id, { logoUrl: String(logoUrl).trim() }).catch(() => {});
    }

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath(`/competitions/${slug}`);
    revalidatePath(`/competitions/${slugifyCompetitionName(cleanName)}`);
    try { revalidateTag('matches', 'max'); } catch {}

    return NextResponse.json(competition);
  } catch (error: any) {
    console.error('Failed to create competition:', error);
    return NextResponse.json({ error: error.message || 'Gagal membuat kompetisi' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const queryId = searchParams.get('id');
    const body = await req.json();
    const id = body.id || queryId;
    const { name, seasonId, seasonName, type, isPrimary, logoUrl } = body;

    if (!id) {
      return NextResponse.json({ error: 'ID kompetisi wajib diisi' }, { status: 400 });
    }

    const existing = await prisma.competition.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Kompetisi tidak ditemukan' }, { status: 404 });
    }

    let targetSeasonId = seasonId !== undefined ? seasonId : existing.seasonId;
    let targetSeasonName = seasonName !== undefined ? seasonName : existing.season;

    if (seasonId && !seasonName) {
      const s = await prisma.season.findUnique({ where: { id: seasonId } });
      if (s) targetSeasonName = s.name;
    }

    const cleanName = name ? name.trim().toUpperCase() : existing.name;

    // Regenerate slug if name or season changed
    let newSlug = existing.slug;
    if (cleanName !== existing.name || targetSeasonName !== existing.season) {
      const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const seasonSuffix = targetSeasonName ? `-${targetSeasonName}` : '';
      newSlug = `${baseSlug}${seasonSuffix}`;
      let count = 1;
      while (await prisma.competition.findFirst({ where: { slug: newSlug, NOT: { id } } })) {
        count++;
        newSlug = `${baseSlug}${seasonSuffix}-${count}`;
      }
    }

    const updated = await prisma.competition.update({
      where: { id },
      data: {
        name: cleanName,
        slug: newSlug,
        season: targetSeasonName,
        seasonId: targetSeasonId,
        type: type !== undefined ? type : existing.type,
        isPrimary: isPrimary !== undefined ? Boolean(isPrimary) : existing.isPrimary,
      },
    });

    // If name changed, update corresponding matches' competition string
    if (name && cleanName !== existing.name) {
      await prisma.footballMatch.updateMany({
        where: {
          OR: [
            { competitionId: id },
            { competition: existing.name },
          ],
        },
        data: { competition: cleanName },
      });
    }

    if (logoUrl !== undefined) {
      await saveCompetitionHubData(id, { logoUrl: logoUrl ? String(logoUrl).trim() : null }).catch(() => {});
    }

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath(`/competitions/${newSlug}`);
    revalidatePath(`/competitions/${slugifyCompetitionName(cleanName)}`);
    try { revalidateTag('matches', 'max'); } catch {}

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Failed to update competition:', error);
    return NextResponse.json({ error: error.message || 'Gagal memperbarui kompetisi' }, { status: 500 });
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
      return NextResponse.json({ error: 'ID kompetisi wajib' }, { status: 400 });
    }

    const comp = await prisma.competition.findUnique({
      where: { id },
      include: {
        _count: { select: { matches: true } },
      },
    });

    if (!comp) {
      return NextResponse.json({ error: 'Kompetisi tidak ditemukan' }, { status: 404 });
    }

    if (comp._count.matches > 0) {
      return NextResponse.json(
        { error: `Kompetisi ini digunakan oleh ${comp._count.matches} pertandingan. Pindahkan atau hapus pertandingan terlebih dahulu.` },
        { status: 400 }
      );
    }

    await prisma.competition.delete({ where: { id } });

    revalidatePath('/matches');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Failed to delete competition:', error);
    return NextResponse.json({ error: error.message || 'Gagal menghapus kompetisi' }, { status: 500 });
  }
}
