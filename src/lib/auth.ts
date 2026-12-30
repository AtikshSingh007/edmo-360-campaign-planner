// Atiksh Singh
import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { DEMO_USERS, SESSION_COOKIE_NAME } from './constants';
import { signSessionToken, verifySessionToken } from './session-token';
import { appendAuditLog, withStoreTransaction } from './store';
import { SessionUser, UserRole } from './types';

export { signSessionToken, verifySessionToken };

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;

const failedLoginAttempts = new Map<string, number[]>();

function parseRole(raw: unknown): UserRole | null {
  if (raw === 'marketing' || raw === 'admissions') return raw;
  return null;
}

export function isDemoLoginEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_LOGIN === 'true';
}

export function isLoginRateLimited(email: string): boolean {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const attempts = (failedLoginAttempts.get(key) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  failedLoginAttempts.set(key, attempts);
  return attempts.length >= RATE_LIMIT_MAX_ATTEMPTS;
}

export function recordFailedLogin(email: string): void {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const attempts = (failedLoginAttempts.get(key) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  attempts.push(now);
  failedLoginAttempts.set(key, attempts);
}

export function clearFailedLogins(email: string): void {
  failedLoginAttempts.delete(email.trim().toLowerCase());
}

export function resetLoginRateLimits(): void {
  failedLoginAttempts.clear();
}

export async function authenticateDemoUser(
  email: string,
  password: string
): Promise<SessionUser | null> {
  const normalized = email.trim().toLowerCase();
  const candidates: Array<{ user: SessionUser; hashEnv: string | undefined }> = [
    {
      user: DEMO_USERS.marketing,
      hashEnv: process.env.DEMO_MARKETING_PASSWORD_HASH?.trim(),
    },
    {
      user: DEMO_USERS.admissions,
      hashEnv: process.env.DEMO_ADMISSIONS_PASSWORD_HASH?.trim(),
    },
  ];

  const match = candidates.find((c) => c.user.email.toLowerCase() === normalized);
  if (!match || !match.hashEnv || !password) {
    return null;
  }

  const valid = await bcrypt.compare(password, match.hashEnv);
  return valid ? match.user : null;
}

export async function resolveSessionUser(request: NextRequest): Promise<SessionUser | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const verified = await verifySessionToken(token);
    if (verified) return verified;
  }

  try {
    const oidcSession = await auth();
    const oidcUser = oidcSession?.user as
      | { id?: string; name?: string | null; email?: string | null; role?: unknown }
      | undefined;
    const role = parseRole(oidcUser?.role);
    if (oidcUser && oidcUser.email && role) {
      return {
        id: oidcUser.id ?? `oidc_${oidcUser.email}`,
        name: oidcUser.name ?? oidcUser.email,
        email: oidcUser.email,
        role,
        title: role === 'marketing' ? 'Enrollment Marketing' : 'Admissions Advisor',
      };
    }
  } catch {
    return null;
  }

  return null;
}

export async function requireMarketingAccess(
  request: NextRequest,
  resourceLabel: string
): Promise<{ user: SessionUser | null; deniedResponse?: NextResponse }> {
  const user = await resolveSessionUser(request);
  if (!user) {
    return {
      user: null,
      deniedResponse: NextResponse.json(
        {
          error: 'Authentication required. Please sign in to access the EDMO 360 Campaign Planner.',
          code: 'UNAUTHORIZED',
        },
        { status: 401 }
      ),
    };
  }

  if (user.role !== 'marketing') {
    await withStoreTransaction((store) => {
      appendAuditLog(
        store,
        user,
        'access_denied',
        resourceLabel,
        `Blocked ${user.role} role (${user.email}) from accessing ${resourceLabel}.`
      );
    });

    return {
      user,
      deniedResponse: NextResponse.json(
        {
          error:
            'Forbidden: Admissions advisors do not have access to the EDMO 360 Campaign Planner.',
          code: 'ROLE_FORBIDDEN',
          role: user.role,
        },
        { status: 403 }
      ),
    };
  }

  return { user };
}
