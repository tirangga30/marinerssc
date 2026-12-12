import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getMemberJwtSecret } from '@/lib/jwtSecret';

export async function signMemberToken(payload: {
  memberId: string;
  memberCode: string;
  fullName: string;
  tier: string;
}) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d') // Member session stays active for 7 days
    .sign(getMemberJwtSecret());
}

export async function verifyMemberToken(token: string) {
  try {
    const verified = await jwtVerify(token, getMemberJwtSecret());
    return verified.payload as {
      memberId: string;
      memberCode: string;
      fullName: string;
      tier: string;
    };
  } catch {
    return null;
  }
}

export async function getMemberSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('member_auth_token')?.value;
    if (!token) return null;
    return await verifyMemberToken(token);
  } catch {
    return null;
  }
}
