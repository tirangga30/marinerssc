import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getClientIp } from '@/lib/rateLimit';
import { recordPageVisit } from '@/lib/analytics';

export const dynamic = 'force-dynamic';

const BOT_UA_PATTERN = /bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptimerobot|vercel-screenshot/i;

export async function POST(req: Request) {
  try {
    const ua = (req.headers.get('user-agent') || '').trim();
    if (!ua || BOT_UA_PATTERN.test(ua)) {
      return NextResponse.json({ ok: true, skipped: 'bot' });
    }

    const body = await req.json().catch(() => ({}));
    const rawPath = typeof body?.path === 'string' ? body.path.trim() : '/';
    if (rawPath.startsWith('/admin') || rawPath.startsWith('/api')) {
      return NextResponse.json({ ok: true, skipped: 'internal' });
    }

    const ip = getClientIp(req);
    const visitorKey = crypto
      .createHash('sha256')
      .update(`${ip}|${ua.slice(0, 180)}`)
      .digest('hex')
      .slice(0, 32);

    await recordPageVisit(visitorKey, rawPath || '/');
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
