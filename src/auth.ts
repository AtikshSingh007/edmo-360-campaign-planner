import NextAuth from 'next-auth';
import { UserRole } from '@/lib/types';

function mapGroupsToRole(profile: Record<string, unknown> | undefined): UserRole | null {
  if (!profile) return null;
  const rawValues: string[] = [];

  for (const key of ['groups', 'roles', 'role', 'edmo_role']) {
    const val = profile[key];
    if (typeof val === 'string') {
      rawValues.push(val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') rawValues.push(item);
      }
    }
  }

  const normalized = rawValues.map((v) => v.trim().toLowerCase());
  if (normalized.some((v) => v === 'marketing' || v.includes('marketing'))) {
    return 'marketing';
  }
  if (normalized.some((v) => v === 'admissions' || v.includes('admissions'))) {
    return 'admissions';
  }
  return null;
}

export function isOidcConfigured(): boolean {
  return Boolean(
    process.env.OIDC_ISSUER?.trim() &&
      process.env.OIDC_CLIENT_ID?.trim() &&
      process.env.OIDC_CLIENT_SECRET?.trim()
  );
}

const providers = isOidcConfigured()
  ? [
      {
        id: 'oidc',
        name: 'Connected University SSO',
        type: 'oidc' as const,
        issuer: process.env.OIDC_ISSUER!.trim(),
        clientId: process.env.OIDC_CLIENT_ID!.trim(),
        clientSecret: process.env.OIDC_CLIENT_SECRET!.trim(),
        checks: ['pkce', 'state'] as ('pkce' | 'state')[],
      },
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.SESSION_SECRET || process.env.AUTH_SECRET || 'dev-fallback-only-for-build',
  session: {
    strategy: 'jwt',
  },
  providers,
  pages: {
    signIn: '/login',
  },
  callbacks: {
    async signIn({ profile }) {
      const role = mapGroupsToRole(profile as Record<string, unknown> | undefined);
      return role !== null;
    },
    async jwt({ token, profile }) {
      if (profile) {
        const role = mapGroupsToRole(profile as Record<string, unknown>);
        if (role) {
          token.role = role;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && (token.role === 'marketing' || token.role === 'admissions')) {
        (session.user as { role?: UserRole }).role = token.role;
      }
      return session;
    },
  },
});
