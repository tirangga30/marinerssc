import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import {
  getCompetitionHubData,
  saveCompetitionHubData,
  slugifyCompetitionName,
} from '@/lib/competitionHub';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const competition = await prisma.competition.findUnique({
      where: { id },
      include: {
        seasonRef: true,
      },
    });

    if (!competition) {
      return NextResponse.json({ error: 'Kompetisi tidak ditemukan' }, { status: 404 });
    }

    const [hubData, systemSetting, ourMatchesRaw] = await Promise.all([
      getCompetitionHubData(competition.id),
      (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.footballMatch.findMany({
        where: {
          OR: [
            { competitionId: competition.id },
            {
              competition: { equals: competition.name },
              seasonName: competition.season,
            },
          ],
        },
        orderBy: { matchDate: 'asc' },
        select: {
          id: true,
          opponentName: true,
          opponentLogo: true,
          matchDate: true,
          competition: true,
          stage: true,
          seasonName: true,
          venue: true,
          isHome: true,
          status: true,
          homeScore: true,
          awayScore: true,
          duration: true,
          isLiveEnabled: true,
        },
      }),
    ]);

    // Case-insensitive safety fallback for our matches in the same season/name
    let ourMatches = ourMatchesRaw;
    if (ourMatches.length === 0) {
      const seasonMatches = await prisma.footballMatch.findMany({
        where: competition.season ? { seasonName: competition.season } : {},
        orderBy: { matchDate: 'asc' },
        select: {
          id: true,
          opponentName: true,
          opponentLogo: true,
          matchDate: true,
          competition: true,
          stage: true,
          seasonName: true,
          venue: true,
          isHome: true,
          status: true,
          homeScore: true,
          awayScore: true,
          duration: true,
          isLiveEnabled: true,
        },
      });
      const targetName = competition.name.trim().toLowerCase();
      ourMatches = seasonMatches.filter(
        (m) => (m.competition || '').trim().toLowerCase() === targetName
      );
    }

    return NextResponse.json({
      competition,
      hubData,
      ourMatches,
      teamInfo: {
        teamName: systemSetting?.teamName || 'TEAM',
        teamLogo: systemSetting?.teamLogo || '/defaultteam.webp',
      },
    });
  } catch (error: any) {
    console.error('GET /api/admin/competitions/[id]/hub error:', error);
    return NextResponse.json({ error: error.message || 'Gagal memuat detail kompetisi' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const competition = await prisma.competition.findUnique({ where: { id } });
    if (!competition) {
      return NextResponse.json({ error: 'Kompetisi tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();

    // Allow optional competition type update from hub page as well
    if (typeof body.type === 'string' && body.type.trim()) {
      await prisma.competition.update({
        where: { id },
        data: { type: body.type.trim() },
      });
    }

    const saved = await saveCompetitionHubData(id, {
      logoUrl: body.logoUrl !== undefined ? body.logoUrl : undefined,
      teams: Array.isArray(body.teams) ? body.teams : undefined,
      externalMatches: Array.isArray(body.externalMatches) ? body.externalMatches : undefined,
    });

    const nameSlug = slugifyCompetitionName(competition.name);
    revalidatePath('/');
    revalidatePath(`/competitions/${competition.slug}`);
    revalidatePath(`/competitions/${nameSlug}`);
    revalidatePath('/admin/competitions');
    revalidatePath('/matches');
    try { revalidateTag('matches', 'max'); } catch {}

    return NextResponse.json({
      success: true,
      hubData: saved,
    });
  } catch (error: any) {
    console.error('PUT /api/admin/competitions/[id]/hub error:', error);
    return NextResponse.json({ error: error.message || 'Gagal menyimpan data kompetisi' }, { status: 500 });
  }
}
