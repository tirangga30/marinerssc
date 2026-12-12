import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { signMemberToken } from '@/lib/memberAuth';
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
    const memberCode = typeof body?.memberCode === 'string' ? body.memberCode : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!memberCode.trim() || !password.trim()) {
      return NextResponse.json(
        { error: 'ID Member dan kata sandi wajib diisi' },
        { status: 400 }
      );
    }

    const cleanCode = memberCode.trim().toUpperCase().slice(0, 64);
    const cleanPassword = password.trim().slice(0, 200);
    const ip = getClientIp(req);
    const lockKey = `member-login:${ip}:${cleanCode}`;
    const ipLockKey = `member-login-ip:${ip}`;

    // Progressive lockout check (3x=1m, 5x=3m, 7x=30m, 10x=1d)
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

    // Find member by memberCode
    const member = await prisma.member.findFirst({
      where: {
        memberCode: cleanCode,
      },
    });

    let isMatch = false;
    if (member && typeof member.password === 'string') {
      if (BCRYPT_REGEX.test(member.password)) {
        try {
          isMatch = await bcrypt.compare(cleanPassword, member.password);
        } catch {
          isMatch = false;
        }
      } else {
        isMatch = safeStringEqual(member.password, cleanPassword);
      }
    }

    if (!member || !isMatch) {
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
            error: `ID Member atau kata sandi tidak sesuai. ${msg}`,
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
        { error: 'ID Member atau kata sandi tidak sesuai' },
        { status: 401 }
      );
    }

    // Clear lockout on valid credentials
    await Promise.all([
      clearProgressiveLockout(lockKey),
      clearProgressiveLockout(ipLockKey),
    ]);

    // Check approval & payment status
    if (member.status === 'PENDING' || member.paymentStatus === 'PENDING') {
      return NextResponse.json(
        { error: 'Akun Anda sedang dalam proses verifikasi pembayaran oleh Admin. Silakan tunggu konfirmasi username dan password yang akan dikirim melalui WhatsApp.' },
        { status: 403 }
      );
    }

    if (member.paymentStatus === 'REJECTED') {
      return NextResponse.json(
        { error: 'Bukti pembayaran pendaftaran Anda ditolak. Silakan hubungi admin.' },
        { status: 403 }
      );
    }

    if (member.status === 'INACTIVE') {
      return NextResponse.json(
        { error: 'Akun member Anda saat ini non-aktif. Silakan hubungi admin untuk aktivasi kembali.' },
        { status: 403 }
      );
    }

    const token = await signMemberToken({
      memberId: member.id,
      memberCode: member.memberCode,
      fullName: member.fullName,
      tier: member.tier,
    });

    const response = NextResponse.json({
      success: true,
      member: {
        id: member.id,
        memberCode: member.memberCode,
        fullName: member.fullName,
        tier: member.tier,
        jerseyNumber: member.jerseyNumber,
        position: member.position,
        photoUrl: member.photoUrl,
        status: member.status,
      },
    });

    response.cookies.set('member_auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Member login error:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server' },
      { status: 500 }
    );
  }
}
