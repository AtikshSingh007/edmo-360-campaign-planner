import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateDemoUser,
  clearFailedLogins,
  isDemoLoginEnabled,
  isLoginRateLimited,
  recordFailedLogin,
  signSessionToken,
} from '@/lib/auth';
import { SESSION_COOKIE_NAME } from '@/lib/constants';

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  if (!isDemoLoginEnabled()) {
    return NextResponse.json(
      { error: 'Demo password login is disabled.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Valid email and password are required.' },
      { status: 400 }
    );
  }

  const { email, password } = parsed.data;

  if (isLoginRateLimited(email)) {
    return NextResponse.json(
      { error: 'Too many failed login attempts. Please try again in 15 minutes.' },
      { status: 429 }
    );
  }

  const user = await authenticateDemoUser(email, password);
  if (!user) {
    recordFailedLogin(email);
    return NextResponse.json(
      { error: 'Invalid email or password.' },
      { status: 401 }
    );
  }

  clearFailedLogins(email);
  const token = await signSessionToken(user);

  const response = NextResponse.json({ user });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
