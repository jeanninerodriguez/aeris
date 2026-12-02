# Aeris

**Estado: V0 funcional · desarrollo en pausa.** Proyecto de portafolio.

> **In English.** Aeris is a web application for small air conditioning maintenance companies in
> Spain (3 to 20 technicians). It replaces paper job sheets, WhatsApp and spreadsheets.
> The office assigns a job, the technician completes it on a phone (checklist, readings, photos and
> the customer's signature), and a manager approves it. Approval produces a PDF report.
> Several companies can use it, and each one only sees its own data.
> Version V0 works on a local machine with made-up data. It needs a connection and is not in
> production. Development is currently paused. The rest of this page is in Spanish.\
> Product design and development: [Jeannine Rodríguez García](https://www.linkedin.com/in/jeanninerodriguez). Field validation: an experienced HVAC technician. © 2026 Jeannine Rodríguez García. All rights reserved.
>
> **How I worked with AI**
>
> - I built it with Claude Code and three subagents: `frontend-dev`, `backend-dev` and
>   `db-security`.
> - I direct, review, decide, make the commits and test by hand on devices.
> - In code with logic, tests come first.
> - There is a weekly read-only security review.
> - Field validation is with an experienced HVAC technician.
>
> More detail in the [case study](docs/portafolio/case-study.md).
>
> **Project website** (simulated launch, in Spanish): https://aerisapp.lovable.app/es

## Qué es Aeris

Aeris es un software como servicio (SaaS) para pymes españolas de mantenimiento de climatización
(HVAC) con entre 3 y 20 técnicos.

**El problema:** en muchas de estas empresas, la información de un trabajo se reparte entre partes
en papel, mensajes de WhatsApp y hojas de Excel. Cuesta saber qué se hizo, quién lo hizo y cuándo,
y preparar el informe para el cliente lleva trabajo a mano.

**La propuesta:** gestionar cada intervención en un solo sitio, desde la oficina hasta el móvil del
técnico, y terminar con un parte firmado, documentado y trazable. Tiene dos caras: una pantalla
móvil para el técnico y un panel web para el gerente.

## Qué hace V0

Cada trabajo es una **OT** (orden de trabajo) y sigue este recorrido:

| Paso | Quién | Qué ocurre |
|---|---|---|
| 1. OT | Gerente | Crea la OT sobre un cliente, una instalación y sus equipos, y la asigna con fecha |
| 2. Móvil | Técnico | Ve sus OT en el móvil e inicia la intervención |
| 3. Checklist y mediciones | Técnico | Responde la revisión y anota las mediciones |
| 4. Fotos | Técnico | Añade las fotos del trabajo |
| 5. Firma | Cliente | Firma en el móvil del técnico. El servidor sella los datos del parte con una huella SHA-256, que permite detectar si algo ha cambiado |
| 6. Aprobación | Gerente | Revisa el parte y lo aprueba o pide una corrección |
| 7. Informe | Aeris | Al aprobar, genera el Informe de intervención en PDF |

Es **multiempresa**: varias empresas comparten la aplicación y cada una ve solo sus datos.
La interfaz está en español e inglés.

La firma es una firma electrónica simple. Su valor legal está pendiente de revisión por un abogado
(ver [ADR 0009](docs/adr/0009-firma-del-cliente.md)).

### Lo que V0 todavía no hace

- **No funciona sin conexión.** El modo offline se probó en un
  [prototipo aparte](prototypes/pwa-offline/README.md), en Android y en iPad y contra un servidor
  simulado: la cola de envío se conservó tras un cierre forzado sin red, se envió al recuperar la
  conexión y no hubo duplicados. En la aplicación queda para una etapa posterior.
- No gestiona usuarios desde la aplicación: se crean con scripts de desarrollo.
- Solo tiene una plantilla de checklist: preventivo de split (equipos de pared y cassette).
- No gestiona refrigerante ni gases fluorados.
- No envía el informe por email.
- No está desplegada en producción. **Usa solo datos ficticios o propios**: la revisión de
  protección de datos (RGPD) está pendiente.

## Capturas

Capturas en inglés: `docs/portafolio/capturas/en-*.png`.

### Oficina

**Inicio de sesión**

![Pantalla de inicio de sesión](docs/portafolio/capturas/01-login.png)

**Panel del gerente**

![Panel del gerente](docs/portafolio/capturas/02-dashboard.png)

**Lista de OT**

![Lista de OT](docs/portafolio/capturas/03-lista-ot.png)

**Detalle de una OT**

![Detalle de una OT](docs/portafolio/capturas/04-detalle-ot.png)

### Informe de intervención

**Primera página**

![Informe de intervención, página 1](docs/portafolio/capturas/05-informe-p1.png)

**Fotos y conformidad firmada**

![Informe de intervención: fotos y conformidad firmada](docs/portafolio/capturas/05-informe-p3.png)

### Móvil del técnico

<table>
  <tr>
    <th width="33%">Mis OT</th>
    <th width="33%">Checklist</th>
    <th width="33%">Firma</th>
  </tr>
  <tr>
    <td valign="top"><img src="docs/portafolio/capturas/08-movil-mis-ot.png" alt="Mis OT en el móvil"></td>
    <td valign="top"><img src="docs/portafolio/capturas/09-movil-checklist.png" alt="Checklist en el móvil"></td>
    <td valign="top"><img src="docs/portafolio/capturas/10-movil-firma.png" alt="Firma en el móvil"></td>
  </tr>
</table>

## Stack y arquitectura

| Parte | Tecnología |
|---|---|
| Web (gerente y técnico) | Next.js, React, TypeScript, Tailwind, TanStack Query, next-intl |
| API | Python, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Base de datos | PostgreSQL con Row-Level Security (RLS) |
| Fotos y PDF | Almacenamiento compatible con S3 (Garage en local); WeasyPrint para el PDF |
| Tests y CI | pytest y testcontainers; `node --test`, Vitest, Testing Library y MSW; GitHub Actions |

Es un monolito modular en un único repositorio: una web, una API y una base de datos. Solo el módulo
de OT cambia el estado de una OT, y cada cambio se pide como una acción (asignar, iniciar, enviar,
aprobar o pedir corrección). Los tipos que usa la web se generan a partir del contrato de la API.

Las decisiones técnicas están explicadas en los [ADR](docs/adr/README.md). Algunos describen
también partes previstas que V0 no incluye. Los principales:

- [Aislamiento entre empresas con RLS](docs/adr/0001-aislamiento-rls.md)
- [Sincronización offline](docs/adr/0002-sincronizacion-offline.md) (prototipo)
- [Autenticación](docs/adr/0004-autenticacion.md)
- [Firma del cliente](docs/adr/0009-firma-del-cliente.md)
- [Fotos de la OT](docs/adr/0010-fotos-de-la-ot.md)
- [Informe en PDF al aprobar](docs/adr/0011-informe-pdf-al-aprobar.md)

| Ruta | Contenido |
|---|---|
| [`apps/api`](apps/api/README.md) | API |
| [`apps/web`](apps/web/README.md) | Pantallas del técnico y panel del gerente |
| [`apps/site`](apps/site/README.md) | Web comercial (proyecto aparte; solo la carpeta reservada) |
| [`packages/tokens`](packages/tokens/README.md) | Colores y tipografías de la marca |
| [`packages/api-client`](packages/api-client/README.md) | Cliente generado desde el contrato de la API |
| [`infra`](infra/README.md) | Entorno local con Docker |
| [`prototypes`](prototypes/README.md) | Prototipos de pruebas, fuera de la aplicación |
| [`docs`](docs) | Plan, decisiones y documentos de referencia |

## Seguridad

- **Separación por empresa (RLS):** la propia base de datos filtra las filas de cada empresa. La API
  toma la empresa de la sesión, no de lo que envíe el navegador, y se conecta con un rol que no
  puede saltarse ese filtro. Hay tests de aislamiento.
- **Sesión opaca:** la cookie lleva un código aleatorio sin datos del usuario, y la base de datos
  guarda solo su huella. La cookie de sesión es `httpOnly`, `Secure` y `SameSite=Lax`.
- **CSRF:** las peticiones con sesión que modifican datos exigen un segundo token.
- **Contraseñas:** se guardan con Argon2id. La cuenta se bloquea 15 minutos tras 5 intentos
  fallidos.
- **Auditoría:** el rol de la API puede añadir y leer registros de auditoría, pero no modificarlos
  ni borrarlos.
- **Protección de las semillas (M4):** los scripts que crean datos de ejemplo solo admiten una base
  de datos local y rechazan contraseñas vacías o con el valor de ejemplo.
- **Secretos:** un análisis con gitleaks 8.28.0 del historial local, el 29/11/2026, terminó sin
  hallazgos. Un falso positivo de un test está excluido y explicado en
  [`.gitleaksignore`](.gitleaksignore).

Esto describe medidas técnicas del código. No es una auditoría de seguridad externa ni una
declaración de cumplimiento legal.

## Calidad

| Parte | Tests | Última ejecución completa |
|---|---|---|
| API (pytest) | 1870 | 30/11/2026: 1869 superados y 1 omitido, que necesita activar la prueba con Garage |
| Web (Vitest y `node --test`) | 1522 | 30/11/2026: 1522 superados (1365 y 157) |

El [CI de GitHub Actions](.github/workflows/ci.yml) se ejecuta en cada push y pull request a
`main`. Revisa el estilo, los tipos y los tests de la web, ejecuta las migraciones y los tests de
la API, y comprueba que el cliente generado está al día.

Formato y estilo de Python:

```bash
cd apps/api && uv run ruff format --check . && uv run ruff check .
```

## Cómo arrancarlo en local

Hay dos caminos. Usan los mismos puertos para la web (3000) y la API (8000), así que **no se
ejecutan a la vez**. Los comandos se lanzan desde la raíz del repositorio.

| Camino | La API y la web se ejecutan | Requisitos |
|---|---|---|
| a) Ver la demo | En contenedores | Docker y uv; para la demo completa, también Pango y HarfBuzz |
| b) Desarrollar | En tu máquina | Docker, uv, Python 3.14, Node 24 con pnpm, Pango y HarfBuzz |

Pango y HarfBuzz son librerías de sistema del generador de PDF (en Ubuntu: `libpango-1.0-0`,
`libpangoft2-1.0-0` y `libharfbuzz-subset0`).

**Antes de cualquiera de los dos**, crea tu `.env`:

```bash
cp -n .env.example .env
```

Sustituye cada `cambia-esto` por un valor propio y deja `AERIS_ENV=local`. Los comentarios de
[`.env.example`](.env.example) explican cómo generar los valores. El `.env` no se sube a Git.

### a) Ver la demo

1. Construye las imágenes, arranca los servicios de apoyo y prepara la base de datos:

   ```bash
   docker compose --env-file .env -f infra/docker-compose.yml --profile stack build
   docker compose --env-file .env -f infra/docker-compose.yml up -d
   infra/scripts/init-storage.sh
   (cd apps/api && uv run python scripts/provision_roles.py)
   docker compose --env-file .env -f infra/docker-compose.yml --profile migrate run --rm migrate
   ```

   La construcción de la web necesita conexión a internet.

2. Arranca el stack completo, que añade la API y la web:

   ```bash
   docker compose --env-file .env -f infra/docker-compose.yml --profile stack up -d
   ```

3. Crea la demo, con OT en varios estados:

   ```bash
   (cd apps/api && uv run --env-file ../../.env python scripts/seed_demo.py)
   ```

   Necesita tres fotos JPG propias en `apps/api/seed_assets/photos/`, que no se incluyen en el
   repositorio. Los usuarios y las condiciones están en el
   [README de la API](apps/api/README.md#datos-de-demo-de-v0).

4. Abre http://127.0.0.1:3000.

Para parar la API y la web:

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile stack stop api web
```

### b) Desarrollar

Si has usado el camino a), para antes la API y la web con el comando anterior.

1. Arranca solo los servicios de apoyo (PostgreSQL, Garage y Mailpit) e instala la web:

   ```bash
   docker compose --env-file .env -f infra/docker-compose.yml up -d postgres garage mailpit
   infra/scripts/init-storage.sh
   pnpm install
   cp -n apps/web/.env.example apps/web/.env.local
   ```

2. Prepara la base de datos, crea datos ficticios y arranca la API:

   ```bash
   cd apps/api
   uv sync
   uv run python scripts/provision_roles.py
   uv run alembic upgrade head
   uv run python scripts/seed_dev.py
   uv run uvicorn aeris.main:app --reload
   ```

3. En otra terminal, desde la raíz, arranca la web y abre http://localhost:3000:

   ```bash
   pnpm --filter @aeris/web dev
   ```

Los usuarios de ejemplo están descritos en el [README de la API](apps/api/README.md). Los
servicios, la parada y los contenedores se explican en [`infra/README.md`](infra/README.md).

## Hoja de ruta

El desarrollo está en pausa; esto es el orden previsto si se retoma, sin fechas.

1. **Siguiente paso: gestión de usuarios** (alta, invitación, roles y desactivación).
2. Modo offline completo.
3. Refrigerante y gases fluorados.
4. Generación del PDF en segundo plano.

El [plan de desarrollo](docs/plan-desarrollo.md) detalla las etapas del producto mínimo completo.
Es el plan original: sus fechas no reflejan el estado actual.

## Cómo trabajé con IA

- Desarrollé con Claude Code y tres subagentes: `frontend-dev`, `backend-dev` y `db-security`.
- Yo dirijo, reviso, decido, hago los commits y pruebo a mano en dispositivos.
- En el código con lógica, los tests van primero.
- Cada semana hay una revisión de seguridad en solo lectura.
- La validación de campo es con un técnico de climatización con experiencia.

Más detalle en el [caso de estudio](docs/portafolio/caso-de-estudio.md).

**Web del proyecto** (lanzamiento simulado): https://aerisapp.lovable.app/es

## Autoría

Diseño de producto y desarrollo: Jeannine Rodríguez García
(https://www.linkedin.com/in/jeanninerodriguez). Validación de campo: un técnico de
climatización con experiencia.

© 2026 Jeannine Rodríguez García. Todos los derechos reservados.
