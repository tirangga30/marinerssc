import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import {
  getClientIp,
  safeStringEqual,
  checkProgressiveLockout,
  recordProgressiveFailure,
  clearProgressiveLockout,
} from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cookieStore = await cookies();
  const unlocked = cookieStore.get('team_mgmt_unlocked')?.value === 'true';

  return NextResponse.json({ unlocked });
}

export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const pin = body?.pin !== undefined && body?.pin !== null ? String(body.pin).trim() : '';
    if (!pin) {
      return NextResponse.json({ error: 'PIN wajib diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const lockKey = `mgmt-pin:${ip}:${session.userId}`;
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

    let expectedPin = '1234';
    try {
      const setting = await (prisma as any).systemSetting?.findUnique({
        where: { id: 'default' },
      });
      if (setting?.securityPin) {
        expectedPin = String(setting.securityPin).trim();
      }
    } catch (dbErr) {
      console.warn('DB error fetching systemSetting in verify-pin:', dbErr);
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

    const cookieStore = await cookies();
    cookieStore.set('team_mgmt_unlocked', 'true', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7200, // 2 hours
      path: '/',
    });

    return NextResponse.json({ success: true, message: 'PIN berhasil diverifikasi' });
  } catch (err: any) {
    console.error('Error verifying PIN:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

export async function DELETE() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cookieStore = await cookies();
  cookieStore.delete('team_mgmt_unlocked');
  return NextResponse.json({ success: true, message: 'Portal berhasil dikunci kembali' });
}
