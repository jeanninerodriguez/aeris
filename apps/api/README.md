# apps/api

API en FastAPI: dominio, endpoints, PDF y trabajos. Python 3.14 (ver `.python-version` en la raíz), dependencias con uv.

## Uso local

Desde la raíz, con PostgreSQL levantado (`infra/README.md`) y `.env` copiado de `.env.example`:

```bash
cd apps/api
uv sync
uv run python scripts/provision_roles.py    # crea aeris_owner / aeris_app / aeris_auth (idempotente)
uv run alembic upgrade head                 # migraciones, como aeris_owner
uv run uvicorn aeris.main:app --reload      # http://127.0.0.1:8000
curl -i http://127.0.0.1:8000/api/v1/health
curl http://127.0.0.1:8000/openapi.json

uv run pytest
uv run pytest tests/test_tenant_isolation.py tests/test_tenancy_http.py   # aislamiento entre empresas, como aeris_app
uv run ruff format --check . && uv run ruff check .
uv run mypy

uv run python scripts/export_openapi.py     # escribe packages/api-client/openapi.json

# Solo desarrollo, con la API arrancada: lleva una OT iniciada a «Pendiente de aprobación» (submit)
uv run python scripts/submit_work_order_dev.py <id-de-la-OT>
```

`submit_work_order_dev.py` entra como `tecnico@demo-a.test` por la API (contraseña `SEED_PASSWORD_TECHNICIAN`),
solo con `AERIS_ENV=local` y URL de loopback, y siempre cierra la sesión. Si la OT lleva checklist, antes
de enviar lo rellena (todos los ítems en `ok` y las tres mediciones); no cubre fotos, firma ni próxima
acción: `submit` todavía no los exige (llegan con S5 a S7).

La API conecta como `aeris_app` y Alembic como `aeris_owner` (`AERIS_*` del `.env`); `POSTGRES_*`
(superusuario) solo lo usa `provision_roles.py`. Los tests de migraciones y aislamiento usan
testcontainers (necesitan Docker) y no tocan la base de desarrollo.

Cuando cambia un modelo o un endpoint hay que regenerar el cliente de `packages/api-client`: desde
la raíz, `pnpm api-client` (exporta el OpenAPI y regenera tipos, Zod y hooks en un paso).

**Una migración ya aplicada no se edita**: cualquier cambio va en una migración nueva.
`alembic downgrade base` solo en desarrollo.

La configuración sale de variables de entorno (las `POSTGRES_*` del `.env` de la raíz, y
opcionalmente `POSTGRES_HOST`, `POSTGRES_PORT`, `LOG_LEVEL`). El test que usa la BD real se omite
si PostgreSQL no está disponible.

`HEALTH_DB_TIMEOUT_S` (2 por defecto; entre 0 y 10) es el límite de la comprobación de base de
datos de `GET /api/v1/health`, resolución del nombre incluida: `connect_timeout` de psycopg no cubre el DNS.
Pasado el límite responde 503 sin detalles. **Es un arreglo solo de `/api/v1/health`.** Pendiente para E1:
que cualquier petición falle rápido sin base de datos (resolución del nombre incluida), revisando
también los hilos abandonados: la comprobación corre en un ejecutor propio de 4 hilos y un hilo
bloqueado en libpq no se puede cancelar, solo termina cuando libpq acaba.

`seeds/checklists/` guarda las plantillas de checklist como datos versionados (`<código>.v<n>.json`;
hoy `split_preventivo.v1.json`). Una versión nueva es un archivo nuevo: los publicados no se editan.
`CHECKLIST_SEEDS_DIR` (por defecto `seeds/checklists`, relativo a `apps/api`; `/app` en la imagen,
que copia `seeds/`) cambia la carpeta de donde se leen.

También hay imagen Docker (`Dockerfile`, perfil `stack` del Compose); ver `infra/README.md`.

## Autenticación y datos de desarrollo (S1)

Sesión opaca en BD (ADR 0004): `POST /api/v1/auth/login`, `POST /api/v1/auth/logout` y
`GET /api/v1/auth/me`. Cookies `aeris_session` (httpOnly) y `aeris_csrf` (legible por JS), siempre
`Secure` y `SameSite=Lax`, con caducidad a las 23:59 Europe/Madrid; las peticiones no seguras
(POST, PUT, PATCH, DELETE) autenticadas llevan la cabecera `X-CSRF-Token` con el valor de la cookie
`aeris_csrf`. Nombres, dominio y zona horaria se configuran con `SESSION_COOKIE_NAME`,
`CSRF_COOKIE_NAME`, `CSRF_HEADER_NAME`, `COOKIE_DOMAIN`, `COOKIE_PATH` y `SESSION_TIMEZONE`.
Contraseñas con Argon2id (`argon2-cffi`); `tzdata` garantiza la zona horaria en imágenes sin base
de zonas.

Dos empresas ficticias con usuarios Administrador, Gerente, Técnico, Gerente+Técnico e inactivo
(solo local, idempotente; se niega si `AERIS_ENV` no es `local`; los emails acaban en `.test`):

```bash
cd apps/api
# AERIS_ENV y SEED_PASSWORD_ADMIN / _MANAGER / _TECHNICIAN (mín. 10 caracteres) en el .env de la raíz
uv run python scripts/seed_dev.py           # crea lo que falta; avisa de los que ya existían
uv run python scripts/seed_dev.py --reset   # además restablece contraseña, bloqueo y sesiones
                                            # de los usuarios @demo-a.test y @demo-b.test
```

Antes de conectar, las dos semillas (esta y la de demo) pasan la misma comprobación
(`scripts/seed_guard.py`). No hay variable ni parámetro para saltársela. Si algo falla, el script
termina con error sin conectar, y el mensaje nombra la variable, nunca su valor:

- `POSTGRES_HOST` es exactamente `localhost`, `127.0.0.1`, `::1` o `postgres` (el servicio del
  Compose). No vale vacío, otra dirección de loopback como `127.0.0.2` ni una lista de hosts.
- La URL de conexión no lleva parámetros de consulta y el entorno no define `PGHOSTADDR` ni
  `PGSERVICE` (basta con que existan, aunque estén vacías).
- Ninguna contraseña está vacía, formada solo por espacios o con el valor de ejemplo de
  `.env.example` (sin distinguir mayúsculas ni contar los espacios de alrededor). Se aplica a las
  tres `SEED_PASSWORD_*`.

## Datos de demo de V0

```bash
cd apps/api
uv run --env-file ../../.env python scripts/seed_demo.py
```

Restricciones: las de `scripts/seed_guard.py` (apartado anterior) sobre `POSTGRES_HOST`, la URL, el
entorno y las dos contraseñas `AERIS_DEMO_*`. Además, `S3_ENDPOINT_URL` debe apuntar a loopback
(`localhost`, `::1` o una dirección `127.x`).

Requisitos: PostgreSQL y Garage en marcha (con `infra/scripts/init-storage.sh` ya ejecutado),
migraciones al día y `AERIS_ENV=local`. No hace falta arrancar la API. Pon al menos 3 JPG distintas
en `apps/api/seed_assets/photos/` (fuera de Git): se usan las 3 primeras por orden alfabético, sin
contar las que empiezan por `istock`, y el script imprime sus nombres.

Variables: `AERIS_DEMO_MANAGER_PASSWORD` y `AERIS_DEMO_TECH_PASSWORD` (mínimo 10 caracteres),
además de las de la API (`POSTGRES_*`, `AERIS_OWNER_*`, `AERIS_APP_*`, `S3_*`; BD y almacenamiento
locales). Las dos primeras se leen solo del entorno del proceso: de ahí `--env-file`, que exporta
todo el `.env` (una variable ya exportada en la terminal tiene prioridad).

Crea la empresa «Climatización Demo Oviedo» (`gerente@demo-oviedo.test` y
`tecnico@demo-oviedo.test`) con 5 OT fechadas el día en que se ejecuta. Si la empresa ya existe no
escribe nada y muestra el recuento: termina bien con 1 OT finalizada, 2 pendientes de aprobación y
2 asignadas, y con error en otro caso (incompleta o ya usada). No tiene reinicio ni limpieza; si
falla a medias, avisa y se detiene.

Para tener otra demo sin tocar las anteriores, `AERIS_DEMO_VARIANT` (opcional; un solo dígito del 1
al 9, 1 si no está definida; cualquier otro valor, también vacío, da error sin escribir nada):

```bash
cd apps/api
AERIS_DEMO_VARIANT=2 uv run --env-file ../../.env python scripts/seed_demo.py
```

La variante 1 es `DEMO-OVIEDO-0001`, con los usuarios de arriba. La variante N > 1 es
`DEMO-OVIEDO-000N`, con `gerente@demo-oviedo-N.test` y `tecnico@demo-oviedo-N.test`. El nombre de
la empresa, las contraseñas y el resto de los datos son los mismos. «Ya existe» y «incompleta» se
comprueban solo sobre la variante elegida. Como la variable de contraseñas, se lee del entorno del
proceso.

## Checklist de la OT (S5, paso 2)

`GET` y `PUT /api/v1/work-orders/{id}/checklist` (módulo `checklists`). Ambos devuelven el estado
completo (`ChecklistOut`: `template_code`, `template_version`, `items` en el orden de la plantilla con
`code`, `label {es,en}`, `response_type`, `required`, `result`, `observation`, y las tres mediciones
`supply_air_temp_c`, `return_air_temp_c`, `air_speed_ms`).

- **Plantilla** (`template_for_work_order`, única regla): `split_preventivo` v1 solo si la OT tiene
  `has_checklist`, es preventiva y todos sus equipos (al menos uno) son `wall_split` o `cassette` (`ducted` queda fuera: puede ser de
  agua; plantilla propia pendiente de E5). Si no, 404
  `checklist_not_found`.
- **GET**: admin y gerente leen cualquier OT de su empresa; el técnico, solo las suyas y en cualquier
  estado. Sin fila guardada devuelve el esqueleto vacío de la plantilla vigente sin escribir nada. Si
  hay fila, usa la versión guardada en ella.
- **PUT** (cuerpo `ChecklistSave`: `answers` hasta 50 con `item_code`, `result` ok / incident / na y
  `observation` hasta 2000 caracteres, obligatoria en una incidencia; mediciones como `number` (nunca
  cadena) con 2 decimales como máximo, temperaturas de -100 a 100 y velocidad de 0 a 100; más de 2
  decimales es 422, no se redondea; en el servicio y en la BD son `Decimal`/`numeric(6,2)`): guardado parcial e idempotente. Las respuestas
  se asignan por ítem; en las mediciones, ausente = intacta, presente = se asigna, `null` = se borra.
  Si el cuerpo no cambia nada no se escribe nada ni se audita; si cambia algo, una fila de auditoría
  `checklist.save` con ítems y mediciones cambiados, sin textos libres. El primer PUT con cambios crea
  la fila fijando la versión vigente. Solo escribe el técnico asignado, y con la OT en ejecución.
- **Submit (T6)**: `POST /work-orders/{id}/transitions/submit` exige, si la OT lleva checklist, todos
  los ítems `required` respondidos y las tres mediciones no nulas. Si falta algo: 422
  `checklist_incomplete` con `error.missing_items` (códigos, en el orden de la plantilla) y
  `error.missing_measurements` (nombres de campo, en el orden de las mediciones). Sin plantilla, submit
  no cambia. Se evalúa tras el bloqueo de la OT y los controles 403 y 409; un 422 no cambia nada.
- **Pendiente de E5:** si una fila `wo_checklist` guarda una versión de plantilla cuyo archivo ya no
  existe, `load_template` lanza `TemplateNotFoundError` y la API responde 500 genérico. Es un dato
  corrupto, no un caso de uso; se decide su respuesta en E5.
- **Errores**: 401 `unauthorized`; 403 `forbidden` (escritura sin ser el técnico asignado) o
  `csrf_failed`; 404 `work_order_not_found` / `checklist_not_found`; 409 `work_order_not_editable`;
  422 `validation_error`, `invalid_item_code`, `na_not_allowed`. Orden en el PUT: 401/403 de rol y
  422 de forma (FastAPI) -> 404 OT -> 404 plantilla -> 403 -> 409 -> 422 de ítems.
