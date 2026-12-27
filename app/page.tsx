import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getSsoProfile } from '@/lib/auth';
import packageJson from '@/package.json';
import { LandingPreview } from './_components/landing-preview';

export const dynamic = 'force-dynamic';

const FEATURES = [
  {
    title: 'Multimoneda con cotización histórica',
    description:
      'DolarAPI para ARS, USD, EUR, BRL, CLP y UYU con tipo configurable (MEP, oficial, blue, tarjeta o cripto) y API internacional para el resto. Cada gasto guarda la cotización del día y permite ajuste manual.'
  },
  {
    title: 'Cinco modos de división',
    description:
      'Repartí en partes iguales, montos exactos, porcentajes, partes proporcionales o todo para otra persona. Soporta múltiples pagadores y calculadora aritmética en el campo de monto.'
  },
  {
    title: 'Funciona sin señal',
    description:
      'Instalable como PWA en el celular. Si cargás un gasto sin conexión, se guarda en IndexedDB y se sincroniza solo al reconectar sin duplicados.'
  },
  {
    title: 'Consolidaciones parciales y cierre',
    description:
      'Cerrá tramos intermedios en la moneda que elijas, registrá pagos directos y confirmá transferencias de forma semi-optimista. Al cerrar el viaje queda en solo lectura con el grafo final.'
  },
  {
    title: 'Perfiles de cobro privados',
    description:
      'Guardá perfiles de cobro con título, emoji y texto libre (alias, CBU o CVU) con botón de copiar. Solo se muestran a miembros activos que aceptaron la invitación.'
  },
  {
    title: 'Exportación privada y auditoría',
    description:
      'Descargá Excel de cuatro hojas, CSV, resumen en texto plano para WhatsApp o PDF privado. Cada viaje incluye un historial público de cambios.'
  }
];

const STEPS = [
  {
    title: 'Creá el viaje',
    description:
      'Definí fechas, moneda de consolidación y categorías. Podés empezar a cargar reservas antes de salir.'
  },
  {
    title: 'Sumá al grupo',
    description:
      'Invitá por correo, compartí un enlace con límite de usos opcional o agregá participantes sin cuenta.'
  },
  {
    title: 'Seguí el neto y liquidá',
    description:
      'Los saldos muestran quién tiene el neto más bajo para ir compensando. Al final se calculan las transferencias mínimas.'
  }
];

const FAQ = [
  {
    id: 'cuentas',
    question: '¿Todos los participantes necesitan cuenta?',
    answer:
      'No. Podés cargar gastos asignándolos a personas sin cuenta o a invitados pendientes por correo. Cuando les asignás una cuenta más adelante o aceptan la invitación, heredan sus gastos y saldos.'
  },
  {
    id: 'ars',
    question: '¿Cómo se calcula la cotización del peso argentino?',
    answer:
      'Cada viaje elige qué cotización de DolarAPI usar (MEP por defecto, oficial, blue, tarjeta o cripto). También podés fijar una tasa manual por moneda o editarla en un gasto puntual.'
  },
  {
    id: 'offline',
    question: '¿Qué pasa si cargo un gasto sin internet?',
    answer:
      'La PWA guarda el gasto en cola local en IndexedDB con un identificador único. Cuando vuelve la conexión lo envía una sola vez, evitando duplicados.'
  },
  {
    id: 'privacidad',
    question: '¿Los datos del viaje son públicos?',
    answer:
      'No. No existen enlaces públicos de resumen: solo miembros activos autenticados pueden ver gastos, saldos o descargar archivos.'
  },
  {
    id: 'instalar',
    question: '¿Cómo se instala en el celular?',
    answer:
      'Abrí gastos.ezegatica.com desde Chrome o Safari y elegí "Agregar a la pantalla de inicio". Desde /app podés cargar un gasto en un viaje activo en un toque.'
  }
];

export default async function LandingPage({
  searchParams
}: {
  searchParams: Promise<{ landing?: string }>;
}) {
  const sp = await searchParams;
  const profile = await getSsoProfile();
  if (profile && sp.landing !== '1') {
    redirect('/app');
  }

  const ctaHref = profile ? '/app' : '/api/auth/login?next=/app';
  const ctaLabel = profile ? 'Ir a mis viajes' : 'Iniciar sesión';

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm safe-pt">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sage-forest">
              <svg
                width="18"
                height="18"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="11" height="24" rx="3" fill="#B7CE63" />
                <rect x="18" y="4" width="11" height="10" rx="3" fill="#DADDD8" />
                <rect x="18" y="18" width="11" height="10" rx="3" fill="#8FB339" />
              </svg>
            </div>
            <span className="text-sm font-semibold tracking-tight">Gastos</span>
          </Link>

          <nav
            aria-label="Principal"
            className="hidden items-center gap-5 text-sm text-muted-foreground md:flex"
          >
            <a
              href="#funciones"
              className="transition-colors hover:text-foreground"
            >
              Funciones
            </a>
            <a
              href="#como-funciona"
              className="transition-colors hover:text-foreground"
            >
              Cómo funciona
            </a>
            <a
              href="#preguntas"
              className="transition-colors hover:text-foreground"
            >
              Preguntas
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild size="sm">
              <Link href={ctaHref}>{ctaLabel}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        <section className="grid gap-10 py-12 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="space-y-6 lg:col-span-6">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">
              Dividí los gastos del viaje sin planillas.
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-muted-foreground">
              Cargá gastos en distintas monedas incluso sin señal, seguí el neto
              de cada persona en vivo y calculá las transferencias mínimas al
              cerrar el viaje.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href={ctaHref}>{ctaLabel}</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <a href="#funciones">Ver funciones</a>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <LandingPreview />
          </div>
        </section>

        <section
          id="funciones"
          className="scroll-mt-16 border-t border-border py-12 sm:py-16"
        >
          <h2 className="text-2xl font-semibold tracking-tight">Funciones</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <Card key={feature.title} className="bg-card">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-medium">
                    {feature.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section
          id="como-funciona"
          className="scroll-mt-16 border-t border-border py-12 sm:py-16"
        >
          <h2 className="text-2xl font-semibold tracking-tight">
            Cómo funciona
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="rounded-xl border border-border bg-card p-4"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-xs font-medium text-foreground tabular-nums">
                  {index + 1}
                </span>
                <h3 className="mt-3 text-base font-medium">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="preguntas"
          className="scroll-mt-16 border-t border-border py-12 sm:py-16"
        >
          <h2 className="text-2xl font-semibold tracking-tight">
            Preguntas frecuentes
          </h2>
          <Accordion type="single" collapsible className="mt-4 max-w-2xl">
            {FAQ.map((item) => (
              <AccordionItem key={item.id} value={item.id}>
                <AccordionTrigger>{item.question}</AccordionTrigger>
                <AccordionContent>{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <p className="tabular-nums">Gastos v{packageJson.version}</p>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/ezegatica/gastos"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-foreground"
            >
              Código fuente
            </a>
            <Link href="/app" className="transition-colors hover:text-foreground">
              Ir a la app
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
