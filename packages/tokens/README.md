# @aeris/tokens

Colores, radios y tamaños de texto del Manual de marca Aeris v1.3 como tokens compartidos, con
tema claro y oscuro. Paquete privado, sin dependencias.

## Archivos

| Archivo | Para qué |
| --- | --- |
| `tokens.json` | Fuente de los valores |
| `tokens.css` | `:root` (claro), oscuro por `prefers-color-scheme` y por `data-theme="dark"`, y bloque `@theme inline` de Tailwind 4 |
| `preview.html` | Muestras estáticas (sin Next ni Tailwind) |
| `scripts/contrast.mjs` | Tabla de contraste WCAG 2.2 AA |
| `test/` | Pruebas con `node:test` |

`tokens.css` se mantiene a mano; `test/tokens.test.mjs` falla si deja de coincidir con
`tokens.json`.

## Uso

Desde una app con Tailwind 4: `@import "tailwindcss"; @import "@aeris/tokens/tokens.css";`
(`apps/web` ya lo usa así desde el workspace). Utilidades: `bg-surface`, `bg-surface-raised`,
`text-ink`, `text-ink-muted`, `border-line`, `border-border-control`, `text-link`, `bg-action`,
`text-on-action`, `ring-focus-ring`, `bg-estado-ok-fondo text-estado-ok`, `rounded-md`,
`text-body`, etc.

### Tema

- Por defecto sigue al sistema (`prefers-color-scheme`).
- `<html data-theme="light">` fuerza el claro; `data-theme="dark"` fuerza el oscuro.
- Cómo se guarda la elección del usuario no es cometido de este paquete. `apps/web` la guarda en la
  cookie `aeris_theme`.

### Tipografías

`--font-titulos` (Montserrat) y `--font-texto` (Inter) **no se definen aquí**: cada app las rellena,
normalmente con la opción `variable` de `next/font`. Las utilidades `font-heading`, `font-body` y
`font-sans` las leen y, si no existen, usan la pila de reserva del sistema.

Este paquete no carga fuentes: `preview.html` y los valores de reserva usan fuentes del sistema, y
no hay llamadas a Google Fonts. `apps/web` rellena las variables con `next/font` y las autoaloja
(se descargan al compilar, sin llamadas a Google al ejecutar).

### Naranja

`--brand-naranja` existe solo por el logo. No está en `@theme`, así que no hay utilidad de
Tailwind. `test/naranja.test.mjs` falla si `brand-naranja` o `#F97316` aparecen en cualquier
archivo de `apps/` o `packages/` fuera de este paquete (`tokens.css`, `tokens.json`, este README y
`test/`).

### Excepción en el tema oscuro

Aprobada por la fundadora el 28/11/2026: `surface` oscuro es **#0F172A** y `line` oscuro es
**#475569**. Es una excepción a «un solo oscuro: `carbon`» y «no uses otros azules» del Manual de
marca v1.3. `carbon` (#1E293B) se mantiene en el menú lateral del panel (con `--sidebar-border`
#334155), en la tarjeta del login en oscuro (el logo B lleva ese fondo incrustado) y en
`on-action`. `surface-raised` sigue en #273449. El tema claro no cambia.

## Comandos

```bash
cd ~/aeris
pnpm --filter @aeris/tokens test        # o: node --test "test/*.test.mjs" dentro de packages/tokens
pnpm --filter @aeris/tokens contrast    # o: node scripts/contrast.mjs   (--md para tabla Markdown)
```

Para ver las muestras, abre `packages/tokens/preview.html` en el navegador y usa el selector
Claro / Oscuro / Sistema.

## Contraste WCAG 2.2 AA

Generada con `node scripts/contrast.mjs --md`. Texto: 4,5:1; foco y bordes de control: 3:1.
Resultado: 32 pares, ninguno falla. Confirma los datos del Manual: `ink`/`surface` 13,98:1;
`brand-cian` sobre `hielo` 3,91:1; `carbon` sobre `brand-naranja` 5,22:1.

| Tema | Par | Uso | Colores | Mínimo | Ratio | AA |
| --- | --- | --- | --- | --- | --- | --- |
| Claro | `ink` / `surface` | Texto corrido | #1E293B sobre #F8FAFC | 4,50:1 | 13,98:1 | Cumple |
| Claro | `ink` / `surface-raised` | Texto en tarjeta | #1E293B sobre #FFFFFF | 4,50:1 | 14,62:1 | Cumple |
| Claro | `ink-muted` / `surface` | Texto secundario | #475569 sobre #F8FAFC | 4,50:1 | 7,24:1 | Cumple |
| Claro | `ink-muted` / `surface-raised` | Texto secundario en tarjeta | #475569 sobre #FFFFFF | 4,50:1 | 7,57:1 | Cumple |
| Claro | `link` / `surface` | Enlace | #0369A1 sobre #F8FAFC | 4,50:1 | 5,67:1 | Cumple |
| Claro | `link` / `surface-raised` | Enlace en tarjeta | #0369A1 sobre #FFFFFF | 4,50:1 | 5,93:1 | Cumple |
| Claro | `on-action` / `action` | Texto de botón principal | #FFFFFF sobre #0369A1 | 4,50:1 | 5,93:1 | Cumple |
| Claro | `estado-ok` / `estado-ok-fondo` | Etiqueta OK | #047857 sobre #D1FAE5 | 4,50:1 | 4,83:1 | Cumple |
| Claro | `estado-aviso` / `estado-aviso-fondo` | Etiqueta aviso | #92400E sobre #FEF3C7 | 4,50:1 | 6,36:1 | Cumple |
| Claro | `estado-alerta` / `estado-alerta-fondo` | Etiqueta alerta | #B91C1C sobre #FEE2E2 | 4,50:1 | 5,29:1 | Cumple |
| Claro | `estado-info` / `estado-info-fondo` | Etiqueta info | #0369A1 sobre #E0F2FE | 4,50:1 | 5,17:1 | Cumple |
| Claro | `estado-neutro` / `estado-neutro-fondo` | Etiqueta neutro | #475569 sobre #F1F5F9 | 4,50:1 | 6,91:1 | Cumple |
| Claro | `focus-ring` / `surface` | Anillo de foco (no texto) | #0369A1 sobre #F8FAFC | 3,00:1 | 5,67:1 | Cumple |
| Claro | `focus-ring` / `surface-raised` | Anillo de foco en tarjeta (no texto) | #0369A1 sobre #FFFFFF | 3,00:1 | 5,93:1 | Cumple |
| Claro | `border-control` / `surface` | Borde de control (no texto) | #64748B sobre #F8FAFC | 3,00:1 | 4,54:1 | Cumple |
| Claro | `border-control` / `surface-raised` | Borde de control en tarjeta (no texto) | #64748B sobre #FFFFFF | 3,00:1 | 4,75:1 | Cumple |
| Oscuro | `ink` / `surface` | Texto corrido | #F8FAFC sobre #0F172A | 4,50:1 | 17,06:1 | Cumple |
| Oscuro | `ink` / `surface-raised` | Texto en tarjeta | #F8FAFC sobre #273449 | 4,50:1 | 11,99:1 | Cumple |
| Oscuro | `ink-muted` / `surface` | Texto secundario | #CBD5E1 sobre #0F172A | 4,50:1 | 12,02:1 | Cumple |
| Oscuro | `ink-muted` / `surface-raised` | Texto secundario en tarjeta | #CBD5E1 sobre #273449 | 4,50:1 | 8,45:1 | Cumple |
| Oscuro | `link` / `surface` | Enlace | #38BDF8 sobre #0F172A | 4,50:1 | 8,33:1 | Cumple |
| Oscuro | `link` / `surface-raised` | Enlace en tarjeta | #38BDF8 sobre #273449 | 4,50:1 | 5,85:1 | Cumple |
| Oscuro | `on-action` / `action` | Texto de botón principal | #1E293B sobre #38BDF8 | 4,50:1 | 6,82:1 | Cumple |
| Oscuro | `estado-ok` / `estado-ok-fondo` | Etiqueta OK | #6EE7B7 sobre #064E3B | 4,50:1 | 6,37:1 | Cumple |
| Oscuro | `estado-aviso` / `estado-aviso-fondo` | Etiqueta aviso | #FCD34D sobre #422006 | 4,50:1 | 10,10:1 | Cumple |
| Oscuro | `estado-alerta` / `estado-alerta-fondo` | Etiqueta alerta | #FCA5A5 sobre #450A0A | 4,50:1 | 8,50:1 | Cumple |
| Oscuro | `estado-info` / `estado-info-fondo` | Etiqueta info | #7DD3FC sobre #0C2A3D | 4,50:1 | 8,90:1 | Cumple |
| Oscuro | `estado-neutro` / `estado-neutro-fondo` | Etiqueta neutro | #CBD5E1 sobre #334155 | 4,50:1 | 6,97:1 | Cumple |
| Oscuro | `focus-ring` / `surface` | Anillo de foco (no texto) | #38BDF8 sobre #0F172A | 3,00:1 | 8,33:1 | Cumple |
| Oscuro | `focus-ring` / `surface-raised` | Anillo de foco en tarjeta (no texto) | #38BDF8 sobre #273449 | 3,00:1 | 5,85:1 | Cumple |
| Oscuro | `border-control` / `surface` | Borde de control (no texto) | #94A3B8 sobre #0F172A | 3,00:1 | 6,96:1 | Cumple |
| Oscuro | `border-control` / `surface-raised` | Borde de control en tarjeta (no texto) | #94A3B8 sobre #273449 | 3,00:1 | 4,89:1 | Cumple |

## Diferencias Manual v1.3 / prototipo v10

El Manual v1.3 define los HEX de marca (sección 3) y nombra los tokens de interfaz, pero solo da
valor a unos pocos. Para el resto se usa **provisionalmente el valor del prototipo v10**
(`:root`, líneas 12-56), a la espera de que la fundadora decida.

1. **Marca:** los 8 HEX coinciden entre Manual y prototipo. El prototipo los cita como Manual v1.2.
2. **Valores solo en el prototipo** (el Manual nombra el token pero no da el HEX), tomados del
   prototipo:
   - Tema claro: `surface` (#F8FAFC, el Manual dice «`hielo` en claro»), `ink` (#1E293B,
     «`carbon`»), `surface-raised` (#FFFFFF), `ink-muted` (#475569), `line` (#E2E8F0),
     `border-control` (#64748B), `link`, `action` y `focus-ring` (#0369A1), `on-action` (#FFFFFF).
   - Tema oscuro: `ink` (#F8FAFC), `ink-muted` (#CBD5E1), `border-control` (#94A3B8), `link`,
     `action` y `focus-ring` (#38BDF8), `on-action` (#1E293B). `surface` y `line` ya no son los
     del prototipo (ver «Excepción en el tema oscuro»).
     Coinciden con el Manual: `surface-raised` oscuro #273449 y que los enlaces y botones sobre
     oscuro usan `cian-claro`.
   - `estado-ok`, `-aviso`, `-alerta`, `-info`, `-neutro` y sus `-fondo`, en ambos temas. El Manual
     solo da la relación (Alta `alerta`, Media `aviso`, Leve `info`, OK `ok`, No aplica `neutro`).
   - Radios: el Manual cita `radius-md` (controles) y `radius-lg` (tarjetas) sin valor. Se usan
     6 / 10 / 14 / 999 px del prototipo; `radius-sm` y `radius-pill` solo existen en el prototipo.
3. **Nombres:** el prototipo usa `--ink-c` y `--line-c` (por colisiones con sus alias). Aquí se usan
   los del Manual: `ink` y `line`.
4. **Naranja:** el Manual lo llama `brand-naranja` en la paleta y `accent` en la sección Interfaz.
   Se mantiene `brand-naranja` (como el prototipo); no se crea `accent`.
5. **Tipografía:** el Manual da pesos y mínimos (`label`/`caption` 12 px, `body-sm` 14 px, `body`
   16 px, incluidos), pero la escala completa de «tokens de tipo» (`titulo-pantalla`,
   `titulo-app`, `dato`) y `space-*` no tiene valores en los documentos leídos, y no se incluyen.
   Tailwind ya usa pasos de 4 px. El Manual dice cargar las fuentes desde Google Fonts; aquí no
   se carga ninguna en el paquete (la app sí; ver «Tipografías»).
6. **Pilas de reserva:** el prototipo pone `'Montserrat', Inter, …` y `'Inter', system-ui, …`.
   Aquí la reserva no nombra las familias porque las apps rellenan las variables con `next/font`.
