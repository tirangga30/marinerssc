import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { signToken } from '@/lib/auth';
import bcrypt from 'bcryptjs';
import {
  getClientIp,
  safeStringEqual,
  checkProgressiveLockout,
  recordProgressiveFailure,
  clearProgressiveLockout,
} from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const BCRYPT_REGEX = /^\$2[aby]\$\d{2}\$/;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email.trim() || !password.trim()) {
      return NextResponse.json({ error: 'Email dan password wajib diisi' }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase().slice(0, 160);
    const cleanPassword = password.trim().slice(0, 200);
    const ip = getClientIp(req);
    const lockKey = `admin-login:${ip}:${cleanEmail}`;
    const ipLockKey = `admin-login-ip:${ip}`;

    // 1. Check progressive lockout (3x=1m, 5x=3m, 7x=30m, 10x=1d) BEFORE querying/verifying password
    const [acctLock, ipLock] = await Promise.all([
      checkProgressiveLockout(lockKey),
      checkProgressiveLockout(ipLockKey),
    ]);

    const activeLock = acctLock.blocked ? acctLock : ipLock.blocked ? ipLock : null;
    if (activeLock) {
      return NextResponse.json(
        {
          error: activeLock.message,
          retryAfterSeconds: activeLock.retryAfterSeconds,
          failCount: activeLock.failCount,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(activeLock.retryAfterSeconds) },
        }
      );
    }

    // 2. Fetch admin user from database
    let user: any = null;
    try {
      user = await prisma.user.findFirst({
        where: { email: cleanEmail },
      });
    } catch (e) {
      console.error('DB query error on login:', e);
      return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
    }

    let isMatch = false;
    let shouldUpgradeHash = false;

    if (user && user.isAdmin && typeof user.password === 'string') {
      if (BCRYPT_REGEX.test(user.password)) {
        try {
          isMatch = await bcrypt.compare(cleanPassword, user.password);
        } catch {
          isMatch = false;
        }
      } else {
        // Legacy plaintext row: timing-safe compare, then auto-upgrade to bcrypt hash in DB
        isMatch = safeStringEqual(user.password, cleanPassword);
        if (isMatch) {
          shouldUpgradeHash = true;
        }
      }
    }

    if (!user || !user.isAdmin || !isMatch) {
      const [acctFail, ipFail] = await Promise.all([
        recordProgressiveFailure(lockKey),
        recordProgressiveFailure(ipLockKey),
      ]);

      const triggeredSeconds = Math.max(acctFail.lockedSeconds, ipFail.lockedSeconds);
      if (triggeredSeconds > 0) {
        const msg =
          acctFail.lockedSeconds >= ipFail.lockedSeconds
            ? acctFail.warningMessage
            : ipFail.warningMessage;
        return NextResponse.json(
          {
            error: `Kredensial tidak valid. ${msg}`,
            retryAfterSeconds: triggeredSeconds,
            failCount: Math.max(acctFail.failCount, ipFail.failCount),
          },
          {
            status: 429,
            headers: { 'Retry-After': String(triggeredSeconds) },
          }
        );
      }

      return NextResponse.json(
        {
          error: 'Kredensial tidak valid',
          failCount: acctFail.failCount,
        },
        { status: 401 }
      );
    }

    // Auto-upgrade any legacy plaintext admin password to bcrypt(12)
    if (shouldUpgradeHash) {
      try {
        const upgradedHash = await bcrypt.hash(cleanPassword, 12);
        await prisma.user.update({
          where: { id: user.id },
          data: { password: upgradedHash },
        });
      } catch (upgradeErr) {
        console.warn('Password hash auto-upgrade skipped:', upgradeErr);
      }
    }

    // Reset failure counters on successful login
    await Promise.all([
      clearProgressiveLockout(lockKey),
      clearProgressiveLockout(ipLockKey),
    ]);

    const token = await signToken({
      userId: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    });

    const response = NextResponse.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email },
    });

    response.cookies.set('auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24,
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
