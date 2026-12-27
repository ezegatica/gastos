import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ensureDbUser, getAccountCenterUrl } from '@/lib/auth';
import { AppShell } from './_components/app-shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ensured = await ensureDbUser();
  if (!ensured) {
    redirect('/auth/login?next=/app');
  }

  return (
    <AppShell
      user={{
        displayName:
          ensured.user.displayName ?? ensured.user.email.split('@')[0],
        email: ensured.user.email,
        avatarUrl: ensured.user.avatarUrl
      }}
      accountCenterUrl={getAccountCenterUrl()}
    >
      {children}
    </AppShell>
  );
}
