# Prototipo 3 · PDF con WeasyPrint (E0, riesgo «PDF lento o pesado con muchas fotos»)

**Código desechable. Solo datos ficticios.** Genera un «Informe de intervención» A4 con 0, 12, 20 y 40
fotos y mide tiempo, páginas, tamaño, memoria y fuentes embebidas. Se borra o archiva al cerrar E0.
Proyecto uv aparte (`pyproject.toml` y `uv.lock` propios), fuera del workspace de pnpm y del CI,
como `prototypes/pwa-offline`.

## Cómo ejecutarlo

Todo corre dentro de un contenedor; no hace falta Python, uv ni librerías de sistema en el host.
Desde `prototypes/pdf-weasyprint`:

```bash
# 1. Construye la imagen: python:3.14-slim-trixie + Pango/HarfBuzz + uv 0.13.6 + uv sync --frozen.
#    APP_UID hace que el usuario del contenedor coincida con el tuyo y pueda escribir en out/.
docker build --build-arg APP_UID=$(id -u) -t aeris-proto-pdf .

# 2. Crea la carpeta de salida (PDF, fotos de prueba y resultados).
mkdir -p out

# 3. Ejecuta los tres casos. Cada opción de esta línea, de una en una:
#    --rm                           borra el contenedor al terminar
#    --network none                 sin red: demuestra que la generación no la usa
#    --read-only --tmpfs /tmp       sistema de ficheros de solo lectura; /tmp en memoria (caché de fuentes)
#    --cap-drop ALL                 sin capacidades de Linux
#    --security-opt no-new-privileges   sin escalado de privilegios
#    -v "$PWD/out:/app/out"         única carpeta con escritura (el usuario es `aeris`, no root)
docker run --rm --network none --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges -v "$PWD/out:/app/out" aeris-proto-pdf
```

Salida: `out/informe-00-fotos.pdf`, `informe-20-fotos.pdf`, `informe-40-fotos.pdf`, `results.md` y
`results.json`. Las fotos de prueba se generan la primera vez en `out/photos/` (sintéticas, 1600 px
de lado largo, ~300 KB; no hay imágenes reales). `out/` no entra en Git.

Variables de entorno opcionales (`-e NOMBRE=valor` en `docker run`): `PDF_PHOTO_COUNTS` (por defecto
`0,12,20,40`), `PDF_REPEATS` (repeticiones por caso, `2`), `PDF_TARGET_SECONDS` (`30`),
`PDF_TARGET_PHOTOS` (`20`), `PDF_PHOTO_TARGET_KB` (`300`), `PDF_PHOTO_LONG_SIDE` (`1600`),
`PDF_OUT_DIR` y `PROTO_ROOT`.

## Enviar el PDF por correo (Mailpit)

`src/send_pdf.py` envía por SMTP (`smtplib`, sin SDK de proveedor) el PDF de 20 fotos como adjunto.
Lee la configuración solo del entorno: `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `EMAIL_FROM` y
`EMAIL_TO` son obligatorias (si falta alguna, termina con un mensaje claro); `SMTP_USER` y
`SMTP_PASSWORD` son opcionales (con las dos se hace login); `PDF_SEND_FILE` cambia el PDF.
`SMTP_TLS=true` usa STARTTLS (puerto 587); el SSL implícito (465) no está soportado.

```bash
# 1. Mailpit en marcha (desde ~/aeris; solo ese servicio, no recrea postgres ni garage).
docker compose --env-file .env -f infra/docker-compose.yml up -d mailpit

# 2. Desde prototypes/pdf-weasyprint, con el PDF de 20 fotos ya generado (run_cases.py) y la
#    imagen reconstruida (docker build ...). Opciones nuevas respecto al caso anterior:
#    --network aeris_default   se une solo a la red de Compose donde está Mailpit (no usa el host)
#    -v ...:ro                 la carpeta out/ en solo lectura (el script solo lee el PDF)
#    -e ...                    configuración por entorno, con los valores locales de .env.example
docker run --rm --network aeris_default --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges -v "$PWD/out:/app/out:ro" \
  -e SMTP_HOST=mailpit -e SMTP_PORT=1025 -e SMTP_TLS=false \
  -e SMTP_USER=dev-user -e SMTP_PASSWORD=dev-only-smtp-password \
  -e EMAIL_FROM=aeris@example.test -e EMAIL_TO=destino@example.test \
  aeris-proto-pdf python src/send_pdf.py
```

Dentro del contenedor el host es `SMTP_HOST=mailpit` y el puerto el interno, 1025. Desde el host
(sin contenedor) sería `SMTP_HOST=127.0.0.1` y `SMTP_PORT=1025` (el de `MAILPIT_SMTP_PORT`). El
correo se ve en `http://127.0.0.1:8025`. No se pasa el `.env` entero al contenedor, para no
exponerle credenciales que no necesita.

**Resultado (2/11/2026):** el correo con el PDF de 20 fotos (6.030 KB) llegó a Mailpit con 1 adjunto
y el SHA-256 del adjunto descargado de la API de Mailpit coincide con el del archivo enviado. El
mensaje completo pesa 8,45 MB, porque el adjunto viaja en base64 (~+37 %): un PDF de 6 MB cuenta
como ~8,2 MB frente al límite del servidor de correo. Con 40 fotos (12 MB) serían ~16,5 MB.

## Qué hay

| Ruta | Contenido |
|---|---|
| `Dockerfile`, `pyproject.toml`, `uv.lock` | Imagen y dependencias fijadas (WeasyPrint 70.0, Jinja2 3.1.6, pypdf 6.21.4) |
| `templates/informe.html.j2`, `informe.css.j2` | Plantilla del informe (Jinja2 con `autoescape` activado, también en el CSS) |
| `assets/labels.es.json` | Textos visibles, fuera de la plantilla |
| `assets/tokens.json` | **Copia** de `packages/tokens/tokens.json` (la imagen solo ve esta carpeta). Si cambian los tokens, hay que recopiarla |
| `assets/logo-a.svg` | Logo A, decodificado sin modificar de `LOGOS.a` en `docs/referencia/Aeris_prototipo_pantallas_v10.html` (línea 1922). Sin referencias externas: solo `xmlns` de W3C, sin `href`, `url()`, `<image>`, `<script>` ni `<style>` |
| `fonts/` | Montserrat e Inter variables (OFL), con `OFL-Montserrat.txt` y `OFL-Inter.txt` |
| `src/fetcher.py` | `url_fetcher` restringido |
| `src/send_pdf.py` | Envío del PDF por SMTP (ver arriba) |
| `src/render.py`, `generate.py`, `run_cases.py` | Render, medición de un caso (proceso aparte) y orquestación |

El informe lleva cabecera con logo, cliente, instalación y equipo, tabla de mediciones, checklist,
observaciones largas (≈2 páginas), firma PNG ficticia, fotos en rejilla de 2 columnas con pie
(descripción y SHA-256 abreviado), «Página X de Y» y el hash del parte (ficticio) en el pie.
Los colores salen de `tokens.json` (tema claro). Los datos incluyen `<`, `&` y un `<script>` de
prueba para comprobar que salen escapados.

## Seguridad

- `LocalOnlyFetcher` (`src/fetcher.py`) solo deja pasar `file://` dentro de la carpeta del prototipo
  (resuelve enlaces simbólicos y `..`), con `allowed_protocols=("file",)` y sin redirecciones. Todo
  lo demás lanza `FatalURLFetchingError` y detiene el render. Al empezar, `run_cases.py` comprueba que
  rechaza `http`, `https`, `ftp`, `data:`, `/etc/passwd`, un escape con `..` y `file://` con host.
- El contenedor se ejecuta sin red, sin root (`USER aeris`), con raíz de solo lectura y sin
  capacidades. `run_cases.py` informa de si hay salida a Internet.

## Hallazgos técnicos

- **Python 3.14 funciona.** WeasyPrint 70.0 (8/9/2026) declara soporte 3.14 y la imagen usa 3.14.10.
- **Sin `font_config`, WeasyPrint ignora las `@font-face`** y cae en DejaVu sin avisar. Primer
  resultado de la sesión: todo en DejaVu y tiempos engañosos. Hay que pasar un `FontConfiguration`
  a `CSS(...)` y a `render(...)`. Comprobación: `pdffonts` y `pypdf` muestran las fuentes reales.
- **WeasyPrint 70 no admite rangos** (`font-weight: 100 900`) **ni `font-variation-settings`** en
  `@font-face`. Se declara una regla por peso (Montserrat 600/700, Inter 400/600) sobre el mismo
  archivo variable. Fontconfig elige la instancia nombrada y el PDF embebe subconjuntos estáticos
  (`Montserrat-Semi-Bold`, `Montserrat-Bold`, `Inter`, `Inter-Semi-Bold`). **No ha hecho falta
  instanciar estáticos con `fonttools`.** Un `<strong>` en Inter cae a 600 (no hay 700 declarado).
- Las fotos JPEG se incrustan sin recodificar: el PDF pesa ≈ el total de las fotos (≈300 KB cada una).
  `optimize_images` de WeasyPrint no se ha probado.
- Fuentes descargadas de `github.com/google/fonts` (rama `main`, `ofl/`), SHA-256:

| Archivo | SHA-256 |
|---|---|
| `Montserrat[wght].ttf` | `0f7b311b2f3279e4eef9b2f968bcdbab6e28f4daeb1f049f4f278a902bcd82f7` |
| `Inter[opsz,wght].ttf` | `29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031` |
| `OFL-Montserrat.txt` | `8b7141c03fa4f8d44e6345d5d4931709290f0f67875e452e95ac1fd3a027802e` |
| `OFL-Inter.txt` | `5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57` |

## Resultados para el ADR de PDF

Ejecución del 2/11/2026 con la orden de arriba (casos de la ficha T11: 0, 12, 20 y 40 fotos). Host: WSL2 con 24 CPU lógicas, sin límite de CPU ni
de memoria en el contenedor. «1.ª vez» incluye la caché de fuentes vacía; «Repetida» es la mejor de
las siguientes en el mismo proceso. La memoria es el pico del proceso (`ru_maxrss`).

| Fotos | Páginas | PDF (KB) | 1.ª vez (s) | Repetida (s) | Maquetación (s) | Escritura (s) | Memoria máx. (MB) | Fuentes embebidas |
|---|---|---|---|---|---|---|---|---|
| 0 | 4 | 78 | 0,82 | 0,55 | 0,24 | 0,31 | 105 | 4/4 |
| 12 | 7 | 3.644 | 0,91 | 0,83 | 0,42 | 0,40 | 106 | 4/4 |
| 20 | 9 | 6.030 | 1,08 | 0,83 | 0,53 | 0,29 | 107 | 4/4 |
| 40 | 12 | 11.985 | 1,33 | 1,17 | 0,86 | 0,32 | 111 | 4/4 |

- **Objetivo (20 fotos en menos de 30 s): cumple con mucho margen** (1,08 s). Con 12 fotos, el caso
  de la ficha T11, 0,91 s.
- Las ejecuciones anteriores con las fuentes ya correctas dieron entre 0,90 y 1,08 s (20 fotos) y
  entre 1,26 y 1,46 s (40 fotos): la variación entre ejecuciones es de unas décimas de segundo y no
  cambia la conclusión.
- **El riesgo real es el peso, no el tiempo:** ≈300 KB por foto, 6 MB con 20 fotos y 12 MB con 40.
  Un informe de 40 fotos puede rozar el límite de adjuntos de algunos correos (10–25 MB según el
  servidor). Para el ADR: decidir un tope de fotos por informe, un enlace de descarga en lugar de
  adjunto, o una versión reducida del PDF para el email.
- La memoria casi no crece con las fotos (105 → 111 MB).

### Límites de esta medición

- **Fotos sintéticas** (manchas, figuras y grano) ajustadas a ~300 KB; fotos reales de cámara,
  con otra textura, pueden comportarse algo distinto, aunque el tamaño por foto es el mismo.
- **Máquina de desarrollo con 24 CPU.** En el hosting de producción (coste cero, pocas CPU) los
  tiempos pueden ser varias veces mayores; no se ha medido con límites de CPU (`--cpus`).
- **Un solo informe a la vez.** No se ha probado concurrencia ni informes seguidos en producción.
- **Generación en segundo plano sin bloquear la API:** no se prueba aquí; se traslada a E6 (decisión
  de la fundadora del 2/11/2026), porque requiere integrarlo en la API real.
- No se ha probado `optimize_images` ni PDF/A. El envío por email solo se ha probado contra Mailpit
  (sin TLS), no contra un proveedor real.
- Plantilla de prototipo: no es la plantilla final del Manual de marca ni incluye el informe real.
