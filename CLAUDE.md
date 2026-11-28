# Aeris · Contexto del proyecto para Claude Code

Versión 1.2 · 21/10/2026 · Fuentes: Documento Maestro v1.6, Definición del Aplicativo (MVP) v1.4,
Manual de buenas prácticas de código v1.0.

Este archivo se carga en cada sesión. Es un resumen: el detalle vive en `docs/`. Si algo de aquí
contradice a `docs/referencia/`, manda el Documento Maestro y hay que avisar a la fundadora.

## 1. Qué es Aeris

SaaS multiempresa para pymes de mantenimiento HVAC en España (3–20 técnicos). Una empresa gestiona
una intervención completa, desde la oficina hasta el móvil del técnico, y obtiene un parte firmado,
documentado y trazable, con su Informe de intervención en PDF, sin WhatsApp, papel ni Excel.

- Dos caras sobre la misma base de código: **PWA móvil del técnico** (funciona sin cobertura) y
  **panel web del gerente** (planifica, aprueba, consulta).
- Flujo vertical del MVP: cliente → instalación → equipo → OT → inspección de llegada → checklist
  por tipología → arranque (5 puntos) → mediciones y fotos → refrigerante (si aplica) → firma →
  aprobación → Informe de intervención PDF → próxima acción.
- Fase: prototipo HTML v10 cerrado; el desarrollo empieza en la etapa E0 el 22/10/2026 (plan y
  calendario en `docs/plan-desarrollo.md`).
- Equipo: la fundadora (10–15 h/semana, lunes a viernes) dirige y revisa; los subagentes escriben
  el código. El técnico experto valida en campo.
- Validación: solo con el técnico experto del proyecto (D18). No hay validación de mercado todavía.

## 2. Fuentes de verdad

| Documento | Ruta | Para qué |
|---|---|---|
| Documento Maestro v1.6 | `docs/referencia/Documento_Maestro_Aeris_v1_6.md` | Fuente funcional: estados T1–T12, roles, gases, mediciones, firma, informe, plantillas (Anexo C) |
| Definición del Aplicativo v1.4 | `docs/referencia/Aeris-Definicion_aplicativo_MVP-v1.4.md` | Arquitectura, modelo de datos (sección 7), API y sync (8), auth (9), firma y PDF (10) |
| Plan de desarrollo | `docs/plan-desarrollo.md` | Etapas E0–E8, criterios de cierre, pendientes y riesgos |
| Prototipo v10 | `docs/referencia/Aeris_prototipo_pantallas_v10.html` | Pantallas y flujo de referencia |
| Manual de marca v1.3 | `docs/referencia/Manual_de_marca_Aeris_v1.3.md` | Tokens, tipografías, colores de estado, plantilla del informe |
| Buenas prácticas de código v1.0 | `docs/referencia/Aeris-Manual_buenas_practicas_codigo-v1.0.md` | Guía general; lo de pagos y e-commerce no aplica |
| Decisiones de arquitectura | `docs/adr/` | Una página por decisión técnica |

Jerarquía: decisión explícita de la fundadora > Documento Maestro > resumen de la entrevista técnica
> prototipo v10 > resto. Las contradicciones se señalan, nunca se resuelven en silencio.

## 3. Alcance del MVP

Foco: **OT + móvil + checklist + evidencias + firma + informe**. No es una GMAO completa.

Dentro: empresas, usuarios y 3 roles; clientes, instalaciones y destinatarios del informe;
circuitos frigoríficos y equipos con QR y libro de gas; OT Preventiva / Correctiva / Instalación
con uno o varios equipos de la misma instalación; PWA offline; 4 plantillas de checklist fijas;
refrigerante, control de fugas y certificado del técnico; fotos, materiales sin stock y tiempo con
pausas; firma electrónica simple con instantánea sellada; aprobación, subsanación, «No realizada»,
cancelación y próxima acción; PDF y envío por email; dashboard de alertas, historial y auditoría;
alta interna de empresa e importación CSV de clientes, instalaciones y equipos; español e inglés.

Fuera (no implementar sin aprobación de la fundadora): IA, facturación y Verifactu, stock,
cron de preventivos, apps nativas, portal del cliente, plantillas editables por empresa, firma
avanzada o cualificada, reasignación de OT en ejecución, certificado anual RITE, calendario visual,
registro autoservicio, otros idiomas. Lista completa: Maestro, secciones 9 y 13.

**Regla:** si una tarea pide algo que no está en el MVP, para y pregunta.

## 4. Stack

| Capa | Tecnología |
|---|---|
| Frontend | Next.js (App Router) + React + TypeScript + Tailwind. Una sola app, rutas por rol |
| Formularios y datos | React Hook Form + Zod; TanStack Query |
| Offline | Service Worker (Workbox o Serwist) + IndexedDB con Dexie; cola de operaciones propia |
| Idiomas | next-intl (catálogos es / en) en front; Jinja2 y emails con textos por idioma en back |
| Backend | Python + FastAPI + Pydantic v2; SQLAlchemy 2 + Alembic |
| Base de datos | PostgreSQL gestionado en la UE, `tenant_id` + Row-Level Security |
| Archivos | Almacenamiento de objetos compatible S3 en la UE, URLs firmadas; Garage v2.5.0 en local (ADR 0005, D71) |
| PDF | WeasyPrint + Jinja2, en segundo plano (V0: síncrono, ADR 0011) |
| Trabajos | Tabla de trabajos en PostgreSQL o BackgroundTasks; Redis solo si el volumen lo justifica |
| Tests | pytest, httpx, testcontainers, factory_boy; Vitest, Testing Library, MSW; Playwright |
| CI/CD | GitHub Actions |
| Hosting y email transaccional | [PENDIENTE] hasta antes de E8: todo en local (PostgreSQL, Garage y Mailpit); producción con coste cero, región UE y configuración solo por entorno (decisión de la fundadora del 2/11/2026) |

Nota sobre CORS en Garage local (ADR 0005): Garage compara las cabeceras de CORS sin ignorar
mayúsculas; las reglas se escriben en minúsculas (`content-type`), como las envía el navegador.
Decisión de la fundadora del 2/11/2026: todo en local (PostgreSQL, Garage y Mailpit) hasta antes de
E8; producción [PENDIENTE], coste cero y configuración solo por entorno.

Sin Kubernetes ni microservicios. Monolito modular. No añadir dependencias sin justificarlo y
proponerlo antes.

## 5. Estructura del repositorio

```
aeris/
├── CLAUDE.md
├── .claude/agents/          # subagentes: frontend-dev, backend-dev, db-security
├── apps/
│   ├── web/                 # Next.js: PWA del técnico + panel del gerente
│   ├── api/                 # FastAPI: dominio, API, PDF, trabajos
│   │   └── seeds/checklists/<plantilla>.v<n>.json
│   └── site/                # web comercial (proyecto aparte)
├── packages/
│   ├── tokens/              # colores y tipografías del Manual de marca
│   └── api-client/          # código generado desde el OpenAPI (no editar a mano)
├── infra/                   # Docker Compose local, scripts de despliegue
└── docs/
    ├── plan-desarrollo.md
    ├── adr/
    └── referencia/
```

Módulos del backend: `tenants`, `users`, `customers`, `equipment`, `compliance`, `work_orders`,
`checklists`, `evidence`, `signatures`, `reports`, `sync`, `audit`.

## 6. Comandos

Referencia rápida; el detalle está en [`infra/README.md`](infra/README.md),
[`apps/api/README.md`](apps/api/README.md), [`apps/web/README.md`](apps/web/README.md) y
[`prototypes/pwa-offline/README.md`](prototypes/pwa-offline/README.md). No inventar comandos que no
existan en el repositorio. Todos los comandos de infraestructura se lanzan desde `~/aeris`.

### Infraestructura (Docker: PostgreSQL, Garage y Mailpit)

Siempre con `--env-file .env -f infra/docker-compose.yml`: sin `--env-file`, Compose no encuentra el
`.env` de la raíz y un `up` recrearía los contenedores con variables vacías.

Antes de probar fotos o aprobaciones, comprueba con `docker ps` que Garage está en marcha
(`aeris-garage-1`, «healthy»).

```bash
cd ~/aeris
docker compose --env-file .env -f infra/docker-compose.yml ps         # ver el estado (deben estar «healthy»)
docker compose --env-file .env -f infra/docker-compose.yml up -d      # arrancar en segundo plano
docker compose --env-file .env -f infra/docker-compose.yml stop       # pausar sin borrar nada
docker compose --env-file .env -f infra/docker-compose.yml start      # reanudar lo pausado
docker compose --env-file .env -f infra/docker-compose.yml restart    # reiniciar los servicios
docker compose --env-file .env -f infra/docker-compose.yml up -d mailpit   # solo la bandeja de correo; no toca postgres ni garage
docker compose --env-file .env -f infra/docker-compose.yml logs --tail 50 postgres   # últimas líneas del log (o garage, mailpit)
cp -n .env.example .env               # solo la primera vez; no sobrescribe si ya existe; .env no se sube a Git
infra/scripts/init-storage.sh         # bucket, clave y CORS de Garage; idempotente; tras crear los volúmenes
```

API en contenedor (perfil `stack`; un `up` sin perfil no la toca). Las migraciones no se ejecutan
al arrancar: van en el servicio `migrate`, aparte. Detalle en `infra/README.md`.

```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile stack build api
docker compose --env-file .env -f infra/docker-compose.yml --profile stack up -d --no-deps api   # http://127.0.0.1:8000 (API_PORT)
docker compose --env-file .env -f infra/docker-compose.yml --profile migrate run --rm migrate    # alembic upgrade head, como aeris_owner
docker compose --env-file .env -f infra/docker-compose.yml --profile stack stop api
docker compose --env-file .env -f infra/docker-compose.yml --profile stack build web
docker compose --env-file .env -f infra/docker-compose.yml --profile stack up -d --no-deps web   # http://127.0.0.1:3000 (WEB_PORT); /status
```

Bandeja de correo (Mailpit, solo local): http://127.0.0.1:8025. Recibe por SMTP en `127.0.0.1:1025`;
desde un contenedor de la red de Compose (`aeris_default`) el host es `mailpit`. No envía nada fuera.

> **`down -v` borra los datos** (volúmenes de PostgreSQL y Garage). No se usa sin decisión de la
> fundadora. Tras un `down -v` habría que repetir `init-storage.sh` y `provision_roles.py`.
> `down` sin `-v` quita los contenedores pero conserva los datos; para pausar basta `stop`.

### API (`apps/api`)

Con PostgreSQL en marcha y el `.env` creado.

```bash
cd ~/aeris/apps/api
uv sync                                       # instala las dependencias (Python y herramientas)
uv run python scripts/provision_roles.py      # crea los roles aeris_owner / aeris_app / aeris_auth (idempotente)
uv run alembic upgrade head                   # aplica las migraciones, como aeris_owner
uv run uvicorn aeris.main:app --reload        # arranca la API en http://127.0.0.1:8000 (Ctrl+C para parar)
curl -i http://127.0.0.1:8000/api/v1/health   # comprueba que responde
AERIS_ENV=local uv run python scripts/seed_dev.py [--reset]   # datos de ejemplo; lee SEED_PASSWORD_ADMIN, SEED_PASSWORD_MANAGER y SEED_PASSWORD_TECHNICIAN del .env
# --reset: restablece contraseña, bloqueo y sesiones de los usuarios @demo-a.test y @demo-b.test (solo con AERIS_ENV=local)
uv run pytest                                 # todos los tests
uv run pytest tests/test_tenant_isolation.py tests/test_tenancy_http.py   # aislamiento entre empresas, como aeris_app
```

Los tests de migraciones y aislamiento usan testcontainers (necesitan Docker en marcha) y no tocan
la base de desarrollo.

> **Después de cada commit o pull con migración:** `uv run alembic upgrade head` en `apps/api`. Los
> tests usan testcontainers y no detectan una BD de desarrollo sin migrar. Los agentes necesitan el
> OK de la fundadora para ejecutarlo (sección 13).
>
> **Regla:** una migración ya aplicada no se edita. Cualquier cambio va en una migración nueva.
> `alembic downgrade base` solo en desarrollo.
>
> `provision_roles.py` ahora también ejecuta `REVOKE TEMPORARY ON DATABASE … FROM PUBLIC`. Una BD ya
> provisionada debe volver a ejecutarlo (es idempotente). `seed_dev.py` solo corre con `AERIS_ENV=local`
> (si no, se niega a ejecutarse) y usa solo datos ficticios.

### Web (`apps/web`)

Desde la raíz del repositorio (pnpm lee el workspace).

```bash
cd ~/aeris
pnpm install                              # instala las dependencias de todo el monorepo
cp -n apps/web/.env.example apps/web/.env.local   # solo la primera vez; no sobrescribe si ya existe; define API_URL
pnpm --filter @aeris/web dev              # arranca en http://localhost:3000 (Ctrl+C para parar)
pnpm --filter @aeris/web typecheck        # comprueba los tipos de TypeScript
pnpm --filter @aeris/web lint             # revisa el estilo del código
pnpm --filter @aeris/web test             # todos los tests: node --test (test:node) y Vitest (test:ui)
pnpm --filter @aeris/web build            # compilación de producción
```

Tests de la web: la lógica pura va en `apps/web/test/*.test.mjs` (`node --test`). Los tests de UI
usan Vitest + Testing Library + MSW con jsdom en `apps/web/test/ui/**`, y el servidor de MSW se
arranca con `onUnhandledFrame: 'error'` (`test/ui/setup.ts`), de modo que una llamada a la API sin
manejador falla el test.

Si `localhost:3000` muestra páginas raras (restos del prototipo), quita el Service Worker antiguo:
DevTools (F12) → Application → Service Workers → Unregister, y en Storage → «Clear site data».

### Túnel HTTPS (stack)

Para probar en el móvil, solo con datos ficticios. Detalle del stack en `infra/README.md`.

- Antes de empezar (y antes de levantar el stack), el puerto 3000 debe estar libre: el comando
  `ss` no debe listar nada.
- El túnel va siempre contra el stack, nunca contra `next dev`.
- Con el stack en el puerto 8000, no arranques `uvicorn` a mano.

```bash
ss -ltnp | grep ':3000'    # antes de empezar: sin salida
# levantar el stack (api y web, comandos de «Infraestructura») y después:
~/.local/bin/cloudflared tunnel --url http://localhost:3000 2>&1 | tee /tmp/tunel.log   # Ctrl+C para parar
```

### Cliente de la API (`packages/api-client`)

Se regenera cada vez que cambia un modelo o un endpoint de la API. No arranca servidores ni usa la BD.
`openapi.json` y `src/generated/` van en Git y no se editan a mano.

```bash
cd ~/aeris
pnpm api-client                                # exporta el OpenAPI y regenera el cliente (un solo paso)
cd apps/api && uv run python scripts/export_openapi.py   # solo exporta a packages/api-client/openapi.json
pnpm --filter @aeris/api-client generate       # solo regenera tipos, Zod y hooks desde openapi.json
```

### Calidad antes de un commit

Todo en verde antes de proponer el commit (según lo que se haya tocado):

```bash
cd ~/aeris/apps/api
uv run ruff format --check . && uv run ruff check .   # formato y estilo de Python
uv run mypy                                           # tipos de Python
uv run pytest                                         # tests de la API

cd ~/aeris
pnpm --filter @aeris/web typecheck && pnpm --filter @aeris/web lint && pnpm --filter @aeris/web test
pnpm --filter @aeris/api-client typecheck             # si se ha tocado el cliente generado
pnpm --filter @aeris/tokens test                      # si la tarea toca assets o colores
git status && git diff                                # revisar qué cambia (solo lectura)
```

### Reproducir el CI en local

El CI (`.github/workflows/ci.yml`, en push y pull request a `main`) ejecuta estos tres trabajos;
`prototypes/` queda fuera. Para repetirlos, desde `~/aeris` y con Docker en marcha:

```bash
# web
pnpm install --frozen-lockfile
pnpm --filter @aeris/web lint && pnpm --filter @aeris/web typecheck
pnpm --filter @aeris/web test && pnpm --filter @aeris/tokens test

# api: PostgreSQL desechable (el CI usa un service container con la misma imagen), en el puerto 5433
docker run -d --rm --name ci-pg -e POSTGRES_USER=aeris_dev -e POSTGRES_PASSWORD=dev-only-change-me \
  -e POSTGRES_DB=aeris -p 127.0.0.1:5433:5432 postgres:17.6-alpine
cd apps/api
export POSTGRES_USER=aeris_dev POSTGRES_PASSWORD=dev-only-change-me POSTGRES_DB=aeris \
  POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5433 \
  AERIS_OWNER_PASSWORD=dev-only-owner-change-me AERIS_APP_PASSWORD=dev-only-app-change-me
uv sync --frozen && uv run python scripts/provision_roles.py && uv run alembic upgrade head
uv run pytest -rs          # los 19 tests de aislamiento corren como aeris_app; no debe haber omitidos
docker stop ci-pg; cd ../..
infra/scripts/check-python-version.sh   # Python en uso y FROM del Dockerfile = .python-version (api y api-client)

# api-client: debe terminar sin diferencias
pnpm api-client && git diff --exit-code
```

Los tests de la API levantan su propio PostgreSQL con testcontainers; el contenedor de arriba solo
comprueba la provisión de roles y las migraciones como en el CI. Las acciones de GitHub van fijadas
por SHA completo; al actualizarlas, comprueba el SHA en el repositorio oficial de cada acción.

### Prototipo PWA (temporal: se borra o archiva al cerrar E0)

Código desechable en `prototypes/pwa-offline`, solo datos ficticios, siempre en el puerto **3100**
(el 3000 es de `apps/web`). Requiere Garage en marcha. Detalle y baterías de prueba en su README.

```bash
cd ~/aeris/prototypes/pwa-offline
pnpm install --ignore-workspace      # solo la primera vez (no usa el workspace)
pnpm build                           # compila (el Service Worker solo va en producción: nunca pnpm dev)

# Cuatro terminales; la URL https://….trycloudflare.com cambia cada vez que se reinicia un túnel
~/.local/bin/cloudflared tunnel --url http://localhost:3900     # 1. túnel de Garage
S3_PUBLIC_ENDPOINT=https://<túnel-garage>.trycloudflare.com scripts/start.sh   # 2. servidor en :3100 (URL sin barra final)
~/.local/bin/cloudflared tunnel --url http://localhost:3100     # 3. túnel de la PWA: esta URL se abre en el móvil
scripts/init-proto-storage.sh http://localhost:3100 https://<túnel-pwa>.trycloudflare.com   # 4. CORS en Garage (una vez por URL nueva)

node --no-warnings scripts/verify.mjs [--save]   # compara SHA-256 y comprueba que no queda EXIF
```

Parar siempre con **Ctrl+C** en cada terminal; nunca con `pkill`. Si cambia la URL del túnel, hay que
repetir los pasos 1 a 4 y reinstalar la PWA en el dispositivo.

## 7. Reglas de arquitectura (no negociables)

1. **Multiempresa:** toda tabla de negocio lleva `id` (UUID), `tenant_id`, `created_at`,
   `updated_at`. La API hace `SET LOCAL app.tenant_id` al inicio de cada transacción con el valor
   del token, **nunca** con un dato del cliente. Roles de BD: `aeris_owner` (migraciones y
   propietario de las tablas), `aeris_app` (API, sin propiedad de tablas ni BYPASSRLS) y
   `aeris_auth` (NOLOGIN, dueño de la función de login); `aeris_dev` solo provisiona en local.
2. **Máquina de estados:** solo el módulo `work_orders` cambia el estado de una OT. Las transiciones
   se piden por acción (`POST /work-orders/{id}/transitions/{accion}`: assign, start, submit,
   not-done, approve, request-fix, reschedule, cancel). **Nunca** `PATCH estado`.
3. **Permisos:** se comprueban siempre en el backend. El frontend solo oculta lo que no se puede usar.
4. **Contrato de tipos:** los modelos Pydantic son la fuente de verdad. Del OpenAPI se generan tipos
   TS, esquemas Zod y hooks de TanStack Query (p. ej. orval). Ningún tipo de la API se escribe a mano
   en el frontend.
5. **Auditoría:** `audit_log` es de solo inserción (`tenant_id, user_id, timestamp_utc, entity,
   entity_id, action_type, delta_payload`). La app no tiene UPDATE ni DELETE sobre ella.
6. **Offline:** los registros que pueden nacer offline usan UUID generados en el dispositivo.
   `GET /sync/pull` (con cursor) y `POST /sync/push` (cola ordenada con `op_id`) son idempotentes.
   Solo el técnico asignado edita datos de campo; si la OT ya no es suya, el servidor rechaza con
   código claro y guarda lo recibido como histórico.
7. **Fotos:** comprimidas en el dispositivo (~1600 px, ~300 KB), SHA-256 calculado en el móvil,
   subida aparte con URL firmada, ruta con prefijo `{tenant_id}/`.
8. **Firma:** instantánea en JSON canónico (claves ordenadas, UTF-8) con los datos de campo y el
   SHA-256 de cada foto; el servidor recalcula el hash y rechaza si no coincide. `wo_signature` es
   de solo inserción; los cambios tras subsanación van a `wo_post_sign_change`.
9. **Idiomas:** ningún texto visible fuera de los catálogos. Interfaz en el idioma del usuario;
   informe y su email en el del cliente. Inglés con formato británico. Lo que escribe el técnico o el
   cliente no se traduce.
10. **Fechas y unidades:** se guardan en UTC y se muestran en Europe/Madrid. Presión bar/PSI
    (ajuste de usuario), °C, V, A, kg. Tiempo guardado en minutos, mostrado en horas decimales.
11. **Plantillas de checklist:** son datos versionados, no código. La OT guarda código y versión de
    la plantilla usada.
12. **Configuración por entorno:** ninguna URL, host, puerto o credencial escrita en el código;
    todo sale de variables de entorno (`.env` en local, el entorno del servicio en producción) y
    cambiar de entorno no obliga a tocar código. Almacenamiento: S3 por boto3 con `endpoint_url`
    (Garage en local, el proveedor en producción). Correo: SMTP estándar (`smtplib`), sin SDK de
    proveedor; `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USER`, `SMTP_PASSWORD` y `EMAIL_FROM`
    (en local los recibe Mailpit).

## 8. Reglas de dominio que más cuesta cambiar

Detalle en el Maestro (secciones 4, 6, 7 y 12) y en la Definición (sección 5).

- Estados: Pendiente → Asignada → En ejecución → Pendiente de aprobación → Finalizada, más
  Cancelada. No existen «En camino» ni «Pausada». Transiciones T1–T12; cancelación según tabla 6.3.
- Roles: Administrador, Gerente, Técnico (Gerente y Técnico acumulables). Nadie aprueba sus propias
  OT salvo con el ajuste de empresa «Aprobación automática». El técnico solo ve sus propios partes.
- Gases por **circuito frigorífico**: carga total = placa + adicional (con motivo);
  tCO₂eq = carga total (kg) × PCA / 1000. Frecuencias de control de fugas y exenciones del art. 5
  del Reg. (UE) 2024/573 se muestran como **orientativas**.
- Certificado: bloqueo de asignación (T3, T4, T5) si la OT manipula refrigerante y el técnico no
  tiene certificado vigente, o solo tiene «carga inferior a 3 kg» y el circuito tiene 3 kg o más.
- T6 exige: checklist, mediciones o «No medido» + motivo, ≥3 fotos o excepción motivada,
  observaciones cuando toquen, cada incidencia Alta con su decisión, firma y próxima acción; con
  varios equipos, en cada uno.
- Periodicidad = plan de la empresa por equipo (6 meses por defecto), nunca «plazo legal RITE».

## 9. Vocabulario y microcopy

- Español de España, tuteo profesional, frases cortas, sin jerga informática.
- Términos fijos: «Informe de intervención» (no «certificado»), «Inyección» (ayuda: aire impulsado a
  la estancia; en inglés «Supply air»), «riesgo comunicado al titular», «conformidad con la
  intervención», menú «Personas» / «People».
- **Prohibido:** «firma digital», afirmar cumplimiento legal o RITE, «automático» sin mencionar la
  aprobación del gerente.
- Mensajes offline según la identidad verbal, p. ej.: «Sin conexión. Los datos se guardan en el
  móvil y se envían al recuperar la señal».
- Marca en la app: tokens de `packages/tokens`; Montserrat en títulos, Inter en texto; sin naranja;
  sin degradados fuera del logo; tema claro y oscuro; objetivos táctiles de 44 px; foco visible de
  2 px; WCAG 2.2 AA; puntos de corte 360 / 768 / 1024 px.
- El logo SVG es un activo de marca y está exento de la regla de tokens (D149).

## 10. Seguridad y datos

- Contraseñas con Argon2id; mínimo 10 caracteres; bloqueo tras 5 intentos, con tres vías de
  desbloqueo: recuperación por email (enlace de 1 h); el administrador envía el enlace o asigna una
  contraseña provisional (cambio obligatorio, caduca en 24 h, auditada); y desbloqueo automático a
  los 15 min.
- Token de acceso de 15 min y refresco rotativo en cookies httpOnly, Secure, SameSite=Lax; CSRF de
  doble envío. Nunca tokens ni datos personales en `localStorage`.
- Sesión diaria: caduca a las 23:59 (Europe/Madrid) [DECISIÓN 8/11/2026]. Sin señal, el técnico sigue
  trabajando, la cola nunca se borra y la app pide la contraseña al recuperar la red, antes de
  sincronizar. Sustituye a los «30 días con uso». Detalle en `docs/adr/0004-autenticacion.md`.
- HTTPS, CSP, HSTS, límite de peticiones en auth, consultas parametrizadas, errores sin trazas.
- Secretos solo en variables de entorno; nada de secretos en el repositorio ni en logs.
- Logs estructurados con `request_id` y `tenant_id`, sin datos personales innecesarios.
- Todos los servicios en la UE. Aeris es encargado del tratamiento (art. 28 RGPD).
- **Hasta la revisión RGPD (antes de E8) solo datos ficticios o propios.** La carpeta «Fotos
  referencia» nunca entra en el repositorio, la app, demos ni comunicación.

## 11. Calidad

- Tests: 100 % de las transiciones de la máquina de estados y de los cálculos de gases; 80 % en los
  módulos de dominio del backend. Siempre un test de aislamiento entre empresas en endpoints nuevos.
- Una historia está terminada cuando: cumple criterios y coincide con el prototipo v10 (o la
  diferencia está aprobada); tiene tests y CI en verde; funciona a 360 px y en escritorio; respeta
  permisos y aislamiento; audita lo que modifica de una OT; sus textos siguen la identidad verbal;
  está en staging.
- Git: rama `main`; ramas `feat/`, `fix/`, `refactor/`, `hotfix/`; Conventional Commits (`feat:`,
  `fix:`, `chore:`, `refactor:`, `docs:`, `test:`, `perf:`, `security:`). Cada etapa cerrada lleva
  una etiqueta de versión. Guía para la fundadora: `docs/guia-git.md`.
- **Los commits los hace la fundadora** [DECISIÓN 21/10/2026]. Los agentes pueden leer el estado
  (`git status`, `git diff`, `git log`), pero **no** ejecutan `git add`, `commit`, `merge`,
  `switch`, `push`, `reset`, `revert` ni nada que cambie el historial o las ramas. Al terminar cada
  tarea proponen el mensaje de commit en formato Conventional Commits y la lista de archivos que
  deberían entrar en él.
- Los mensajes de commit propuestos no llevan la línea `Co-Authored-By`.
- `.editorconfig`: UTF-8, LF, línea final, 2 espacios (web) y 4 (Python), máximo 100 caracteres.
- Convenciones de nombres [DECISIÓN 21/10/2026]:
  - Identificadores de código, tablas, columnas, endpoints y módulos **en inglés**, coherentes con el
    modelo de datos (`work_order`, `assign_technician`). Los textos visibles van en los catálogos
    es / en, nunca en el código.
  - Python: PEP 8 (`snake_case` en funciones, variables y módulos; `PascalCase` en clases;
    `SCREAMING_SNAKE_CASE` en constantes).
  - TypeScript: `camelCase` en funciones y variables; `PascalCase` en componentes, tipos y
    archivos de componentes; rutas URL en `kebab-case`.

## 12. Subagentes

| Agente | Úsalo para |
|---|---|
| `db-security` | Esquema, migraciones Alembic, RLS, índices, copias, revisión de seguridad y RGPD |
| `backend-dev` | Endpoints FastAPI, máquina de estados, sync, PDF, emails, tests de API |
| `frontend-dev` | PWA y panel en Next.js, offline con Dexie, formularios, i18n, accesibilidad |

Orden habitual en cada bloque: `db-security` (modelo) → `backend-dev` (API) → `frontend-dev`
(pantallas) → `db-security` (revisión de seguridad).

### Pautas de `frontend-dev`

- **Typecheck sin `next-env.d.ts` ni `.next`:** se hace sobre una copia del repositorio en `/tmp`
  que reutiliza el `node_modules` del repo mediante un enlace simbólico. Nunca se mueven ni se
  borran archivos del árbol de trabajo para simular esa situación, y menos con `next dev` en marcha.

### Pautas de `backend-dev`

- **Cambios en la API:** si un cambio modifica el contrato (`openapi.json`), se ejecuta
  `pnpm api-client` y el cliente regenerado va en el mismo commit. El trabajo `api-client` del CI
  hace `git diff --exit-code` y falla si el cliente no está al día.

### Pautas para todos los agentes

- **Variables de entorno nuevas:** si se añade una variable a `.env.example`, el agente avisa en su
  resumen de que hay que copiarla al `.env` (`cp -n` no actualiza un `.env` ya existente).

## 13. Forma de trabajar

- Antes de un cambio grande: plan en pocos puntos y archivos afectados.
- Si falta información en la documentación, **pregunta; no la inventes**.
- Toda decisión técnica relevante se registra como ADR en `docs/adr/`.
- Al terminar: qué cambió, cómo probarlo y qué queda pendiente o depende de otro agente.
- **Regla permanente** [DECISIÓN 10/11/2026]: ningún agente ejecuta scripts, migraciones ni pruebas
  que escriban en la BD de desarrollo de la fundadora, ni levanta o para contenedores, sin su OK
  expreso. Las pruebas usan testcontainers.
- **Regla permanente** [DECISIÓN 10/11/2026]: no se usa `npx`, `pnpm dlx` ni `uvx`, porque pueden
  descargar paquetes no aprobados. Una herramienta solo se ejecuta si es dependencia del proyecto
  (p. ej. `pnpm --filter @aeris/web exec <herramienta>`); si no lo es, no se usa.

## 14. Uso eficiente del plan (Pro)

El límite de uso se comparte entre el chat de Claude y Claude Code y se reinicia por sesiones.
Para que alcance:

- Una tarea acotada por sesión de trabajo, con contexto limpio entre tareas.
- Lee solo las secciones de `docs/referencia/` que la tarea necesita; no cargues documentos enteros.
- Los subagentes trabajan con Sonnet; la revisión profunda de seguridad al cerrar cada etapa puede
  usar un modelo superior si la fundadora lo pide.
- Si una tarea se corta por el límite, deja escrito en el resumen dónde se quedó para retomarla.
