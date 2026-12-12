import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getAdminJwtSecret } from '@/lib/jwtSecret';

export async function signToken(payload: { userId: string; email: string; isAdmin: boolean }) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getAdminJwtSecret());
}

export async function verifyToken(token: string) {
  try {
    const verified = await jwtVerify(token, getAdminJwtSecret());
    return verified.payload as { userId: string; email: string; isAdmin: boolean };
  } catch {
    return null;
  }
}

export async function getAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  if (!token) return null;
  return await verifyToken(token);
}
