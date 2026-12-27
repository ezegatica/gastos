'use client';

import {
  ExternalLink,
  Home,
  LogOut,
  Menu,
  Wallet
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { OfflineSyncBanner } from '@/components/offline-sync-banner';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';

interface ShellUser {
  displayName: string;
  email: string;
  avatarUrl: string | null;
}

const NAV_ITEMS = [
  { href: '/app', label: 'Inicio', icon: Home, exact: true },
  { href: '/app/settings', label: 'Perfiles de cobro', icon: Wallet, exact: false }
] as const;

export function AppShell({
  user,
  accountCenterUrl,
  children
}: {
  user: ShellUser;
  accountCenterUrl: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const navContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Link
          href="/app"
          onClick={onNavigate}
          className="flex items-center gap-2 font-semibold tracking-tight"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sage-forest">
            <svg width="15" height="15" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="11" height="24" rx="3" fill="#B7CE63" />
              <rect x="18" y="4" width="11" height="10" rx="3" fill="#DADDD8" />
              <rect x="18" y="18" width="11" height="10" rx="3" fill="#8FB339" />
            </svg>
          </span>
          <span>Gastos</span>
        </Link>
      </div>

      <Separator />

      <nav className="flex-1 space-y-1 p-3" aria-label="Navegación principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href, item.exact);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <a
          href={accountCenterUrl}
          target="_blank"
          rel="noreferrer"
          onClick={onNavigate}
          className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <span>Cuenta</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        </a>
      </nav>

      <Separator />

      <div className="space-y-3 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <UserAvatar
              name={user.displayName}
              avatarUrl={user.avatarUrl}
              size="sm"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight">
                {user.displayName}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {user.email}
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <form method="post" action="/api/auth/logout">
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="w-full justify-start"
          >
            <LogOut className="h-3.5 w-3.5" />
            Salir
          </Button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-border bg-card lg:sticky lg:top-0 lg:block lg:h-dvh">
        {navContent()}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile sticky topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/95 px-3 backdrop-blur safe-pt lg:hidden">
          <div className="flex items-center gap-2">
            <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Abrir menú">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0">
                {navContent(() => setDrawerOpen(false))}
              </SheetContent>
            </Sheet>
            <Link
              href="/app"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sage-forest">
                <svg width="13" height="13" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                  <rect x="3" y="4" width="11" height="24" rx="3" fill="#B7CE63" />
                  <rect x="18" y="4" width="11" height="10" rx="3" fill="#DADDD8" />
                  <rect x="18" y="18" width="11" height="10" rx="3" fill="#8FB339" />
                </svg>
              </span>
              <span>Gastos</span>
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Link href="/app/settings" aria-label="Perfiles de cobro" className="p-1">
              <UserAvatar
                name={user.displayName}
                avatarUrl={user.avatarUrl}
                size="sm"
              />
            </Link>
          </div>
        </header>

        <OfflineSyncBanner />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-24 sm:px-6 lg:py-7 lg:pb-10">
          {children}
        </main>
      </div>
    </div>
  );
}
