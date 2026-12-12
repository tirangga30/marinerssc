import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  getClientIp,
  safeStringEqual,
  checkProgressiveLockout,
  recordProgressiveFailure,
  clearProgressiveLockout,
} from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: matchId } = await params;
    const body = await req.json().catch(() => null);
    const pin = body?.pin !== undefined && body?.pin !== null ? String(body.pin).trim() : '';

    if (!pin) {
      return NextResponse.json({ error: 'PIN wajib diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const lockKey = `lineup-pin:${ip}`;
    const lock = await checkProgressiveLockout(lockKey);
    if (lock.blocked) {
      return NextResponse.json(
        {
          error: lock.message,
          retryAfterSeconds: lock.retryAfterSeconds,
          failCount: lock.failCount,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(lock.retryAfterSeconds) },
        }
      );
    }

    // Check match kickoff status
    const match = await prisma.footballMatch.findUnique({
      where: { id: matchId },
      select: { matchDate: true, status: true },
    });

    if (!match) {
      return NextResponse.json({ error: 'Pertandingan tidak ditemukan' }, { status: 404 });
    }

    if (match.status === 'live' || match.status === 'finished') {
      return NextResponse.json({ error: 'Pengaturan formasi ditutup karena laga sudah dimulai atau selesai' }, { status: 403 });
    }

    if (match.matchDate && new Date() >= new Date(match.matchDate)) {
      return NextResponse.json({ error: 'Waktu kickoff pertandingan telah lewat' }, { status: 403 });
    }

    // Fetch system security PIN (configured in Team Management)
    let expectedPin = '1234';
    try {
      const setting = await (prisma as any).systemSetting?.findUnique({
        where: { id: 'default' },
      });
      if (setting?.securityPin) {
        expectedPin = String(setting.securityPin).trim();
      }
    } catch (dbErr) {
      console.warn('DB error reading securityPin:', dbErr);
    }

    if (!safeStringEqual(pin, expectedPin)) {
      const fail = await recordProgressiveFailure(lockKey);
      if (fail.lockedSeconds > 0) {
        return NextResponse.json(
          {
            error: `PIN keamanan salah. ${fail.warningMessage}`,
            retryAfterSeconds: fail.lockedSeconds,
            failCount: fail.failCount,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(fail.lockedSeconds) },
          }
        );
      }
      return NextResponse.json({ error: 'PIN keamanan salah' }, { status: 403 });
    }

    await clearProgressiveLockout(lockKey);
    return NextResponse.json({ success: true, message: 'PIN berhasil diverifikasi' });
  } catch (err: any) {
    console.error('Error verifying lineup PIN:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
