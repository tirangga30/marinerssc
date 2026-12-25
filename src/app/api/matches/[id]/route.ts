import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { recalculateAllPlayerStats } from '@/lib/stats';
import { parseWibDate } from '@/lib/date';
import { cleanupUnusedUploads } from '@/lib/cleanup';
import { renameMatchLogoFile } from '@/lib/fileNaming';
import { revalidateMatchAndStatsCaches } from '@/lib/articleCache';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { parseValidatedExternalUrl } from '@/lib/url';
import { getMatchWeatherConfig, saveMatchWeatherConfig } from '@/lib/bmkgWeather';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await ensureDbColumns().catch(() => {});
    const match = await prisma.footballMatch.findUnique({
      where: { id },
      include: {
        lineups: { include: { player: true } },
        events: {
          include: { player: true, assistPlayer: true },
          orderBy: { minute: 'asc' },
        },
        attendances: true,
        competitionRef: true,
        season: true,
      },
    });

    if (!match) {
      return NextResponse.json({ error: 'Pertandingan tidak ditemukan' }, { status: 404 });
    }

    const weatherCfg = await getMatchWeatherConfig(id).catch(() => null);

    return NextResponse.json({
      ...match,
      weatherAdm4: weatherCfg?.adm4 || '',
      weatherRegionName: weatherCfg?.regionName || '',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Gagal mengambil data laga' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Sesi berakhir. Silakan login ulang.' }, { status: 401 });
    }

    const { id } = await params;
    await ensureDbColumns().catch(() => {});
    const data = await req.json();

    const hasOpponentUrlField = data.opponentUrl !== undefined;
    const parsedOpponentUrl = parseValidatedExternalUrl(data.opponentUrl);
    if (hasOpponentUrlField && !parsedOpponentUrl.isValid) {
      return NextResponse.json(
        { error: 'URL Web Tim Lawan tidak valid. Gunakan format seperti https://contoh-tim.com' },
        { status: 400 }
      );
    }

    const existingMatch = await prisma.footballMatch.findUnique({ where: { id } });
    if (!existingMatch) {
      return NextResponse.json({ error: 'Laga tidak ditemukan' }, { status: 404 });
    }

    const finalOpponentName = data.opponentName || existingMatch.opponentName;
    let finalLogo = data.opponentLogo !== undefined ? data.opponentLogo : existingMatch.opponentLogo;

    // Auto-rename logo file on disk if opponent name changed and logo exists
    if (finalLogo && finalLogo.startsWith('/uploads/matches/')) {
      const renamedUrl = renameMatchLogoFile(finalLogo, finalOpponentName);
      if (renamedUrl) {
        finalLogo = renamedUrl;
      }
    }

    let seasonId = data.seasonId !== undefined ? data.seasonId : existingMatch.seasonId;
    let seasonName = data.seasonName !== undefined ? data.seasonName : existingMatch.seasonName;
    if (data.seasonId && !data.seasonName) {
      const s = await prisma.season.findUnique({ where: { id: data.seasonId } });
      if (s) seasonName = s.name;
    }

    let competitionId = data.competitionId !== undefined ? data.competitionId : existingMatch.competitionId;
    let competitionName = data.competition !== undefined ? data.competition : existingMatch.competition;
    if (data.competitionId && !data.competition) {
      const c = await prisma.competition.findUnique({ where: { id: data.competitionId } });
      if (c) competitionName = c.name;
    }

    const newIsHome = data.isHome !== undefined ? Boolean(data.isHome) : existingMatch.isHome;
    let finalHomeScore = data.homeScore !== undefined && data.homeScore !== null && data.homeScore !== '' ? parseInt(data.homeScore) : existingMatch.homeScore;
    let finalAwayScore = data.awayScore !== undefined && data.awayScore !== null && data.awayScore !== '' ? parseInt(data.awayScore) : existingMatch.awayScore;

    // Safety fallback: jika isHome berubah dan pemanggil mengirim skor yang belum ditukar, tukar posisi skor otomatis
    if (data.isHome !== undefined && Boolean(data.isHome) !== existingMatch.isHome) {
      if (
        data.homeScore === existingMatch.homeScore &&
        data.awayScore === existingMatch.awayScore &&
        existingMatch.homeScore !== null &&
        existingMatch.awayScore !== null
      ) {
        const temp = finalHomeScore;
        finalHomeScore = finalAwayScore;
        finalAwayScore = temp;
      }
    }

    const match = await prisma.footballMatch.update({
      where: { id },
      data: {
        opponentName: finalOpponentName,
        opponentLogo: finalLogo,
        ...(hasOpponentUrlField ? { opponentUrl: parsedOpponentUrl.url } : {}),
        matchDate: parseWibDate(data.matchDate),
        competition: competitionName,
        competitionId: competitionId,
        stage: data.stage !== undefined ? data.stage : existingMatch.stage,
        seasonName: seasonName,
        seasonId: seasonId,
        venue: data.venue,
        isHome: newIsHome,
        status: data.status,
        homeScore: finalHomeScore,
        awayScore: finalAwayScore,
        formation: data.formation || 'Belum Tersedia',
        duration: data.duration !== undefined ? parseInt(data.duration) : 60,
        extraTime: data.extraTime !== undefined ? parseInt(data.extraTime) : 0,
        isLiveEnabled: data.isLiveEnabled !== undefined ? Boolean(data.isLiveEnabled) : undefined,
        sendWhatsAppInvite: data.sendWhatsAppInvite !== undefined ? Boolean(data.sendWhatsAppInvite) : undefined,
        inviteNotes: data.inviteNotes !== undefined ? (data.inviteNotes ? String(data.inviteNotes).trim() : null) : undefined,
        statusJourney: data.statusJourney !== undefined ? (typeof data.statusJourney === 'string' ? data.statusJourney : JSON.stringify(data.statusJourney)) : undefined,
        summary: data.summary,
      },
    });

    if (data.weatherAdm4 !== undefined) {
      await saveMatchWeatherConfig(id, data.weatherAdm4, data.weatherRegionName);
    }

    await recalculateAllPlayerStats();

    // Automatically remove replaced unreferenced files from disk
    await cleanupUnusedUploads();

    revalidateMatchAndStatsCaches(id);

    return NextResponse.json({
      ...match,
      weatherAdm4: data.weatherAdm4 !== undefined ? String(data.weatherAdm4 || '').trim() : undefined,
      weatherRegionName: data.weatherRegionName !== undefined ? String(data.weatherRegionName || '').trim() : undefined,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Gagal memperbarui laga' }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { id } = await params;
    await ensureDbColumns().catch(() => {});

    await saveMatchWeatherConfig(id, null, null).catch(() => {});
    await prisma.matchLineup.deleteMany({ where: { matchId: id } });
    await prisma.matchEvent.deleteMany({ where: { matchId: id } });
    await prisma.footballMatch.delete({ where: { id } });

    await recalculateAllPlayerStats();

    // Automatically remove deleted match's files from disk
    await cleanupUnusedUploads();

    revalidateMatchAndStatsCaches(id);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Gagal menghapus laga' }, { status: 500 });
  }
}
