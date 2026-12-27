# Arquitectura de Gastos

Documento técnico de referencia para `ezegatica/gastos`.

## Stack e infraestructura

- **App**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v3 y shadcn/ui.
- **Hosting**: Vercel (región `iad1`):
  - Producción (`main`): `https://gastos.ezegatica.com`
  - Preview (`dev`): `https://gastos.preview.ezegatica.com`
- **Base de datos**: PostgreSQL en Neon (`Gastos-Data`, Postgres 18, `iad1`) con Prisma ORM (`prisma/schema.prisma`):
  - Branch `main` para `production` (`DATABASE_URL` pooled + `DIRECT_URL` unpooled).
  - Branch `dev` para `preview` (`gitBranch: "dev"`) y `development`.
- **Autenticación**: Gati SSO (`@gati/auth/nextjs`), configurado en `lib/auth.ts` y `proxy.ts`.
  - `production`: abierto a cualquier cuenta verificada.
  - `preview`: restringido por whitelist (`whitelistOnly: true`).
- **Correos**: API privada acotada `POST https://tuco.eze.net.ar/api/send` (Cloudflare Worker `mailer`).
  - Solo acepta `POST /api/send` (cualquier otra ruta o método devuelve `404`).
  - La clave (`tuco_mk_<id>.<secret>`) se genera en el cliente, se guarda únicamente su hash SHA-256 en D1 (`mailer_api_keys`) y tiene scope inmutable (`sourceApp: "gastos"`, sender `no-reply-gastos`, templates `gastos-trip-invite` y `gastos-settlement-summary`).
  - Remitente: `Gastos <no-reply@robot.ezegatica.com>`.
  - En `preview` y `development`, los envíos se redirigen automáticamente según `defaultPreviewMode`.

## Modelo de datos (14 tablas en Prisma)

- `User`: sincronizado desde Gati SSO.
- `PaymentProfile`: perfiles de cobro globales del usuario (`title`, `emoji`, `details` texto libre, `isDefault`).
- `Trip`: nombre, fechas (`startDate`, `endDate`), `baseCurrency`, `allowedCurrencies[]`, `arsRateSource`, `fixedFxRates`, `requireReceiverConfirm`, `budgetPerPerson`, `status` (`ACTIVE` | `CLOSED`).
- `TripMember`: vínculo usuario/viaje (`ACTIVE`, `PENDING_INVITE`, `GHOST`), `role` (`ADMIN` | `MEMBER`), `paymentProfileId`, `customPaymentDetails`, `homeSortOrder`.
- `TripInvitation`: invitaciones por correo (`tokenHash`, vencimiento 7 días, estado).
- `TripInviteLink`: enlaces compartidos (`token`, `maxUses` opcional, `usesCount`, `isActive`).
- `TripCategory`: categorías configurables por viaje (defaults: Transporte, Comida, Hospedaje, Actividades, Misceláneo).
- `Expense`: `clientId` opcional (`@@unique([tripId, clientId])` para idempotencia offline), `settlementId`, `amount`, `currency`, `fxRateToBase`, `baseAmount`, `fxSource`, `splitType`, `occurredAt`, `createdAt`, `deletedAt`.
- `ExpensePayer` y `ExpenseSplit`: pagadores (1 o varios) y reparto exacto por participante.
- `Settlement` y `SettlementTransfer`: cortes parciales/finales y transferencias directas con estado semi-optimista.
- `FxRateCache`: cache diario de cotizaciones por proveedor y moneda base (TTL 4 horas).
- `TripAuditLog`: historial público del viaje con `actorName`, `action`, `summary` y `diffJson`.

## PWA y cola offline idempotente

- `app/manifest.ts`: `name: "Gastos"`, `start_url: "/app"`, `display: "standalone"`, íconos `192`, `256`, `384`, `512` en `public/`.
- `public/sw.js`: network-first para HTML/API y cache-first para estáticos e íconos. No cachea `/api/auth` ni `/api/trips/*/export`.
- `lib/offline-queue.ts`: usa IndexedDB (`pending_expenses` y `trip_snapshots`).
  - Al cargar un gasto sin red, se guarda localmente con `clientId` UUID y se muestra en el listado con estado `Pendiente sync`.
  - Al recuperar conexión (`online`), `components/offline-sync-banner.tsx` reenvía cada ítem a `POST /api/trips/[tripId]/expenses`. El índice único `(tripId, clientId)` garantiza que no se dupliquen gastos si un request se reintenta.

## Autorización, privacidad y límites

- **Todos los GETs, páginas de viaje, Server Actions y API routes** (`/api/trips/[tripId]/*`, exportaciones) exigen sesión válida y membresía `ACTIVE` en el viaje (`requireActiveMember`).
- **Perfiles de cobro**: `resolveEffectivePaymentDetails` devuelve `null` mientras el miembro no esté en estado `ACTIVE`. Para miembros activos resuelve en orden: `customPaymentDetails` → perfil asignado al viaje → perfil `isDefault` del usuario. Al crear, editar o marcar un perfil como predeterminado, se aplica automáticamente a todos los viajes `ACTIVE` del usuario (sin tocar viajes `CLOSED`).
- **Emails de invitación**: visibles solo para `ADMIN` o el propio usuario.
- **Previews de invitación/link** (`/invitar/[token]`, `/unirse/[token]`): devuelven únicamente `tripName`, fechas, `inviterName` y cantidad de miembros activos. Nunca exponen gastos, saldos, correos ni datos de cobro.
- **Validación de email en invitación por correo**: aceptar exige coincidencia exacta entre el email de la sesión SSO y el email invitado.
- **Vinculación de participantes sin cuenta (`GHOST`)**: el administrador puede vincular un miembro `GHOST` a un correo (envía invitación y al aceptar convierte ese mismo `TripMember` a `ACTIVE`, heredando gastos y saldos) o fusionarlo con un miembro `ACTIVE` existente (reasignando pagadores, splits y transferencias). Si se revoca o rechaza una invitación cuyo `PENDING_INVITE` ya tenía movimientos, vuelve a `GHOST` para poder reasignarlo luego.
- **Permisos por rol**:
  - `ADMIN`: edita configuración, categorías, tasas fijas, invitados, links, miembros sin cuenta, consolidaciones y cierre final. Puede editar/borrar cualquier gasto.
  - `MEMBER`: lee configuración, carga gastos, duplica gastos y edita/borra los suyos.
  - **Viaje cerrado (`CLOSED`)**: bloquea toda mutación (solo lectura + exportaciones).
- **Límites operativos**:
  - Máximo `20` participantes por viaje (incluyendo `ACTIVE`, `PENDING_INVITE` y `GHOST`).
  - Máximo `20` destinatarios por request en `tuco.eze.net.ar` y body máximo de `16 KB`.
  - `title <= 120`, `location <= 120`, `notes <= 1000`, `categories <= 30`, `paymentProfiles <= 15`, `activeInviteLinks <= 10`.
- **Rate limiters** (`lib/rate-limit.ts` + D1 en `mailer`):
  - `gastos`: `invite` 30/min por usuario en Server Actions de invitación (`inviteByEmailAction`, `resendInvitationAction`, `linkGhostMemberByEmailAction`), `fx` 60/min por IP, `mutation` 120/min por usuario (`POST /api/trips/[tripId]/expenses` y `createExpenseAction`), `export` 30/min por usuario.
  - `tuco.eze.net.ar`: 60 req/min y 1000 req/día por `source_app`.
- **Hardening adicional**:
  - Headers HTTP defensivos en `next.config.js` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`), más `X-Content-Type-Options: nosniff` explícito en descargas de `/api/trips/[tripId]/export`.
  - Validación estricta de `?next=` en `/auth/login` (rechaza `//`, `/\`, caracteres de control y orígenes externos).
  - Neutralización de inyección de fórmulas en celdas de texto para exportaciones CSV y XLSX (`sanitizeSpreadsheetText` en `lib/export.ts`, preservando valores numéricos).
  - Límite de payload de `256 KB` en `POST /api/trips/[tripId]/expenses`, validación de código de moneda y `encodeURIComponent` en consultas FX (`lib/fx.ts`), y cota máxima de longitud (`<= 256`) en tokens de invitación.
