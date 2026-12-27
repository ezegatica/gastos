import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

function sanitizeNext(raw?: string | string[]): string {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || typeof val !== 'string') return '/app';
  const trimmed = val.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return '/app';
  }
  try {
    const parsed = new URL(trimmed, 'https://placeholder.invalid');
    if (parsed.origin !== 'https://placeholder.invalid') {
      return '/app';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/app';
  }
}

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = sanitizeNext(params.next);
  const loginHref = `/api/auth/login?next=${encodeURIComponent(next)}`;

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-6 py-16">
      <div className="absolute right-4 top-4 safe-pt">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-card p-6 text-center">
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">Iniciar sesión</h1>
          <p className="text-sm text-muted-foreground">
            Ingresá con tu cuenta para acceder a tus viajes.
          </p>
        </div>

        <Button asChild size="lg" className="w-full">
          <Link href={loginHref}>Continuar</Link>
        </Button>
      </div>
    </main>
  );
}
