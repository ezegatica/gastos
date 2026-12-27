# Landing, Diseño e i18n

Guía visual y regla obligatoria de mantenimiento para `ezegatica/gastos`.

## Paleta (`palette.ase`)

Tokens definidos en `app/globals.css` y `tailwind.config.ts`:

| Token | Uso | Hex base |
| :--- | :--- | :--- |
| `sage.mist` | Bordes / superficies claras | `#DADDD8` |
| `sage.soft` | Acentos suaves | `#C7D59F` |
| `sage.lime` | Primario en modo oscuro | `#B7CE63` |
| `sage.moss` | Positivo / detalles | `#8FB339` |
| `sage.forest` | Primario en modo claro / ícono PWA | `#4B5842` |

- **Modo claro**: fondo `#F5F6F4`, cards `#FFFFFF`, primario `#4B5842` (texto blanco), positivo `#4E6E16`, negativo `#B84232`.
- **Modo oscuro**: fondo `#121611`, cards `#1A2018`, primario `#B7CE63` (texto `#151B12`), positivo `#B7CE63`, negativo `#E57A6B`.
- Tipografía: `Noto Sans` con `tabular-nums` obligatorio en montos, saldos y fechas.

## Componentes e i18n

- **shadcn/ui**: configurado en `components.json` con primitivos en `components/ui/`.
- **Fechas (`components/ui/date-picker.tsx`)**: reemplaza `<input type="date">` y `<input type="datetime-local">` nativos para respetar la i18n del usuario (`DD/MM/AAAA` y semana lunes-domingo en Argentina aunque Chrome esté configurado en `en-US`).
- **Home `/app`**: cuando hay viajes en curso, el CTA principal en el tope es **`+ Cargar gasto`** (enlace directo con `?nuevo=1` si hay 1 viaje activo, o `Popover` si hay varios). Al crear un viaje se muestra toast de éxito y se abre automáticamente el modal de invitación (`?invitar=1`). Si el usuario aún no tiene un perfil de cobro, `/app` y los viajes activos muestran un aviso con acceso directo para crearlo.

## Regla de `/unslop-ui --surface`

Toda pantalla nueva o editada (especialmente la landing `app/page.tsx`) debe pasar `count_tells.py --surface` con **0 tells reales**:
- Sin eyebrows en mayúsculas sobre títulos (U1).
- Sin numeración decorativa `01 //` (U2).
- Sin subtítulos redundantes ni botsplaining (U3, U4).
- Sin badges o status dots sin estado real (U9, U10).
- Sin íconos en cuadrados tintados (U11).
- Sin gradientes ni glows (U17), sin `font-extrabold`/`font-black` (U19), sin `transition-all` (U20), sin em dashes (unslop 13).

## Política obligatoria: sincronización de la landing

Cada vez que se agregue, cambie o elimine una funcionalidad visible para el usuario en `gastos`:
1. Actualizar `app/page.tsx` (y `app/_components/landing-preview.tsx` si corresponde) en el **mismo PR** para que la home pública refleje siempre las últimas capacidades reales.
2. Mantener el copy de la landing pública escrito para viajeros en español cotidiano (`es-AR`), enfocado en qué hace la app y sin jerga técnica de implementación (evitar `DolarAPI`, `IndexedDB`, `PWA`, `semi-optimista`, `CSV`, `grafo`, rutas internas o números de versión).
3. Actualizar los archivos de `docs/` afectados.
4. Verificar con `python C:\Users\ezequ\.agents\skills\unslop-ui\scripts\count_tells.py --surface app/page.tsx app/_components/landing-preview.tsx`.
5. Los usuarios autenticados siguen redirigiendo a `/app`; la landing se puede inspeccionar en cualquier momento en `/?landing=1`.
