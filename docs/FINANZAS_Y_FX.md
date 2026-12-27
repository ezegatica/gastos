# Finanzas, División y Cotizaciones

Referencia de las reglas numéricas en `lib/settlement-math.ts`, `lib/fx.ts`, `lib/calc.ts` y `lib/export.ts`.

## Aritmética exacta en centavos

Todos los cálculos de reparto, saldos netos y simplificación convierten montos a centavos enteros (`toCents` / `fromCents`) para evitar errores de punto flotante y garantizar conservación de suma cero.

## Modos de división (`SplitType`)

1. **`EQUAL`**: divide en partes iguales entre el subconjunto seleccionado; los centavos sobrantes se asignan de a `+1` centavo en orden determinista.
2. **`EXACT`**: exige que la suma exacta coincida con el total del gasto.
3. **`PERCENT`**: exige suma `100%` (tolerancia `±0.01`) y reparte el residuo por mayor parte fraccional.
4. **`SHARES`**: reparte proporcionalmente según pesos positivos (`shares > 0`) usando mayor resto.
5. **`FULL_FOR_OTHER`**: asigna el `100%` a un único participante.

## Pagadores múltiples y fórmula de neto

- Cada gasto soporta 1 o varios pagadores (`ExpensePayer`); la suma debe igualar el total.
- Neto por participante:
  ```text
  net = paid - consumed + transfersOut - transfersIn
  ```
  Cuando el deudor transfiere dinero al acreedor, su neto sube hacia `0` y el del acreedor baja hacia `0`.
- **`openNets`**: considera únicamente gastos sin consolidar (`settlementId === null`) y transferencias directas `CONFIRMED`.
- **`totalNets`**: considera todos los gastos activos y todas las transferencias `CONFIRMED`.

## Simplificación de deudas

`simplifyDebts` reduce el grafo bilateral (`beforeEdges`) al mínimo práctico de transferencias (`afterEdges`):
1. Primero empareja coincidencias exactas (`deudor === acreedor`) en una sola transferencia.
2. Luego empareja el mayor acreedor con el mayor deudor de forma iterativa hasta saldar todos los netos.

## Consolidación semi-optimista y cierre final

Estados de `SettlementTransfer`:
- `PENDING`: transferencia generada o registrada sin marcar.
- `MARKED_PAID_BY_DEBTOR`: el deudor marcó *"Ya transferí"* (si `trip.requireReceiverConfirm === true`).
- `CONFIRMED`: confirmado por el receptor (directo desde `PENDING` o desde `MARKED_PAID_BY_DEBTOR`), o por el deudor si `requireReceiverConfirm === false`.

Para miembros `GHOST` (sin cuenta), el `ADMIN` del viaje puede marcar o confirmar en su nombre.

**Precondiciones para cerrar el viaje (`CLOSED`)**:
- No quedan gastos abiertos con saldos sin consolidar (`canCloseTrip`).
- Todas las transferencias (directas y de consolidaciones) están en `CONFIRMED`.
- Confirmación explícita de dos pasos en UI (el viaje pasa a modo solo lectura).

## Motor de cotizaciones (`lib/fx.ts`)

- **Monedas prioritarias**: `ARS`, `USD`, `EUR`, `BRL`, `CLP`, `UYU`.
  - Fuente: **DolarAPI** (`v1/dolares` con casa configurable: `bolsa`/MEP default, `oficial`, `blue`, `tarjeta`, `cripto`; y `v1/cotizaciones` triangulado a la misma casa cuando corresponde).
- **Resto de monedas**: `fawazahmed0/currency-api`, con fallback automático a `api.frankfurter.dev`.
- **Snapshot histórico**: cada gasto congela `fxRateToBase` y `fxSource` (`API`, `MANUAL`, `FIXED`, `IDENTITY`) al guardarse.
- **Overrides**:
  - Por gasto puntual (`updateExpenseFxAction`).
  - Por moneda a nivel viaje (`fixedFxRates`) + recalculo masivo de gastos no consolidados (`recalculateOpenFxAction`).
- **Cache**: tabla `FxRateCache` (TTL 4 horas por día UTC, proveedor y moneda base).

## Calculadora inline (`lib/calc.ts`)

Evaluador recursivo seguro sin `eval` ni `new Function`. Soporta `+`, `-`, `*`, `/`, paréntesis, operadores unarios y separadores `,`/`.` (máximo 100 caracteres, rechaza división por cero, `NaN`, no finitos y negativos).

## Resumen y gastos pre-viaje

En la pestaña `Resumen`, los gastos marcados como pre-viaje (`occurredAt < startDate`) se **excluyen por defecto** del total activo, los promedios diarios (`grupo` y `persona`), la barra de presupuesto y los gráficos para que hospedajes y pasajes no distorsionen el gasto diario del viaje. Cuando existen gastos pre-viaje, se muestra un selector **`En viaje` / `Todo`** para incluirlos en un toque (los saldos netos y transferencias siempre incluyen todos los gastos).

## Exportaciones privadas (`lib/export.ts`)

Disponibles solo para miembros `ACTIVE` en `GET /api/trips/[tripId]/export?format=csv|xlsx|txt|pdf`:
- **Excel (`.xlsx`)**: Hoja 1 `Gastos`, Hoja 2 `Saldos Netos`, Hoja 3 `Transferencias`, Hoja 4 `Por Categoría`.
- **CSV**: UTF-8 con BOM y protección contra inyección de fórmulas.
- **Texto plano (`.txt`)**: resumen listo para WhatsApp con netos y datos de cobro de miembros activos.
- **PDF**: reporte privado con cabecera `#4B5842`, resumen, netos, transferencias con datos de cobro y tabla de gastos.
