import { NextRequest, NextResponse } from 'next/server';
import { DEMO_USERS, SESSION_COOKIE_NAME } from './constants';
import { appendAuditLog, readStore, writeStore } from './store';
import { SessionUser, UserRole } from './types';

function parseRole(raw?: string | null): UserRole | null {
  if (raw === 'marketing' || raw === 'admissions') return raw;
  return null;
}

/**
 * Resolves the active user from the `x-user-role` header (useful for API clients & tests)
 * or the session cookie set via `/api/session`. Defaults to `marketing` if unset.
 */
export function resolveSessionUser(request: NextRequest): SessionUser {
  const headerRole = parseRole(request.headers.get('x-user-role'));
  if (headerRole) {
    return DEMO_USERS[headerRole];
  }
  const cookieRole = parseRole(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (cookieRole) {
    return DEMO_USERS[cookieRole];
  }
  return DEMO_USERS.marketing;
}

export function requireMarketingAccess(
  request: NextRequest,
  resourceLabel: string
): { user: SessionUser; deniedResponse?: NextResponse } {
  const user = resolveSessionUser(request);
  if (user.role !== 'marketing') {
    const store = readStore();
    appendAuditLog(
      store,
      user,
      'access_denied',
      resourceLabel,
      `Blocked ${user.role} role (${user.email}) from accessing ${resourceLabel}.`
    );
    writeStore(store);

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
