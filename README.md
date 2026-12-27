# Gastos

PWA mobile-first para repartir y simplificar gastos de viaje entre amigos.

- **Producción:** https://gastos.ezegatica.com
- **Preview (`dev`):** https://gastos.preview.ezegatica.com

## Documentación

- [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md): stack, infraestructura, Neon, Gati SSO, Tuco Mailer, cola offline, permisos y rate-limiters.
- [docs/FINANZAS_Y_FX.md](docs/FINANZAS_Y_FX.md): aritmética en centavos, 5 modos de división, simplificación de deudas, consolidación semi-optimista, DolarAPI/FX y exportaciones.
- [docs/LANDING_Y_DISENO.md](docs/LANDING_Y_DISENO.md): paleta `palette.ase`, componentes shadcn/ui, `DatePicker` con i18n, `/unslop-ui --surface` y regla de mantenimiento de la landing.
- [AGENTS.md](AGENTS.md): reglas obligatorias para contribuidores y agentes.

## Desarrollo

Copiá `.env.example` a `.env.local` y completá las variables (`DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SSO_*`, `NEXT_PUBLIC_APP_URL`, `MAILER_*`).

```bash
npm install --legacy-peer-deps
npx prisma generate
npx prisma db push
npm run dev
```

## Verificación

```bash
npm test
npm run lint
npm run typecheck
npm run build
```
