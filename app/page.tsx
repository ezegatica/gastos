import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { getSsoProfile } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  const profile = await getSsoProfile();
  if (profile) {
    redirect('/app');
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-16">
      <div className="absolute right-4 top-4 safe-pt">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-forest">
          <svg
            width="30"
            height="30"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="11" height="24" rx="3" fill="#B7CE63" />
            <rect x="18" y="4" width="11" height="10" rx="3" fill="#DADDD8" />
            <rect x="18" y="18" width="11" height="10" rx="3" fill="#8FB339" />
          </svg>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Gastos</h1>
          <p className="text-sm text-muted-foreground">
            Registrá y dividí gastos de viaje con balances claros y multimoneda.
          </p>
        </div>

        <Button asChild size="lg" className="w-full">
          <Link href="/api/auth/login?next=/app">Iniciar sesión</Link>
        </Button>
      </div>
    </main>
  );
}
