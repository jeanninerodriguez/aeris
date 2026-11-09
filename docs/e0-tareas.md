# Aeris · E0 dividida en tareas

Versión 0.4 · 09/11/2026 · Fuentes: `CLAUDE.md` v1.2, `docs/plan-desarrollo.md` v1.2 (sección 3, E0),
Definición del Aplicativo v1.4 (secciones 6, 7, 9, 12 y 13) y Manual de marca v1.3 (paleta y tipografía).

Estado: **v0.3, con todas las respuestas de la fundadora del 26/10/2026**. No quedan dudas abiertas. No hay código ni instalaciones todavía; T01 no
empieza hasta que hagas el commit de este documento. Las horas son estimaciones mías de **tiempo
tuyo** (dirigir, revisar, probar), no del tiempo de los agentes, y se miden en E0 (plan, sección 2.3).

**Cambios de la v0.4:** estado de T01–T18 para el cierre de E0. **Cambios de la v0.3:** Q5, Q9 y Q13 resueltas (sección 1.2). **Cambios de la v0.2:** Q1–Q4, Q6–Q8, Q10–Q12 y Q14 resueltas (sección 1); E0 se extiende hasta
~16/11; el trabajo previo de entorno (~6 h) se anota en el cierre; prototipos en `prototypes/` sobre
`main`; sin GitHub hasta T10; tokens tomados del `:root` del prototipo v10.

## 1. Decisiones y dudas

### 1.1 Resueltas (26/10/2026)

| # | Asunto | Decisión | Efecto en las tareas |
|---|---|---|---|
| Q1 | Calendario | Opción (a): E0 se extiende hasta **~16/11**. Las etapas siguientes se recalculan al cerrar E0 con tus horas reales (plan, 2.3). Las ~6 h de preparar WSL, Docker, Node y Git cuentan como E0. | De 26/10 a 16/11 hay 3 semanas (~37,5 h): cuadra con las ~37 h de abajo. T18 anota las ~6 h previas, así que el total real de E0 se comparará con las ~33 h previstas como ~43 h. |
| Q2 | `checklist_template` | **Global**, sin `tenant_id`, solo lectura para la app; datos versionados (D21). | T03 lo dibuja así y lo documenta como excepción a `CLAUDE.md` §7.1. T05 no la migra (llega con su etapa), pero el ER y el ADR de RLS recogen que el rol de la app solo tiene SELECT. |
| Q3 | Migración 0001 | ER completo en E0. Migración con `tenant`, `app_user` (antes `user`), `credential`, `audit_log`, `sync_operation` y una tabla de prueba para RLS. El resto llega en su etapa. | T05 sin bloqueo. |
| Q4 | Login y RLS | Email único en todo Aeris (Definición §9, punto 4: «Un email pertenece a una sola empresa en el MVP») y función de login con permiso acotado. | T06 lo implementa de forma simulada; T17 lo documenta en el ADR de auth. |
| Q6 | GitHub | No existe. Lo creas tú en T10, privado, con el nombre «aeris». Hasta entonces, solo local. | T10 pasa a incluir «crear remoto y subir `main`». Hasta T10 no hay CI que verificar. |
| Q7 | Tokens | Fuente: bloque `:root` del prototipo v10, líneas 12–56 (marca, tema claro, tema oscuro y `estado-*`). No se inventan valores. `brand-naranja` existe como token por el logo, pero ningún componente de la app puede usarlo. | T07 sin bloqueo. Ver notas en T07. |
| Q8 | Prototipos | Carpeta `prototypes/` en la raíz, sobre `main`, sin rama aparte. Ramas desde E1. Al cerrar E0 se etiqueta el estado y se borra la carpeta. | T11–T15 usan `prototypes/`. T18 incluye etiquetar y borrar. |
| Q10 | Herramientas | **pnpm**, **uv**, **ruff + mypy**, **ESLint + Prettier + `tsc`**. | T01 sin bloqueo. |
| Q11 | Python | T01 comprueba la compatibilidad de 3.14. Si algo falla, se fija **3.13** en Docker y en `.python-version`. | T01. |
| Q12 | Sentry | Para E7. En E0, solo logs estructurados. | Sin tarea. |
| Q14 | Hosting | Comparativa en T15; decides tú. | T15. |

### 1.2 Resueltas el 26/10/2026 (segunda tanda)

| # | Respuesta | Efecto |
|---|---|---|
| Q5 | **No hay dominio todavía.** | T15 usa el remitente de pruebas del proveedor de email. El dominio real queda para después de la búsqueda de marca (plan, sección 5). |
| Q9 | **iPhone con iOS 18 y un Android.** iOS 18 cumple el mínimo (16.4+). Falta saber si el Android es de gama media y su versión (el plan pide Android 10+ con Chrome). | T13 y T14 sin bloqueo. Túnel HTTPS temporal con datos ficticios: propuesta de túnel rápido de Cloudflare, que apruebas tú antes de instalarlo. En T14 se anotan modelo y versión de ambos móviles. |
| Q13 | **Solo la fundadora** en la demo de cierre de E0. | T18 sin bloqueo. El plan (sección 4) exige demo a la fundadora y al técnico experto en cada etapa; en E0 se hace solo con ella por decisión suya. |
| | *Superada el 8/11/2026: la demo se hizo con la fundadora y el técnico experto, como pide el Plan de desarrollo (sección 4).* | |

No queda ninguna duda abierta en E0.

### 1.3 Pequeñas discrepancias detectadas al aplicar tus respuestas

- El bloque de tokens del prototipo se titula «Manual de marca Aeris **v1.2**» (13/10/2026), y el
  Manual vigente es la **v1.3**. Los HEX de marca coinciden con la paleta de la v1.3 (comprobado en
  `hielo`, `carbon`, `brand-cian`, `azul-profundo`, `gris-pizarra`, `brand-naranja`, `cian-claro`).
  Los tokens de interfaz del tema (`surface`, `ink`, `link`, `action`, `estado-*`…) solo están en el
  prototipo; los uso como mandas. Aviso por si el Kit v1.3 los cambió.
- El prototipo carga Montserrat e Inter desde Google Fonts. En la app real propongo **autoalojarlas**
  (RGPD y funcionamiento offline). Lo decides en T07.

## 2. Resumen y orden

| Tarea | Título | Agente | Horas | Depende de | Estado |
|---|---|---|---|---|---|
| T01 | Esqueleto del monorepo y herramientas | backend-dev | 1,5 | tu commit de este documento | **Hecho** · 26/10 (`cd85ad5`) |
| T02 | Docker Compose local (PostgreSQL + Garage) | backend-dev | 1,5 | T01 | **Hecho** · 26/10 (`d938810`; Mailpit en `ecb0819`, 02/11; ADR 0005) |
| T03 | Diagrama entidad-relación | db-security | 2 | T01 | **Hecho** · 26/10 (`2cd1199`, `docs/db/er.md`) |
| T04 | API: esqueleto FastAPI, salud y calidad | backend-dev | 2 | T01, T02 | **Hecho** · 27/10 (`921e647`; límite propio de `/health` en `93b7c55`, 05/11) |
| T05 | Migración inicial, roles de BD y políticas RLS | db-security | 2 | T02, T03, T04 | **Hecho** · 27/10 (`27bdac9`) |
| T06 | Sesión con `SET LOCAL` y test de aislamiento por HTTP | db-security | 2 | T05 | **Hecho** · 28/10 (`d166d3e`) |
| T07 | `packages/tokens` y tema | frontend-dev | 2 | T01 | **Hecho** · 28/10 (`90f3d06`) |
| T08 | Web: Next.js base, layout e i18n | frontend-dev | 2 | T07, T04 | **Hecho** · 28/10–31/10 (`4d7b5c7`, `8e10562`, `9a0a035`) |
| T09 | Cliente generado desde el OpenAPI | frontend-dev | 1,5 | T04, T08 | **Hecho** · 31/10 (`fa1a760`) |
| T10 | Repositorio remoto y CI en GitHub Actions | backend-dev + tú | 2 | T04, T09 | **Hecho** · 02/11–05/11 (`0f84ae9`, `cf0fe34`, `58d3712`); CI en verde en GitHub con Python 3.14.4 |
| T11 | Prototipo 3: PDF con WeasyPrint | backend-dev | 2 | T02, T04 | **Hecho** · 02/11 (`33276fd`, `8e6ceb3`; ADR 0003); «segundo plano» trasladado a E6 |
| T12 | Prototipo 2: fotos con URL firmada | frontend-dev + backend-dev | 2 | T02, T04, T08 | **Hecho** · 30/10–31/10 (`673dfab`, `b39995b`, `83418b8`, `d163a4d`); Android e iPad el 31/10 |
| T13 | Prototipo 1: PWA offline con Dexie (construir) | frontend-dev | 2,5 | T08, T12 | **Hecho** · 29/10 (`7edaf75`) |
| T14 | Prototipo 1: prueba en iPhone y Android | tú (con frontend-dev) | 2 | T13 | **Hecho** · 29/10–31/10 (D91; `43c755a`, `d163a4d`): el iPad vale como prueba de WebKit en E0; iPhone real pendiente antes del cierre de E4. Resultados en `prototypes/pwa-offline/README.md` y ADR 0002 |
| T15 | Decisión de hosting y prueba de email con PDF | tú + backend-dev | 2 | T11 | **Aplazada** · decisión del 2/11: hosting, BD, almacenamiento y email con equivalentes locales (PostgreSQL, Garage y Mailpit) hasta antes de E8. Hecho: envío del PDF a Mailpit (`ecb0819`, 02/11) |
| T16 | Staging con el esqueleto completo | backend-dev | 2,5 | T10, T12, T15 | **Hecho** · 04/11–05/11 (`e471ffc`, `a2fb04d`, `93b7c55`): staging local con Compose y túnel; archivos, PDF y email cubiertos por los prototipos y Mailpit; integración en E5–E6 |
| T17 | ADR (RLS, sincronización, PDF, auth) | db-security + backend-dev | 2 | T06, T11, T14 | **Hecho** · 09/11: los cuatro ADR escritos. 0001 RLS (`eb425b1`, 05/11; sustituye al borrador 0006), 0002 sincronización (`555e85c`, 05/11) y 0003 PDF y email (`1b041dd`, 02/11) aceptados; 0004 autenticación (`078d7f9`, `459c95d` y completado el 09/11) en «Propuesta», con decisiones para confirmar en E1 |
| T18 | Cierre: comandos, revisión de seguridad y medición | db-security + tú | 2 | todas | **En curso** · revisión de seguridad hecha (8/11); demo de 20 min con el técnico experto hecha y aprobada el 8/11. Pendientes, ambas para el 9/11: medición de E0 y etiqueta `v0.1.0-e0` |

**Estado a 08/11/2026** (según `git log`, ADR y archivos; solo lo comprobable en el repositorio): ver la
columna «Estado» y la sección 2.1.

Total: **~37 h** de tareas, más ~6 h de preparación previa que se anotan en el cierre (Q1).
A 12,5 h/semana, de 26/10 a 16/11 caben ~37,5 h.

### 2.1 Evidencia y dudas del estado

- **T10:** hecha. CI #3 en verde el 5/11 (Python 3.14.4, 49 tests) y CI de `93b7c55` en verde
  (56 tests), según el registro de avance de la fundadora. El PR de prueba no es necesario.
- **T14:** hecha por decisión D91 (31/10): el iPad vale como prueba de WebKit en E0; el iPhone real
  queda para antes del cierre de E4. `docs/e0-prueba-dispositivos.md` **no se crea**. Los resultados
  están en `prototypes/pwa-offline/README.md` (secciones de resultados del 29/10 y del 31/10 y «Por
  verificar en dispositivos») y en el [ADR 0002](adr/0002-sincronizacion-offline.md). Pendiente de
  verificar con el iPhone: reinicio del móvil y apertura sin red < 2 s.
- **T15:** aplazada con equivalentes locales. Decisión del 2/11: sin hosting hasta antes de
  E8. El envío del PDF está en `prototypes/pdf-weasyprint/send_pdf.py` (`ecb0819`). El ADR de hosting
  será el **0007**, no el 0006 (ocupado por el borrador sustituido por el ADR 0001); no existe aún.
  Producción sigue [PENDIENTE] (CLAUDE.md §4).
- **T16:** hecha (staging local). Decisión del 2/11 (Compose y túnel), cerrada el 5/11 (`a2fb04d`,
  `93b7c55`). El despliegue en un proveedor queda para antes de E8 junto con T15.
- **T17:** hecha el 9/11. ADR 0001–0003 aceptados y 0004 en «Propuesta»; sus decisiones abiertas se
  confirman al empezar E1. Nombres reales: `0001-aislamiento-rls.md`,
  `0002-sincronizacion-offline.md`, `0003-generacion-pdf.md` y `0004-autenticacion.md`.
- **T18:** en curso. La sección «Comandos» de `CLAUDE.md` ya se completó (`c9427fe`) y la revisión
  de seguridad está hecha (8/11): ver [`e0-cierre.md`](e0-cierre.md), sección 1. La demo de 20
  minutos con el técnico experto se hizo y se aprobó el 8/11/2026 (modo avión, fotos comprimidas
  válidas como evidencia, nada que no funcione en campo). Quedan, ambas para el 9/11, la medición
  (sección 2 de ese documento) y la etiqueta `v0.1.0-e0`.
- **Numeración de los commits:** algunos mensajes usan otro número de tarea que este documento
  (`e471ffc` dice «T14» y es el contenedor de la API; `c9427fe` dice «tarea 16»; `33276fd` dice «TXX»).
  Aquí manda la numeración de la sección 2.

Orden recomendado (se pueden alternar las dos ramas según tu energía):

```
T01 ─┬─ T02 ─ T04 ─ T05 ─ T06 ─────────────────────┐
     ├─ T03 ───────┘                                 │
     └─ T07 ─ T08 ─ T09 ─ T10                        ├─ T17 ─ T18
              T04+T02 ─ T11 ──┐                      │
              T12 ─ T13 ─ T14 ┼─ T15 ─ T16 ──────────┘
```

Recomiendo adelantar **T12–T14** en cuanto exista T08: el riesgo mayor (iOS y IndexedDB) se
descubre antes y el resto del plan depende de él.

## 3. Tareas

Cada tarea termina con el resumen de `CLAUDE.md` §13 y la **propuesta de mensaje de commit** y de
archivos; los commits los haces tú (§11).

### T01 · Esqueleto del monorepo y herramientas

- **Objetivo:** estructura de carpetas de `CLAUDE.md` §5 y configuración común, sin dependencias de
  negocio.
- **Agente:** backend-dev.
- **Archivos:** `.editorconfig` (UTF-8, LF, 2 espacios web, 4 Python, 100 columnas), `.gitignore`
  (incluye `Fotos referencia/` y `.env`), `.nvmrc`, `.python-version`, `pnpm-workspace.yaml` y
  `package.json` raíz, `prototypes/README.md` (aviso: desechable),
  `apps/{web,api,site}/` y `packages/{tokens,api-client}/` con su README mínimo,
  `docs/adr/0000-plantilla.md`, `docs/adr/README.md`.
- **Cómo compruebo:** `git status` muestra solo archivos esperados; el árbol coincide con §5;
  `.gitignore` ignora una carpeta `Fotos referencia/` de prueba; informe de compatibilidad de
  Python 3.14 con FastAPI, SQLAlchemy 2, psycopg, Pydantic v2, WeasyPrint y Alembic.
- **Depende de:** nada.
- **Necesito de ti:** nada (Q10 y Q11 resueltas). Si 3.14 falla con alguna librería, el agente fija 3.13
  en `.python-version` y en Docker y lo anota en el resumen. `apps/site` queda vacío (proyecto aparte).

### T02 · Docker Compose local

- **Objetivo:** PostgreSQL y almacenamiento S3 local (**Garage**, no MinIO) con un solo comando.
  Decisión del 26/10/2026: la imagen oficial de MinIO ya no se puede descargar; se elige Garage
  (`dxflrs/garage`, versión fijada). Solo para desarrollo local; el de producción se elige en T15.
  Registrada en `docs/adr/0005-almacenamiento-local.md` y `infra/README.md`.
- **Agente:** backend-dev.
- **Archivos:** `infra/docker-compose.yml`, `.env.example` (sin secretos reales), `infra/README.md`,
  script de creación del bucket.
- **Cómo compruebo:** `docker compose up` deja ambos servicios «healthy»; conecto con `psql`; la
  existe el bucket en Garage, con subida y descarga por URL firmada y CORS probados; `docker compose down -v` limpia todo; no hay secretos en
  el repo.
- **Depende de:** T01.
- **Necesito de ti:** versión de PostgreSQL (propongo la última estable que ofrezca el proveedor
  elegido en T15; mientras tanto, 17). Confirmar que Docker Desktop tiene la integración con WSL
  activa.

### T03 · Diagrama entidad-relación

- **Objetivo:** modelo cerrado a partir de la sección 7 de la Definición, con todo lo que la tabla no
  dice: claves, tipos, restricciones, índices obvios y qué tablas son de solo inserción.
- **Agente:** db-security.
- **Archivos:** `docs/db/er.md` (diagrama Mermaid + tabla por entidad), `docs/db/decisiones-modelo.md`
  (dudas y supuestos).
- **Cómo compruebo:** cada tabla de negocio tiene `id`, `tenant_id`, `created_at`, `updated_at`; las
  30 tablas de la sección 7 están (el plan decía «25»: la tabla da 29 filas y una agrupa dos plantillas); `audit_log`, `wo_signature` y `sync_operation` marcadas como
  solo inserción; `checklist_template` y `template_item` sin `tenant_id`, con solo SELECT para el rol
  de la app, y esa excepción anotada; lo que no esté en la Definición aparece como pregunta, no como invento; lo revisas
  contra la sección 7.
- **Depende de:** T01.
- **Necesito de ti:** (Q2 resuelta: `checklist_template` global.) Decidir si «Particular» e «Instalación» necesitan algún campo que la tabla
  no recoja (el agente te lo listará).

### T04 · API: esqueleto FastAPI, salud y calidad

- **Objetivo:** API arrancable con la estructura por módulos, endpoint de salud y las herramientas de
  calidad.
- **Agente:** backend-dev.
- **Archivos:** `apps/api/pyproject.toml`, `apps/api/src/aeris/` con los 12 módulos vacíos, `main.py`,
  configuración por variables de entorno, logs estructurados con `request_id`,
  `GET /api/v1/health` (comprueba la BD), `apps/api/tests/test_health.py`, configuración de ruff y
  mypy.
- **Cómo compruebo:** la API arranca y `/api/v1/health` responde; `pytest`, `ruff` y `mypy` en
  verde; `/openapi.json` accesible; los logs llevan `request_id`; los errores no muestran trazas.
- **Depende de:** T01, T02.
- **Necesito de ti:** nada (herramientas ya decididas en Q10).

### T05 · Migración inicial, roles de base de datos y políticas RLS

- **Reparto T05/T06 (decidido 27/10/2026):** las políticas RLS (ENABLE y FORCE) van en la migración
  0001, de modo que nunca existan tablas sin RLS. T06 conserva la dependencia de FastAPI, el test por
  HTTP y la nota del ADR. La tabla `user` se llama `app_user` en la BD.
- **Objetivo:** Alembic funcionando, roles de BD (`aeris_owner` para migraciones, `aeris_app` para la
  API, `aeris_auth` para el login), las tablas acordadas en Q3 y sus políticas RLS.
- **Agente:** db-security.
- **Archivos:** `apps/api/alembic.ini`, `apps/api/migrations/`, migración 0001 (con políticas RLS),
  `apps/api/scripts/provision_roles.py`, modelos SQLAlchemy base, `apps/api/tests/test_migrations.py`
  y `apps/api/tests/test_tenant_isolation.py` (a nivel de BD, conectado como `aeris_app`).
- **Cómo compruebo:** `alembic upgrade head` y `downgrade` funcionan en una BD vacía (testcontainers);
  el rol de la app no es propietario de las tablas y no puede saltarse RLS; la app no puede hacer
  UPDATE ni DELETE sobre `audit_log`.
- **Depende de:** T02, T03, T04.
- **Necesito de ti:** nada (alcance de la migración decidido en Q3). Revisar la lista de tablas que
  entra en 0001.

### T06 · Sesión con `SET LOCAL` y test de aislamiento por HTTP

- **Reparto (27/10/2026):** las políticas RLS y los tests de aislamiento a nivel de BD ya están en T05.
  T06 añade la dependencia de FastAPI, el test a nivel HTTP y la nota para el ADR de RLS.
- **Objetivo:** demostrar que una empresa no ve datos de otra y que `SET LOCAL app.tenant_id` sale del
  token, nunca del cliente.
- **Agente:** db-security (con backend-dev para la dependencia de FastAPI).
- **Archivos:** dependencia de sesión que hace `SET LOCAL` por transacción (desde el token), test a
  nivel HTTP (ampliando `apps/api/tests/test_tenant_isolation.py`), nota para el ADR de RLS.
- **Cómo compruebo:** el test crea dos empresas y verifica que A no lee ni escribe en B; sin
  `tenant_id` en la sesión devuelve 0 filas; un `tenant_id` enviado en el cuerpo se ignora.
- **Depende de:** T05.
- **Necesito de ti:** nada (Q4 resuelta). Aún no hay login real (E1): el token de prueba es simulado y
  la función de login con permiso acotado se prueba solo a nivel de BD.

### T07 · `packages/tokens` y tema

- **Objetivo:** colores y tipografías del Manual como paquete reutilizable, con tema claro y oscuro.
- **Agente:** frontend-dev.
- **Archivos:** `packages/tokens/` (tokens en JSON y CSS, tema Tailwind, fuentes Montserrat e Inter,
  `README`), tabla de contraste comprobada.
- **Cómo compruebo:** los HEX coinciden con el Manual v1.3; los pares texto/fondo cumplen WCAG 2.2 AA
  en ambos temas; no existe naranja; página de prueba con las muestras.
- **Depende de:** T01.
- **Necesito de ti:** decidir si Montserrat e Inter se autoalojan (propongo sí, por RGPD y offline; el
  prototipo las carga de Google Fonts).
- **Notas (Q7):** valores tomados del `:root` del prototipo v10 (líneas 12–56), tal cual. `brand-naranja`
  entra como token solo para el logo, con un comentario en el CSS y una regla de ESLint o Tailwind que
  impida usarlo en componentes (el agente propone la forma menos intrusiva). El prototipo cita el Manual
  v1.2; se comparan los HEX de marca con el v1.3 y se anota cualquier diferencia.

### T08 · Web: Next.js base, layout e i18n

- **Objetivo:** app Next.js con Tailwind, layout base responsive y catálogos es / en desde el primer
  commit (D32).
- **Agente:** frontend-dev.
- **Archivos:** `apps/web/` (App Router, TypeScript estricto, Tailwind con `packages/tokens`,
  next-intl, `messages/es.json` y `messages/en.json`, layout con cabecera, selector de idioma y de
  tema, página que muestra el estado de la API), ESLint, Prettier, Vitest y un test.
- **Cómo compruebo:** abre a 360, 768 y 1024 px sin scroll horizontal; objetivos táctiles de 44 px y
  foco visible de 2 px; cambiar de idioma cambia todos los textos; ningún texto visible fuera de los
  catálogos; `tsc`, ESLint y Vitest en verde.
- **Depende de:** T04, T07.
- **Necesito de ti:** el microcopy de la cabecera y del estado de la API, en es y en (el agente
  propone; tú apruebas según la identidad verbal). ¿Idioma en la URL (`/es`, `/en`) o solo ajuste del
  usuario? Propongo solo ajuste del usuario, como dice la Definición.

### T09 · Cliente generado desde el OpenAPI

- **Objetivo:** tipos TS, esquemas Zod y hooks de TanStack Query generados; ninguno escrito a mano.
- **Agente:** frontend-dev (backend-dev exporta el OpenAPI).
- **Archivos:** script de exportación del OpenAPI, configuración de orval, `packages/api-client/`
  (generado, marcado «no editar»), uso en la página de estado de T08.
- **Cómo compruebo:** cambio un campo en un modelo Pydantic, regenero y TypeScript lo detecta;
  la página de estado usa el hook generado; regenerar no deja diferencias si nada cambió.
- **Depende de:** T04, T08.
- **Necesito de ti:** aprobar orval como dependencia (la mencionan `CLAUDE.md` y la Definición como
  ejemplo, no como decisión).

### T10 · Repositorio remoto y CI en GitHub Actions

- **Objetivo:** lint, tipos y tests en cada push y PR; auditoría de dependencias.
- **Agente:** backend-dev.
- **Archivos:** `.github/workflows/ci.yml` (jobs api y web, PostgreSQL por servicio o testcontainers),
  auditoría de dependencias (`pip-audit`, `npm audit` o equivalente), comprobación de que el cliente
  generado está al día.
- **Cómo compruebo:** un PR de prueba pasa en verde; uno con un error de tipos falla; el CI falla si
  el cliente generado no coincide con el OpenAPI.
- **Depende de:** T04, T09.
- **Necesito de ti:** crear el repositorio **privado «aeris»** en GitHub y subir `main` (lo haces tú; el
  agente te dará los pasos con `git` y `gh` y no los ejecuta). Hasta este punto se trabaja solo en local.
  Si lo prefieres, puedes crearlo antes y subir `main` pronto; el CI se verifica aquí.

### T11 · Prototipo 3: PDF con WeasyPrint

- **Objetivo:** ver si WeasyPrint genera un informe con fotos en un tiempo razonable.
- **Agente:** backend-dev.
- **Archivos (desechables):** `prototypes/pdf-weasyprint/` (plantilla Jinja2 con cabecera de marca,
  datos ficticios, casos de 0, 12, 20 y 40 fotos de ejemplo), `Dockerfile` con las librerías del
  sistema, medición de tiempo, tamaño y memoria.
- **Cómo compruebo:** el PDF se abre bien, con tipografías de marca y fotos; tiempo y tamaño con 12 y
  40 fotos anotados (también 0 y 20). **«Se genera en segundo plano sin bloquear la API» se traslada
  a E6** (decisión de la fundadora del 2/11/2026): requiere integrarlo en la API real.
- **Depende de:** T02, T04.
- **Necesito de ti:** fotos de ejemplo **ficticias o propias**; nunca la carpeta «Fotos referencia»
  (`CLAUDE.md` §10). Un umbral que consideres aceptable (propongo < 30 s con 12 fotos).

### T12 · Prototipo 2: fotos con URL firmada

- **Objetivo:** comprimir en el móvil (~1600 px, ~300 KB), calcular SHA-256 y subir a Garage (local) con URL
  firmada y ruta con prefijo `{tenant_id}/`.
- **Agente:** frontend-dev (compresión y hash) + backend-dev (emisión de la URL).
- **Archivos (desechables):** dentro de `prototypes/pwa-offline/` (decisión del 30/10/2026: reutiliza la
  cámara y Dexie del Prototipo 1), con un endpoint temporal `/api/presign` que firma SigV4 a mano.
- **Cómo compruebo:** una foto de ~4 MB sale a ~300 KB; el hash del navegador coincide con el del
  objeto subido; una URL caducada o con otro prefijo de empresa es rechazada.
- **Depende de:** T02, T04, T08.
- **Necesito de ti:** nada; se prueba primero en el ordenador y en T14 en el móvil.

### T13 · Prototipo 1: PWA offline con Dexie (construir)

- **Objetivo:** una OT ficticia y fotos se guardan en IndexedDB sin red y se envían al volver.
- **Agente:** frontend-dev.
- **Archivos (desechables):** `prototypes/pwa-offline/` (manifiesto, Service Worker, Dexie, cola con
  `op_id`, `storage.persist()`, indicador de pendientes) y un endpoint temporal que recibe la cola de
  forma idempotente. Decisión Workbox frente a Serwist con motivo.
- **Cómo compruebo:** en Chrome con modo sin conexión: crear OT y 3 fotos, cerrar la pestaña,
  reabrir, recuperar red y ver que se envía una sola vez aunque se reintente.
- **Depende de:** T08, T12.
- **Necesito de ti:** aprobar el túnel HTTPS temporal que se instale (propuesta: túnel rápido de
  Cloudflare, sin cuenta y solo datos ficticios) (Q9 resuelta). El código va en `prototypes/` sobre
  `main`.

### T14 · Prototipo 1: prueba en iPhone y Android

- **Objetivo:** confirmar en dispositivos reales lo que más riesgo tiene (plan, sección 6).
- **Agente:** tú, con frontend-dev para arreglar lo que falle.
- **Archivos:** no se crea `docs/e0-prueba-dispositivos.md` (decisión del 08/11/2026). Los resultados
  van en `prototypes/pwa-offline/README.md` y en el [ADR 0002](adr/0002-sincronizacion-offline.md).
- **Estado:** hecha (D91, 31/10). Android e iPad probados (29/10 y 31/10); iPhone real antes del cierre de E4.
- **Cómo compruebo:** con la PWA instalada: modo avión, guardar OT y fotos, cierre forzado, reinicio
  del móvil, recuperar red. Cero pérdida de datos; se anota si iOS borra IndexedDB y tras cuánto
  tiempo; se mide el tiempo de apertura sin red (< 2 s).
- **Depende de:** T13.
- **Necesito de ti:** los dos móviles (iPhone con iOS 18 y tu Android), ~2 h y el túnel HTTPS de T13. Si el resultado en iOS es malo,
  paramos y lo hablamos antes de seguir: afecta a E4.

### T15 · Decisión de hosting y prueba de email con PDF

- **Objetivo:** elegir proveedor (UE) de hosting, PostgreSQL gestionado, almacenamiento de objetos y
  email transaccional, y probar el envío del PDF de T11.
- **Agente:** tú decides; backend-dev prepara la comparativa y la prueba.
- **Archivos:** `docs/adr/0007-hosting-y-servicios.md` (aplazado), `prototypes/pdf-weasyprint/send_pdf.py`.
- **Cómo compruebo:** el PDF llega por email a una bandeja tuya, con adjunto y remitente correcto;
  la comparativa incluye región UE, precio mensual, copias diarias con 30 días de retención,
  encargado del tratamiento (art. 28 RGPD) y salida del servicio.
- **Depende de:** T11.
- **Necesito de ti:** elegir proveedor (sin dominio: remitente de pruebas, Q5). Crear las cuentas (nunca me pases claves; van a variables de entorno).
  Un tope de gasto mensual.

### T16 · Staging con el esqueleto completo

- **Objetivo:** Next → API → PostgreSQL → archivos → PDF → email desplegado.
- **Agente:** backend-dev.
- **Archivos:** configuración de despliegue en `infra/`, workflow de despliegue, `docs/despliegue.md`.
- **Cómo compruebo:** una página de staging ejecuta la cadena entera con datos ficticios: guarda,
  sube un archivo, genera el PDF y lo envía; HTTPS y cabeceras (CSP, HSTS) activas; sin secretos en
  el repositorio ni en los logs.
- **Depende de:** T10, T12, T15.
- **Necesito de ti:** las credenciales cargadas como secretos en GitHub y en el proveedor.

### T17 · ADR (RLS, sincronización, PDF, auth)

- **Objetivo:** las cuatro decisiones del criterio de cierre, con lo aprendido en los prototipos.
- **Agente:** db-security (RLS y auth) y backend-dev (sincronización y PDF).
- **Archivos:** `docs/adr/0001-aislamiento-rls.md`, `0002-sincronizacion-offline.md`,
  `0003-generacion-pdf.md`, `0004-autenticacion.md`.
- **Cómo compruebo:** cada ADR tiene contexto, decisión, alternativas descartadas y consecuencias, y
  cita su prueba (T06, T13/T14, T11). Los lees y confirmas.
- **Depende de:** T06, T11, T14.
- **Necesito de ti:** tu conformidad con cada decisión; lo contradictorio se te pregunta.

### T18 · Cierre de E0

- **Objetivo:** cumplir los criterios de cierre y preparar E1.
- **Agente:** db-security (revisión de seguridad); tú para la medición.
- **Archivos:** sección 6 «Comandos» de `CLAUDE.md` completada con comandos que existan de verdad;
  `docs/e0-cierre.md` (horas reales frente a ~33 h, días con límite del plan alcanzado, escenario
  elegido, riesgos nuevos); informe de seguridad del esqueleto.
- **Cómo compruebo:** `docs/e0-cierre.md` suma las horas de las tareas más ~6 h previas; un clon limpio
  arranca siguiendo solo los comandos de `CLAUDE.md`; `prototypes/` borrada tras etiquetar; CI en verde;
  staging funciona; los tres prototipos se vieron en móvil real; hay 4 ADR; demo de 20 min.
- **Depende de:** T01–T17.
- **Necesito de ti:** etiquetar la versión (por ejemplo `v0.1.0-e0`) tras tu commit
  final y **después** borrar `prototypes/` en un commit aparte (el código queda en la etiqueta); anotar
  las ~6 h previas de preparación del entorno; decidir el escenario (optimista, base o prudente) con las
  horas reales.

## 4. Resumen de lo que debes hacer tú

1. **Antes de T04:** instalar `uv`. **Antes de T08:** activar `pnpm`. Te doy los comandos al cerrar T01.
2. **Antes de T10:** crear el repositorio privado «aeris» en GitHub.
3. **En T14:** tener a mano el iPhone y el Android, y aprobar el túnel HTTPS temporal.
4. **Siempre:** los commits son tuyos; cada tarea te deja el mensaje y la lista de archivos.
