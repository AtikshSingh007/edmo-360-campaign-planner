import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DEMO_USERS, SESSION_COOKIE_NAME } from '@/lib/constants';
import { resolveSessionUser } from '@/lib/auth';

const switchRoleSchema = z.object({
  role: z.enum(['marketing', 'admissions']),
});

export async function GET(request: NextRequest) {
  const user = resolveSessionUser(request);
  return NextResponse.json({
    user,
    availableUsers: Object.values(DEMO_USERS),
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = switchRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Role must be "marketing" or "admissions".' },
      { status: 400 }
    );
  }

  const user = DEMO_USERS[parsed.data.role];
  const response = NextResponse.json({ user });
  response.cookies.set(SESSION_COOKIE_NAME, user.role, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
