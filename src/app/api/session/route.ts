import { NextRequest, NextResponse } from 'next/server';
import { isOidcConfigured } from '@/auth';
import { isDemoLoginEnabled, resolveSessionUser } from '@/lib/auth';
import { SESSION_COOKIE_NAME } from '@/lib/constants';

export async function GET(request: NextRequest) {
  const user = await resolveSessionUser(request);
  if (!user) {
    return NextResponse.json(
      {
        error: 'Authentication required.',
        user: null,
        allowDemoLogin: isDemoLoginEnabled(),
        oidcEnabled: isOidcConfigured(),
      },
      { status: 401 }
    );
  }
  return NextResponse.json({
    user,
    allowDemoLogin: isDemoLoginEnabled(),
    oidcEnabled: isOidcConfigured(),
  });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
