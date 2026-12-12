import { NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Disabled in production for security.
 * Previously contained hardcoded database credentials and publicly reset admin passwords.
 */
export async function GET() {
  const session = await getAdminSession();
  if (!session || process.env.ALLOW_SETUP_DB !== 'true') {
    return NextResponse.json(
      { error: 'Endpoint ini dinonaktifkan demi keamanan.' },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: 'Gunakan Prisma CLI (prisma db push / db:seed) dari lingkungan lokal yang terotorisasi untuk inisialisasi database.',
  });
}
