import type { GatiUser } from '@gati/auth';
import {
  type GatiNextConfig,
  getAccessToken,
  getSession
} from '@gati/auth/nextjs';
import { cache } from 'react';
import { prisma } from './db';

const isVercel = Boolean(process.env.NEXT_PUBLIC_VERCEL_ENV);

export const gatiAuthConfig: GatiNextConfig = {
  issuerUrl:
    process.env.NEXT_PUBLIC_SSO_URL ||
    (isVercel ? 'https://sso.eze.net.ar' : 'http://127.0.0.1:8787'),
  loginUiUrl:
    process.env.NEXT_PUBLIC_SSO_UI_URL ||
    process.env.NEXT_PUBLIC_SSO_URL ||
    (isVercel ? 'https://sso.eze.net.ar' : 'http://localhost:5173'),
  appId: process.env.NEXT_PUBLIC_SSO_APP_NAME || 'gastos',
  environment:
    process.env.NEXT_PUBLIC_SSO_ENV ||
    process.env.NEXT_PUBLIC_VERCEL_ENV ||
    'local',
  requireAdmin: false,
  defaultRedirect: '/app',
  loginPath: '/auth/login'
};

export type SsoProfile = GatiUser;

export function getSsoUrl(): string {
  return gatiAuthConfig.issuerUrl.replace(/\/$/, '');
}

export function getAccountCenterUrl(): string {
  const uiUrl = (gatiAuthConfig.loginUiUrl || gatiAuthConfig.issuerUrl).replace(
    /\/$/,
    ''
  );
  return `${uiUrl}/account?app=${encodeURIComponent(gatiAuthConfig.appId)}`;
}

export const getSsoProfile = cache(async (): Promise<SsoProfile | null> => {
  const session = await getSession(gatiAuthConfig);
  const accessToken =
    session?.accessToken || (await getAccessToken(gatiAuthConfig));

  if (accessToken) {
    try {
      const res = await fetch(`${getSsoUrl()}/api/account/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000)
      });
      if (res.ok) {
        return (await res.json()) as SsoProfile;
      }
    } catch {
      // Fall back to JWT session claims
    }
  }

  return session?.user ?? null;
});

export const ensureDbUser = cache(async () => {
  const profile = await getSsoProfile();
  if (!profile) return null;

  const email = profile.email.toLowerCase();
  const displayName = profile.displayName || profile.email.split('@')[0];

  const user = await prisma.user.upsert({
    where: { id: profile.id },
    update: {
      email,
      displayName,
      avatarType: profile.avatarType ?? null,
      avatarValue: profile.avatarValue ?? null,
      avatarUrl: profile.avatarUrl ?? null
    },
    create: {
      id: profile.id,
      email,
      displayName,
      avatarType: profile.avatarType ?? null,
      avatarValue: profile.avatarValue ?? null,
      avatarUrl: profile.avatarUrl ?? null
    }
  });

  return { user, profile };
});
