import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import {
  getManualMatchClock,
  applyManualClockAction,
  computeManualClockSnapshot,
} from '@/lib/manualMatchClock';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: matchId } = await context.params;
    const clock = await getManualMatchClock(matchId);
    return NextResponse.json(
      { clock },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Gagal memuat waktu laga' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: matchId } = await context.params;
    const body = await req.json();
    const action = String(body.action || '').trim();

    const match = await prisma.footballMatch.findUnique({
      where: { id: matchId },
      select: { id: true, duration: true, status: true, isLiveEnabled: true },
    });
    if (!match) {
      return NextResponse.json({ error: 'Pertandingan tidak ditemukan' }, { status: 404 });
    }

    const saved = await applyManualClockAction(matchId, action, {
      mode: body.mode,
      minutes: body.minutes,
      seconds: body.seconds,
      phase: body.phase,
      duration: body.duration ?? match.duration ?? 60,
    });

    // Keep FootballMatch.status & isLiveEnabled synced cleanly
    const updateMatch: any = {};
    if (action === 'set_mode' && body.mode) {
      updateMatch.isLiveEnabled = body.mode !== 'non_live';
    }
    if (saved.mode === 'manual') {
      const snap = computeManualClockSnapshot(saved);
      updateMatch.status = snap.effectiveStatus;
      updateMatch.isLiveEnabled = true;
    }

    if (Object.keys(updateMatch).length > 0) {
      await prisma.footballMatch.update({
        where: { id: matchId },
        data: updateMatch,
      });
    }

    // In Manual Mode, live clock buttons (Play/Kick Off, Halftime, Babak 2, Full Time, Reset)
    // automatically create/update/clear the real MatchEvent time markers so they appear
    // immediately in Daftar Event & Ringkasan (end user).
    let syncedEvents: any[] | undefined = undefined;
    if (saved.mode === 'manual' && ['play', 'halftime', 'second_half', 'fulltime', 'reset'].includes(action)) {
      const ensureMarkerPlayerId = async (): Promise<string> => {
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
        return 'unknown-player';
      };

      const upsertTimeMarker = async (markerType: string, minuteVal: number, overwriteExisting = true) => {
        const existing = await prisma.matchEvent.findFirst({
          where: { matchId, type: markerType },
        });
        if (existing) {
          if (overwriteExisting) {
            await prisma.matchEvent.update({
              where: { id: existing.id },
              data: { minute: minuteVal },
            });
          }
          return;
        }
        const markerPlayerId = await ensureMarkerPlayerId();
        await prisma.matchEvent.create({
          data: {
            matchId,
            playerId: markerPlayerId,
            type: markerType,
            minute: minuteVal,
            description: '',
          },
        });
      };

      const snap = computeManualClockSnapshot(saved);
      const dur = Number(body.duration ?? match.duration ?? 60) || 60;
      const halfMin = Math.floor(dur / 2);
      const ceilMin = Math.max(1, Math.ceil(snap.totalSeconds / 60));

      if (action === 'play') {
        if (saved.phase === 'first_half') {
          await upsertTimeMarker('kickoff_1', 1, false);
        } else if (saved.phase === 'second_half') {
          await upsertTimeMarker('kickoff_2', Math.max(halfMin + 1, ceilMin), false);
        }
      } else if (action === 'halftime') {
        await upsertTimeMarker('halftime', ceilMin, true);
      } else if (action === 'second_half') {
        await upsertTimeMarker('kickoff_2', Math.max(halfMin + 1, ceilMin), true);
      } else if (action === 'fulltime') {
        await upsertTimeMarker('fulltime', ceilMin, true);
      } else if (action === 'reset') {
        await prisma.matchEvent.deleteMany({
          where: {
            matchId,
            type: { in: ['kickoff_1', 'halftime', 'kickoff_2', 'fulltime'] },
          },
        });
      }

      syncedEvents = await prisma.matchEvent.findMany({
        where: { matchId },
        orderBy: [{ minute: 'asc' }, { createdAt: 'asc' }],
      });
    }

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath(`/matches/${matchId}`);
    try {
      revalidateTag('matches', 'max');
    } catch {}

    return NextResponse.json({
      success: true,
      clock: saved,
      ...(syncedEvents !== undefined ? { events: syncedEvents } : {}),
    });
  } catch (error: any) {
    console.error('POST /api/matches/[id]/clock error:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui waktu manual' },
      { status: 500 }
    );
  }
}
