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
import { LandingPreview } from './_components/landing-preview';

export const dynamic = 'force-dynamic';

const FEATURES = [
  {
    title: 'Pagá en cualquier moneda',
    description:
      'Anotá gastos en pesos, dólares, euros, reales o la moneda del destino. Cada compra toma la cotización de ese día (con dólar MEP, blue, oficial o tarjeta si usan pesos) y podés cambiarla después si la tarjeta cerró a otro valor.'
  },
  {
    title: 'Dividí como haga falta',
    description:
      'Repartí en partes iguales, por lo que pidió cada uno, en porcentajes, por porciones o anotá algo que le pagaste a un amigo. También podés cargar gastos que pagaron entre dos y sumar cuentas como 1500+2300 en el mismo campo.'
  },
  {
    title: 'Funciona sin señal',
    description:
      'Agregala a la pantalla de inicio del celular como una app más. Si anotás un gasto en la ruta, en el avión o sin datos, queda guardado en tu teléfono y se sube solo apenas vuelve internet.'
  },
  {
    title: 'Cortes intermedios y cierre',
    description:
      'Si el viaje es largo, pueden saldar cuentas a mitad de camino en la moneda que elijan. Quien paga avisa que transfirió y el otro confirma que le llegó. Cuando queda todo pago, el viaje se cierra con el resumen final.'
  },
  {
    title: 'Tu alias siempre a mano',
    description:
      'Cargá una vez tu alias, CBU, CVU o cuenta del exterior y elegí cuál usar en cada viaje. Tus amigos lo copian con un toque al momento de transferir, y nadie lo ve hasta que aceptes entrar al grupo.'
  },
  {
    title: 'Resumen para el grupo',
    description:
      'Bajá el detalle del viaje en Excel o PDF, o copiá un resumen listo para mandar por WhatsApp. Además podés ver el promedio diario sin contar reservas previas y el historial de quién cargó o editó cada gasto.'
  }
];

const STEPS = [
  {
    title: 'Creá el viaje',
    description:
      'Elegí fechas, en qué moneda van a ajustar cuentas y las categorías. Podés ir anotando vuelos y reservas antes de salir.'
  },
  {
    title: 'Sumá a tus amigos',
    description:
      'Invitalos por correo, pasales un link por WhatsApp o anotalos por nombre aunque todavía no tengan cuenta.'
  },
  {
    title: 'Anotá gastos y saldá',
    description:
      'La app te muestra quién viene pagando menos para ir emparejando en el viaje. Al final te dice exactamente quién le transfiere a quién.'
  }
];

const FAQ = [
  {
    id: 'cuentas',
    question: '¿Todos mis amigos tienen que crearse una cuenta?',
    answer:
      'No hace falta. Podés sumar personas solo por nombre o invitarlas por correo y empezar a cargar gastos enseguida. Si se registran más adelante, sus gastos y saldos pasan automáticamente a su cuenta.'
  },
  {
    id: 'ars',
    question: '¿Cómo funciona con el dólar en Argentina?',
    answer:
      'En cada viaje elegís qué cotización usar cuando cargan gastos en otra moneda: dólar MEP (por defecto), oficial, blue, tarjeta o cripto. También podés cambiar el valor a mano en cualquier gasto si te cobraron otra cotización.'
  },
  {
    id: 'offline',
    question: '¿Sirve si nos quedamos sin internet en el viaje?',
    answer:
      'Sí. Podés cargar gastos sin señal y quedan guardados en tu celular. Apenas recuperás conexión se suben solos al viaje, sin duplicarse.'
  },
  {
    id: 'privacidad',
    question: '¿Otras personas pueden ver los gastos de mi viaje?',
    answer:
      'No. Solo quienes fueron invitados y aceptaron entrar al viaje pueden ver los gastos, los saldos, los alias de cobro o descargar el resumen.'
  },
  {
    id: 'instalar',
    question: '¿Hay que bajar una app de la tienda?',
    answer:
      'No hace falta. Abrís gastos.ezegatica.com desde Chrome o Safari, tocás "Agregar a la pantalla de inicio" y te queda lista en el menú del celular para cargar gastos en un toque.'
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
              Anotá lo que paga cada uno en cualquier moneda, incluso sin señal.
              Mirá quién viene gastando menos durante el viaje y, al terminar,
              salden cuentas con la menor cantidad de transferencias.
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
          <p>Gastos</p>
          <Link href={ctaHref} className="transition-colors hover:text-foreground">
            {ctaLabel}
          </Link>
        </div>
      </footer>
    </div>
  );
}
