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

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath(`/matches/${matchId}`);
    try {
      revalidateTag('matches', 'max');
    } catch {}

    return NextResponse.json({ success: true, clock: saved });
  } catch (error: any) {
    console.error('POST /api/matches/[id]/clock error:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui waktu manual' },
      { status: 500 }
    );
  }
}
