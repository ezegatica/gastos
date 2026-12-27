# Gastos

PWA mobile-first para repartir y simplificar gastos de viaje entre amigos.

## Stack

- **Frontend / Backend**: Next.js 16 (App Router) + React 19 + Tailwind CSS + shadcn/ui
- **Base de datos**: PostgreSQL (Neon) + Prisma ORM
- **Auth**: Gati SSO (`@gati/auth`)
- **Correos**: API acotada `POST https://tuco.eze.net.ar/api/send` (keys con scope inmutable y hash SHA-256)
- **Divisas**: DolarAPI (`ARS`, `USD`, `EUR`, `BRL`, `CLP`, `UYU`) + `fawazahmed0/currency-api` (fallback Frankfurter)
- **Offline**: Service Worker + cola en IndexedDB con idempotencia por `(tripId, clientId)`
- **Exportaciones**: Excel (`.xlsx`), CSV, texto plano para WhatsApp y PDF privado

## Variables de entorno

Copiá `.env.example` a `.env.local` y completá los valores:

- `DATABASE_URL` / `DIRECT_URL` (Postgres)
- `NEXT_PUBLIC_SSO_URL`, `NEXT_PUBLIC_SSO_UI_URL`, `NEXT_PUBLIC_SSO_APP_NAME`, `NEXT_PUBLIC_SSO_ENV`
- `NEXT_PUBLIC_APP_URL`
- `MAILER_API_URL`, `MAILER_API_KEY`, `MAILER_ENV`

## Desarrollo

```bash
npm install
npx prisma generate
npx prisma db push
npm run dev
```

## Verificación

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
