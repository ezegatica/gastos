# Reglas del repositorio `gastos`

Estas instrucciones aplican a cualquier persona o agente que modifique `ezegatica/gastos`.

## 1. Landing y docs siempre al día (obligatorio)
- Cada vez que agregues, modifiques o elimines una funcionalidad visible para el usuario, **actualizá en el mismo PR**:
  - `app/page.tsx` (y `app/_components/landing-preview.tsx` si cambia el flujo o ejemplo visual).
  - La documentación correspondiente en `docs/` (`ARQUITECTURA.md`, `FINANZAS_Y_FX.md`, `LANDING_Y_DISENO.md`).
- Pasá la landing y los componentes nuevos por `/unslop-ui --surface` (`count_tells.py --surface`) antes de abrir el PR. No agregues claims inventados, eyebrows, gradientes, glows, icon tiles ni `transition-all`.

## 2. Privacidad y cero PII (repositorio público)
- Nunca escribas correos personales, teléfonos, direcciones ni secretos reales en código, tests, docs, `.env.example` o mensajes de commit/PR.
- Usá siempre placeholders genéricos (`amigo@ejemplo.com`, `user@example.com`, `<MAILER_API_KEY>`).

## 3. Seguridad y permisos
- Toda página, Server Action y API route de un viaje (incluidos GETs y exportaciones) debe validar sesión y membresía `ACTIVE` (`requireActiveMember`).
- Nunca expongas `PaymentProfile.details` ni `customPaymentDetails` para miembros cuyo `status !== 'ACTIVE'`.
- Los previews `/invitar/[token]` y `/unirse/[token]` solo devuelven metadata mínima (`tripName`, fechas, `inviterName`, cantidad de miembros activos).
- Ninguna mutación está permitida cuando `trip.status === 'CLOSED'`.
- Respetá `MAX_TRIP_MEMBERS = 20` y los rate-limiters en `lib/rate-limit.ts`.

## 4. Diseño e i18n
- Seguí la paleta de `palette.ase` (`app/globals.css`) y diseño mobile-first.
- Usá `DatePicker` / `DateTimePicker` (`components/ui/date-picker.tsx`) en lugar de `<input type="date">` o `<input type="datetime-local">` nativos.

## 5. Flujo Git y verificación
- Trabajá en la rama `dev` y abrí PR hacia `main` (protegida por `Protect prod` con check `CI`).
- Antes de pushear ejecutá: `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`.
