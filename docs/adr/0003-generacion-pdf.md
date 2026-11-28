# ADR 0003 · Generación de PDF y envío por email

- **Estado:** aceptada (con pendientes marcados [PENDIENTE])
- **Fecha:** 2026-11-02

## Contexto

El Informe de intervención es un PDF A4 con cabecera de marca, mediciones, checklist, firma y fotos
(≈300 KB cada una). El riesgo de E0 era que fuese lento o pesado con muchas fotos. El Prototipo 3
(T11, `prototypes/pdf-weasyprint/`) lo midió con 0, 12, 20 y 40 fotos ficticias. El informe se envía
al cliente por email. Restricciones: CLAUDE.md §4 (WeasyPrint + Jinja2, en segundo plano) y §7 regla
12 (nada de URL, host o credencial en el código; correo por SMTP estándar sin SDK de proveedor).

**V0:** el informe se genera de forma síncrona al aprobar, según el
[ADR 0011](0011-informe-pdf-al-aprobar.md). El segundo plano queda para E6.

## Decisión

- **WeasyPrint con plantillas Jinja2 y `autoescape` activado** (también en el CSS), dentro de un
  contenedor con Pango/HarfBuzz. Versiones del prototipo: WeasyPrint 70.0, Python 3.14.
- **Montserrat e Inter embebidas** con `FontConfiguration`, pasada a `CSS(...)` y a `render(...)`.
  Sin ella WeasyPrint ignora las `@font-face` y cae en DejaVu sin avisar. Se declara una regla por
  peso (Montserrat 600/700, Inter 400/600); no hizo falta instanciar fuentes estáticas.
- **`url_fetcher` limitado a archivos locales** (`file://` dentro de la carpeta permitida, sin
  redirecciones; rechaza `http(s)`, `ftp`, `data:` y escapes con `..`). La generación corre **sin
  red, con raíz de solo lectura, sin capacidades y sin root**.
- **Email por SMTP con `smtplib`**, configurado solo por `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`,
  `SMTP_USER`, `SMTP_PASSWORD` y `EMAIL_FROM`.
- **Mailpit en local** (`127.0.0.1:1025`, bandeja en `:8025`). Proveedor de producción
  **[PENDIENTE]** hasta antes de E8: coste cero, región UE y cambio solo en el `.env` (decisión de la
  fundadora del 2/11/2026).

## Alternativas consideradas

Solo constan en el repo o en CLAUDE.md:

- SDK de un proveedor de correo: excluido por la regla 12 (SMTP estándar, sin SDK).
- Ejecución de trabajos: tabla de trabajos en PostgreSQL o `BackgroundTasks`, con Redis solo si el
  volumen lo justifica (CLAUDE.md §4). Sin elegir; ver pendientes.

No hay en el repo una comparación de otros motores de PDF.

## Resultados medidos

Ejecución del 2/11/2026, WSL2 con 24 CPU lógicas, sin límites de CPU ni memoria. «1.ª vez» incluye la
caché de fuentes vacía; «Repetida» es la mejor de las siguientes. Memoria: pico del proceso.

| Fotos | Páginas | PDF (KB) | 1.ª vez (s) | Repetida (s) | Memoria máx. (MB) | Fuentes embebidas |
|---|---|---|---|---|---|---|
| 0 | 4 | 78 | 0,82 | 0,55 | 105 | 4/4 |
| 12 | 7 | 3.644 | 0,91 | 0,83 | 106 | 4/4 |
| 20 | 9 | 6.030 | 1,08 | 0,83 | 107 | 4/4 |
| 40 | 12 | 11.985 | 1,33 | 1,17 | 111 | 4/4 |

- El objetivo (20 fotos en menos de 30 s) se cumple con mucho margen.
- Envío contra Mailpit: el PDF de 20 fotos llegó con 1 adjunto y el SHA-256 coincide. El mensaje
  pesa 8,45 MB por el base64 (~+37 %).
- Las fotos JPEG se incrustan sin recodificar, así que el PDF pesa ≈ el total de las fotos.

## Consecuencias

- **Mejora:** el tiempo y la memoria no son un problema en la prueba; las tipografías de marca salen
  embebidas; la generación no necesita red y el motor queda aislado.
- **Se complica:** el riesgo real es el peso del PDF, no el tiempo. Hay que fijar `FontConfiguration`
  y una regla `@font-face` por peso (WeasyPrint 70 no admite rangos ni `font-variation-settings`).
- **Límites de la medición:** fotos sintéticas; un solo informe a la vez, sin concurrencia; sin
  `optimize_images` ni PDF/A; envío solo contra Mailpit y sin TLS; plantilla de prototipo, no la
  final del Manual de marca.

## Pendientes

- **[PENDIENTE] Peso del informe.** 6 MB con 20 fotos y 12 MB con 40; con el base64 del email, ~16,5
  MB (+37 %). Opciones para E6, sin elegir: fotos reducidas solo para el PDF, enlace de descarga en
  lugar de adjunto, o tope de fotos por informe.
- **[PENDIENTE] Generación en segundo plano** sin bloquear la API (trasladada a E6; requiere la API
  real). En V0 es síncrona (ADR 0011).
- **[PENDIENTE] Un objeto de foto borrado en Garage bloquea la aprobación.** Al generar el informe
  se leen todas las fotos de la OT; si falta un objeto, `approve` da 503 `storage_unavailable`, la
  OT no cambia y reintentar no lo arregla. Es distinto de una foto con los bytes alterados, que sale
  como «Imagen no disponible» y no impide aprobar. Posible salida, **no probada**: pedir una
  subsanación con el bloque `photos` para que el técnico borre esa foto y suba otra; el informe
  llevaría el aviso de cambios tras la firma.
- **[PENDIENTE] Escanear la imagen Docker** de la API, que incluye las librerías de sistema de
  WeasyPrint (Pango y HarfBuzz). El CI no tiene ningún paso de escaneo de imágenes.
- **[PENDIENTE] Tiempos en el servidor real.** Los de arriba son de una máquina de 24 CPU; no se ha
  medido con límites de CPU.
- **[PENDIENTE] SMTP con TLS y proveedor real**, sin probar; SPF, DKIM y DMARC con dominio propio.
- **[PENDIENTE] Prueba de recepción en Gmail y Outlook** (E6).
