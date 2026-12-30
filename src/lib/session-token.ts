import { jwtVerify, SignJWT } from 'jose';
import { SessionUser, UserRole } from './types';

function getSessionSecretKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

function parseRole(raw: unknown): UserRole | null {
  if (raw === 'marketing' || raw === 'admissions') return raw;
  return null;
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  const key = getSessionSecretKey();
  if (!key) {
    throw new Error('SESSION_SECRET is not configured.');
  }
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    title: user.title,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(key);
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  const key = getSessionSecretKey();
  if (!key || !token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    const role = parseRole(payload.role);
    if (!role || typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      return null;
    }
    return {
      id: payload.sub,
      email: payload.email,
      name: typeof payload.name === 'string' ? payload.name : payload.email,
      role,
      title:
        typeof payload.title === 'string'
          ? payload.title
          : role === 'marketing'
            ? 'Enrollment Marketing'
            : 'Admissions Advisor',
    };
  } catch {
    return null;
  }
}
