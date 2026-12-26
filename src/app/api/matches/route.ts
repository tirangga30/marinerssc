import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { parseWibDate } from '@/lib/date';
import { cleanupUnusedUploads } from '@/lib/cleanup';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { parseValidatedExternalUrl } from '@/lib/url';
import { revalidateMatchAndStatsCaches } from '@/lib/articleCache';
import { getAllMatchWeatherConfigsMap, saveMatchWeatherConfig } from '@/lib/bmkgWeather';

export async function GET(req: Request) {
  try {
    await ensureDbColumns().catch(() => {});
    const { searchParams } = new URL(req.url);
    const season = searchParams.get('season');
    const seasonId = searchParams.get('seasonId');

    const where: any = {};
    if (seasonId) {
      where.seasonId = seasonId;
    } else if (season) {
      where.seasonName = season;
    }

    const [matches, weatherMap] = await Promise.all([
      prisma.footballMatch.findMany({
        where,
        include: {
          lineups: { include: { player: true } },
          events: { include: { player: true, assistPlayer: true } },
          competitionRef: true,
          season: true,
          attendances: { select: { id: true, playerId: true, status: true, declineReason: true, invitedAt: true, isLateDecline: true, isManualConfirm: true } },
        },
        orderBy: { matchDate: 'desc' },
      }),
      getAllMatchWeatherConfigsMap().catch(() => ({} as Record<string, { adm4: string; regionName: string }>)),
    ]);

    const enriched = matches.map((m) => ({
      ...m,
      weatherAdm4: weatherMap[m.id]?.adm4 || '',
      weatherRegionName: weatherMap[m.id]?.regionName || '',
    }));

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: 'Gagal mengambil data pertandingan' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const data = await req.json();

    let seasonId = data.seasonId || null;
    let seasonName = data.seasonName || '2026';
    if (!seasonId && seasonName) {
      const s = await prisma.season.findUnique({ where: { name: seasonName } });
      if (s) {
        seasonId = s.id;
        seasonName = s.name;
      }
    }

    let competitionId = data.competitionId || null;
    let competitionName = data.competition || 'FRIENDLY';
    if (competitionId && !data.competition) {
      const c = await prisma.competition.findUnique({ where: { id: competitionId } });
      if (c) competitionName = c.name;
    }

    await ensureDbColumns().catch(() => {});

    const parsedOpponentUrl = parseValidatedExternalUrl(data.opponentUrl);
    if (!parsedOpponentUrl.isValid) {
      return NextResponse.json(
        { error: 'URL Web Tim Lawan tidak valid. Gunakan format seperti https://contoh-tim.com' },
        { status: 400 }
      );
    }

    const match = await prisma.footballMatch.create({
      data: {
        opponentName: data.opponentName,
        opponentLogo: data.opponentLogo || '/defaultteam.webp',
        opponentUrl: parsedOpponentUrl.url,
        matchDate: parseWibDate(data.matchDate),
        competition: competitionName,
        competitionId: competitionId,
        stage: data.stage || 'Matchday 1',
        seasonName: seasonName,
        seasonId: seasonId,
        venue: data.venue || '',
        isHome: Boolean(data.isHome),
        isLiveEnabled: Boolean(data.isLiveEnabled),
        status: data.status || 'scheduled',
        homeScore: data.homeScore !== undefined && data.homeScore !== null && data.homeScore !== '' ? parseInt(data.homeScore) : null,
        awayScore: data.awayScore !== undefined && data.awayScore !== null && data.awayScore !== '' ? parseInt(data.awayScore) : null,
        formation: data.formation || 'Belum Tersedia',
        summary: data.summary || '',
        sendWhatsAppInvite: data.sendWhatsAppInvite !== undefined ? Boolean(data.sendWhatsAppInvite) : true,
        inviteNotes: data.inviteNotes ? String(data.inviteNotes).trim() : null,
        statusJourney: data.statusJourney !== undefined ? (typeof data.statusJourney === 'string' ? data.statusJourney : JSON.stringify(data.statusJourney)) : null,
      },
    });

    if (data.weatherAdm4 !== undefined) {
      await saveMatchWeatherConfig(match.id, data.weatherAdm4, data.weatherRegionName);
    }

    await cleanupUnusedUploads();

    revalidateMatchAndStatsCaches(match.id);

    return NextResponse.json({
      ...match,
      weatherAdm4: (data.weatherAdm4 || '').trim(),
      weatherRegionName: (data.weatherRegionName || '').trim(),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Gagal membuat pertandingan' }, { status: 500 });
  }
}
