# Aeris · Decisiones, dudas y lagunas del modelo de datos (T03)

Versión 0.1 · 26/10/2026 · Autor: db-security · Complementa `docs/db/er.md`.

**Todo lo que aparece aquí es PROPUESTA, no decisión.** Nada de este documento está aprobado hasta
que lo diga la fundadora. Cada entrada indica la fuente, qué falta o qué contradice, mi propuesta y si
necesita decisión de la fundadora (**DECIDIR**) o puedo seguir con la propuesta como valor por defecto
(**DEFECTO**). En `er.md`, las marcas `[Pnn]` apuntan a estas entradas.

Fuentes usadas: Definición v1.4 (secciones 4, 5, 7, 9, 10), Maestro v1.6 (secciones 4.1, 6, 7, 12 y
Anexo C), `CLAUDE.md` (§7, §8, §10, §11) y `docs/e0-tareas.md` (1.1 y T03).

## Resumen: preguntas que necesitan decisión de la fundadora

| Id | Pregunta corta | Bloquea |
|---|---|---|
| P01 | La sección 7 enumera 30 tablas, no 25. ¿Confirmas las 30? | Nada; solo el recuento |
| P02 | ¿Añadimos a la migración 0001 las tablas de sesiones y enlaces de un solo uso (auth)? | T05, E1 |
| P09 | ¿Qué se archiva o se borra (equipos dados de baja, clientes particulares, RGPD)? | E2 |
| P14 | ¿Qué valores tiene «uso del edificio»? ¿Se modela la potencia de la instalación? | E2 |
| P15 | ¿Lista de tipologías de equipo y formato de la garantía? ¿Código corto del QR? | E2 |
| P19 | Valores de tipo de respuesta y de respuesta del checklist | E5 |
| P20 | Valores de «criticidad» de la OT; «fecha prevista» con o sin hora; «descripción» además de «motivo» | E3 |
| P21 | Marcas de tiempo: hora del dispositivo y hora de sincronización | E4 |
| P28 | Firma: ¿una por OT? ¿trazo en objeto de almacenamiento? | E6 |
| P31 | Datos personales dentro de `audit_log` y supresión RGPD | E1 |

---

## A. Alcance y convenciones

### P01 · Recuento de entidades: 30 tablas, no 25
- **Fuente:** Definición 7 (29 filas; la fila «checklist_template / template_item» son 2 tablas).
- **Laguna:** el encargo y `e0-tareas.md` hablan de 25 entidades; la sección 7 da 30 tablas. No
  encuentro ninguna entidad que sobre.
- **PROPUESTA:** modelar las 30 (están todas en `er.md`) y corregir «25» en `e0-tareas.md` T03 y en la
  lista de comprobación. **DEFECTO.**

### P02 · Tablas auxiliares de autenticación (fuera de la sección 7)
- **Fuente:** Definición 9 exige refresco rotativo revocable, enlaces de un solo uso (invitación 72 h,
  recuperación 1 h) y bloqueo tras 5 intentos. La sección 7 no tiene dónde guardarlos.
- **PROPUESTA:** dos tablas extra, `auth_session` (refresco rotativo y revocación, solo hash del token)
  y `auth_token` (invitación y recuperación, solo hash, un solo uso), y en `user` los campos
  `failed_login_count` y `locked_until`. Se describen al final de `er.md`, aparte de las 30.
- **Impacto:** Q3 fija la migración 0001 sin ellas. Si no entran en 0001, llegan en E1 antes de
  implementar el login. **DECIDIR** (mi recomendación: E1, para no ampliar T05).
- **CERRADA el 27/10/2026 (fundadora):** `auth_session`, `auth_token` y las columnas
  `failed_login_count` y `locked_until` de `user` se crean en E1, fuera de la migración 0001.

### P03 · Trabajos en segundo plano y estado del informe
- **Fuente:** CLAUDE.md §4 («tabla de trabajos en PostgreSQL o BackgroundTasks»); Definición 10 (PDF en
  segundo plano).
- **Laguna:** no hay tabla de trabajos en la sección 7 ni se ha decidido entre tabla y BackgroundTasks.
- **PROPUESTA:** no modelar tabla de trabajos ahora; decidirlo en el ADR de PDF (T17). Si es tabla,
  será otra tabla auxiliar con `tenant_id`. En `report` dejo `pdf_key` anulable (nulo mientras se genera).
  **DEFECTO.**

### P04 · `tenant` no tiene columna `tenant_id`
- **Fuente:** regla «toda tabla de negocio lleva `tenant_id`»; la sección 7 dice que `tenant` es la raíz.
- **PROPUESTA:** en `tenant` la columna `id` hace de identificador de empresa; la política RLS compara
  `id` con `app.tenant_id`. El rol de la app solo hace SELECT y UPDATE de su propia fila (ajustes y
  logo); el alta de empresas la hace el rol de migraciones o un script interno (Definición 9, punto 1).
  **DEFECTO.**

### P05 · Claves foráneas compuestas con `tenant_id`
- **Riesgo:** una FK simple `customer_id → customer(id)` permite, por un error de aplicación, enlazar
  filas de empresas distintas; RLS no lo evita si el rol privilegiado escribe.
- **PROPUESTA:** en cada tabla de negocio, `UNIQUE (tenant_id, id)` y FKs compuestas
  `(tenant_id, x_id) → x(tenant_id, id)`. Es defensa en profundidad, además de RLS. Coste: índices extra
  pequeños. **DEFECTO** (lo aplico en T05 a las tablas de la migración 0001 y en el resto de etapas).

### P06 · Texto con CHECK en lugar de tipos ENUM de PostgreSQL
- **Motivo:** añadir un valor a un ENUM de PostgreSQL es incómodo de revertir en Alembic, y quitarlo no
  se puede. Con `text` + `CHECK` la migración es reversible.
- **PROPUESTA:** todos los «enum» de `er.md` son `text` con `CHECK (col IN (...))`. Los valores en inglés,
  snake_case. **DEFECTO.**

### P07 · Tablas de solo inserción: `updated_at` y `timestamp_utc`
- **Fuente:** CLAUDE.md §7.1 (4 columnas en toda tabla de negocio) frente a «sin UPDATE» en `audit_log`,
  `wo_signature` y `sync_operation`.
- **Contradicción menor:** `updated_at` nunca cambia en esas tablas. Además `audit_log` ya tiene
  `timestamp_utc`, que duplica a `created_at`.
- **PROPUESTA:** mantener las 4 columnas por uniformidad (con `updated_at = created_at` al insertar y
  sin trigger de actualización). En `audit_log`, `timestamp_utc` es la hora del evento en servidor y
  `created_at` es la de inserción; normalmente coinciden. **DEFECTO.**
- **Candidatas a solo inserción** (hoy no lo son por decisión de la fundadora; las dejo como pregunta):
  `wo_post_sign_change`, `gas_log_entry` (libro de gas), `wo_review`, `wo_note`, `equipment_warning`
  (historial; solo cambia al desactivar) y `report`. **DECIDIR** (recomiendo solo inserción para
  `wo_post_sign_change`, `gas_log_entry` y `wo_review`).
- **CERRADA el 27/10/2026 (fundadora):** se mantienen las 4 columnas estándar en las tablas de solo
  inserción (`updated_at = created_at`). Además de `audit_log`, `wo_signature` y `sync_operation`,
  son de solo inserción `wo_post_sign_change`, `gas_log_entry` y `wo_review`. Se aplica en BD (sin
  UPDATE ni DELETE para el rol de aplicación) cuando esas tablas existan. En `gas_log_entry` las
  correcciones se registran como un asiento nuevo que compensa al anterior, nunca como edición.
  `wo_note`, `equipment_warning` y `report` siguen sin ser de solo inserción.

### P08 · Tablas globales (`checklist_template`, `template_item`)
- **Fuente:** Q2; excepción a CLAUDE.md §7.1.
- **PROPUESTA:**
  - Sin `tenant_id` y sin RLS; el rol de la app solo tiene `SELECT`. Las escribe el rol de migraciones
    cargando `apps/api/seeds/checklists/<plantilla>.v<n>.json`.
  - Conservan `id`, `created_at` y `updated_at` por coherencia. Una plantilla publicada es inmutable;
    un cambio es una versión nueva.
  - Las tablas de empresa que apuntan a ellas (`wo_equipment`, `wo_checklist_answer`) llevan `tenant_id`
    y la FK es simple, ya que el destino no tiene empresa.
  - Documentar en el ADR de RLS (T17) que son lectura global y que no contienen datos de ninguna empresa.
  **DEFECTO.**

### P09 · Borrado lógico, archivado y derecho de supresión
- **Fuente:** la sección 7 solo menciona «activo» en `user`. El prompt del agente pide borrado lógico
  donde haga falta trazabilidad. Maestro 12.9 cita «equipo dado de baja» como motivo de cancelación.
- **Laguna:** no hay campo de baja en equipo, instalación ni cliente.
- **PROPUESTA (no incluida en `er.md` porque no hay fuente):** añadir `archived_at timestamptz NULL` a
  `customer`, `installation`, `equipment` y `refrigerant_circuit` (no se borran; las listas por defecto
  excluyen archivados). Las FKs son `ON DELETE RESTRICT` y la app no tiene `DELETE` sobre tablas de
  negocio. **DECIDIR.**
- **RGPD:** un cliente «particular» es una persona física. Para la supresión (art. 17) propongo anonimizar
  (nombre, NIF, contacto, direcciones) en lugar de borrar, manteniendo informes y partes por obligación
  de conservación; el plazo y la base legal los fija la revisión RGPD antes de E8. **DECIDIR en esa revisión.**

### P10 · Email único en todo Aeris y login
- **Fuente:** Q4; Definición 9, punto 4.
- **PROPUESTA:** índice único sobre `lower(email)` en `user`, sin `tenant_id`. Se evita la extensión
  `citext` para no añadir dependencias. El login usa una función `SECURITY DEFINER` con propietario
  acotado que, dado un email, devuelve solo `id`, `tenant_id`, `password_hash`, `active`,
  `failed_login_count` y `locked_until`; no hay `SELECT` libre sobre `user` sin contexto de empresa.
  Las respuestas de login, invitación y recuperación no deben revelar si el email existe.
  `report_recipient.email` y los emails de contacto de clientes **no** son únicos globalmente.
  **DEFECTO.**

### P33 · Registros que nacen en el móvil y unicidad 1:1
- **Fuente:** CLAUDE.md §7.6; Definición 7.
- **PROPUESTA:** nacen en el dispositivo (UUID cliente): `work_order` (T2), `wo_equipment`, `wo_arrival`,
  `wo_checklist_answer`, `wo_startup_check`, `wo_measurement`, `wo_refrigerant`, `wo_incident`,
  `wo_photo`, `wo_material`, `wo_pause`, `wo_signature`. Para que la sincronización sea idempotente,
  las relaciones 1:1 llevan `UNIQUE` (p. ej. `wo_arrival` por `wo_equipment_id`) y el servidor valida que
  el UUID no pertenezca a otra empresa (la FK compuesta de P05 y RLS lo cubren). Si dos dispositivos
  generasen el mismo UUID, la inserción falla y no se pisa nada. **DEFECTO.**

### P34 · Índices, retención y particionado
- **PROPUESTA:** solo los índices «obvios» de `er.md` (siempre con `tenant_id` primero). No particionar
  `audit_log` ni `sync_operation` en el MVP; revisar al llegar a E7 con volumen real. Retención de
  `sync_operation` (p. ej. purga a 90 días) es una excepción al «sin DELETE» que habría que hacer con el
  rol de mantenimiento, no con el de la app. **DECIDIR en E7**, sin efecto ahora.

### P35 · Datos personales y cifrado
- **PROPUESTA:** inventario de campos con datos personales en `er.md` (marcados «PII»). Cifrado en
  tránsito (TLS) y en reposo (disco y copias del proveedor gestionado en la UE). No propongo cifrado de
  columnas en el MVP, salvo que la revisión RGPD lo pida. `password_hash` es Argon2id; los tokens
  de sesión y de enlaces se guardan solo como hash. **DEFECTO**, a revisar antes de E8.

---

## B. Campos y valores por entidad

### P11 · `user`
- **Fuente:** Definición 7 y 9; Maestro 4.1.
- **PROPUESTA:**
  - `roles text[]` con `CHECK` de valores `admin`, `manager`, `technician`, al menos uno y sin
    repetidos. La jerarquía (el Administrador hereda lo del Gerente) se resuelve en el backend, no en el
    modelo. (Los roles en CLAUDE.md van en español; en el código van en inglés, regla de nombres.)
  - `password_hash` anulable: un usuario invitado que aún no fijó contraseña no tiene hash.
  - `failed_login_count` y `locked_until` (P02).
  - Idioma `es`/`en`; unidad de presión `bar`/`psi`; valores por defecto `es` y `bar`
    (**falta fuente del valor por defecto**).
  - La Definición habla de «nombre»: un solo campo `name`.
  **DEFECTO**, salvo el valor por defecto de idioma y unidad: **DECIDIR**.
- **CERRADA el 27/10/2026 (fundadora):** sin `DEFAULT` en la BD para `language` ni `pressure_unit`; la
  aplicación fija `es` y `bar` al crear el usuario. Además, la tabla se renombra a `app_user` (ver
  «Cierres de T05» al final). `failed_login_count` y `locked_until` quedan para E1 (P02).

### P12 · `credential`
- **Fuente:** Definición 7; Maestro 7.2.
- **Laguna:** la Definición dice «caducidad» y «categoría (gases)»; el Maestro añade que el carné RITE es
  opcional y que el certificado figura en el informe y en el libro de gas.
- **PROPUESTA:**
  - `type`: `gas` o `rite`; `category` obligatoria si `type = gas` (`any_load` o `under_3kg`) y nula si `rite`.
  - Una credencial por tipo y usuario (`UNIQUE (tenant_id, user_id, type)`); las correcciones del
    Administrador van a auditoría, no a una tabla de historial.
  - `expires_on date` anulable (el carné RITE podría no caducar). **No hay fuente**: ¿el RITE caduca?
  - `number` como `text`.
  **DECIDIR** (única credencial por tipo; caducidad del RITE).
- **CERRADA el 27/10/2026 (fundadora):** `UNIQUE (tenant_id, user_id, type)` y `expires_on` anulable.
  Las correcciones del Administrador van a auditoría, sin tabla de historial.

### P13 · `customer`
- **Fuente:** Definición 7 (D22); Maestro 12.1 y panel «Clientes».
- **Laguna:** «contacto» no está definido.
- **PROPUESTA:** `contact_name`, `contact_phone` y `contact_email` (los tres anulables). `tax_id`
  obligatorio si `type = company` (se deduce de «opcional en particulares») y único por empresa
  cuando exista. Sin dirección fiscal (no hay facturación en el MVP). Particular: datos personales (PII).
- **Pregunta de T03:** ¿«Particular» necesita algún campo que la tabla no recoge (teléfono propio, dirección
  de facturación, consentimiento o base legal registrada)? **DECIDIR.**

### P14 · `installation`
- **Fuente:** Definición 7; Maestro 7.1, 7.3.
- **Lagunas:**
  - La dirección no está estructurada. **PROPUESTA:** `address_line`, `postal_code`, `city`, `province`
    (texto, país implícito España; sin geolocalización, «Cómo llegar» se construye desde el texto).
  - «Uso del edificio»: el único valor mencionado es «residencial» (exención <3 kg). **No hay lista.**
    **PROPUESTA:** `building_use` como `text` con CHECK de valores a definir; propongo provisionalmente
    `residential`, `commercial`, `industrial`, `other`. **DECIDIR la lista.**
  - La Definición no incluye nombre de la instalación; es práctico para distinguir varias de un cliente.
    **PROPUESTA:** `name` obligatorio. **DECIDIR.**
  - El Maestro 7.3 dice que la periodicidad RITE depende de la potencia útil nominal de la instalación,
    pero la sección 7 no la guarda. **No la modelo.** Si se quiere para alertas, se añade más adelante.
  - «Contacto» igual que en P13; «contrato» es un texto opcional (`contract_text`).
- **Pregunta de T03:** ¿«Instalación» necesita algún campo más (potencia, referencia interna del cliente)?
  **DECIDIR.**

### P15 · `equipment`
- **Fuente:** Definición 7; Maestro 7.1, 12.2, Anexo C.
- **PROPUESTA y lagunas:**
  - Tipologías: el Anexo C lista split de pared, cassette, conductos, multisplit/VRV, fancoil, enfriadora
    (chiller), UTA, rooftop y «otros». Propongo `wall_split`, `cassette`, `ducted`, `multisplit_vrv`,
    `fancoil`, `chiller`, `ahu`, `rooftop`, `other`. **DECIDIR** si es la lista definitiva (Maestro, fila
    34 de resueltas: «Lista ampliada con Fancoil»).
  - Garantía: sin formato. **PROPUESTA:** `warranty_until date` anulable. **DECIDIR.**
  - `periodicity_months integer` con `CHECK > 0`, por defecto 6 (Maestro 7.3).
  - `qr_token`: opaco, anulable, **único en toda la plataforma** (el QR se resuelve antes de conocer la
    empresa en el enlace). El token no contiene datos. Etiqueta `exterior`, `interior`, `other`.
  - Maestro 12.2 habla de un «código corto legible» bajo el QR. No está en la sección 7.
    **PROPUESTA:** `qr_short_code` anulable y único. **DECIDIR.**
  - «Dado de baja»: ver P09.
  - Coherencia equipo-circuito: el circuito debe pertenecer a la misma instalación; propongo FK
    compuesta `(circuit_id, installation_id)` hacia el circuito (P05).
  - Un fancoil no tiene circuito: `circuit_id` nulo (Definición 7). Una `CHECK` por tipología sería rígida;
    lo valida el backend.

### P16 · `refrigerant_circuit`
- **Fuente:** Definición 5 y 7; Maestro 7.1.
- **PROPUESTA:**
  - Unidad exterior como columnas `outdoor_brand`, `outdoor_model`, `outdoor_serial`, `outdoor_location`.
  - `refrigerant` (texto, p. ej. «R32») y `gwp` (PCA) **copiados al circuito**; no hay catálogo de gases en
    la sección 7. **DECIDIR** si hace falta un catálogo de refrigerantes (que fijaría PCA y anexo). Si no
    se hace, el usuario escribe el PCA y se puede equivocar.
  - Cargas en `numeric(8,3)` kg; `CHECK >= 0`; `additional_charge_reason` obligatorio si hay carga
    adicional > 0 (Definición 5).
  - `total_charge_kg` **columna generada** (placa + adicional), para que no se desincronice. La sección 7 la
    llama «carga total» como campo. tCO2eq **no se guarda** (se calcula; depende del PCA vigente).
  - `annex` `I` o `II` (el anexo se podría deducir del refrigerante; se guarda por la sección 7).
  - `qr_token` anulable con la misma regla que en equipo (P15).
  **DEFECTO**, salvo el catálogo de gases.

### P17 · `equipment_warning`
- **PROPUESTA:** una fila por activación. `active` es redundante con `deactivated_at`; la mantengo porque
  la sección 7 la lista, con `CHECK` de coherencia. Solo una activa por equipo (índice único parcial).
  Texto obligatorio. `activated_by` y `deactivated_by` son FK a `user`. **DEFECTO.**

### P18 · `gas_log_entry`
- **Fuente:** Definición 7; Maestro 7.1.
- **PROPUESTA y lagunas:**
  - Operación: `leak_check`, `charge`, `recovery`, `leak_repair`.
  - «Resultado»: **sin valores definidos** (¿fuga detectada sí/no? ¿texto libre?). **DECIDIR.**
    Propongo `text` libre acotado hasta que se decida.
  - `work_order_id` obligatorio (el libro se alimenta desde `wo_refrigerant`). Si se quisieran asientos
    históricos previos a Aeris, tendría que ser anulable. **DECIDIR.**
  - `certificate_number` se copia en el momento (no se lee del perfil después), porque el número puede
    corregirse o caducar.
  - Fecha como `performed_at timestamptz`.
  - Candidata a solo inserción (P07).

### P19 · `checklist_template` y `template_item`
- **Fuente:** Definición 7 y 11; Maestro Anexo C.
- **Lagunas:**
  - La sección 7 pone «tipología» en la plantilla, pero el Anexo C asigna **una plantilla a varias
    tipologías** (expansión directa cubre split, cassette, conductos y multisplit/VRV). **PROPUESTA:** la
    plantilla tiene `code` (`direct_expansion`, `fancoil`, `chiller`, `generic`) y `typologies text[]`
    con las tipologías a las que se ofrece. **DECIDIR.**
  - «Tipo de respuesta»: **sin valores definidos.** Anexo C sugiere «OK / incidencia», «opcional», «si
    existe» y «campo libre». **PROPUESTA provisional:** `ok_issue_na` (OK / incidencia / no aplica) y
    `free_text`. **DECIDIR** (y fijarlo antes de E5 con la revisión del experto de campo).
  - Las respuestas (`wo_checklist_answer.answer`) heredan los valores anteriores.
  - Clave estable del ítem (`item_key`) para comparar versiones; no está en la sección 7. Propongo añadirla.
  - Solo una versión `active` por `code` (índice único parcial). Texto y ayuda en es y en: columnas
    `text_es`, `text_en`, `help_es`, `help_en` (ayuda anulable).
  - `wo_equipment` guarda `template_code` y `template_version`, con FK compuesta hacia
    `checklist_template(code, version)` (único). Si una OT va sin checklist, ambos son nulos.
- Plantilla «común» del Anexo C (llegada, arranque, mediciones) **no** son ítems: son tablas propias.

### P20 · `work_order`: campos
- **Fuente:** Definición 7; CLAUDE.md §8; Maestro 6, 12.
- **PROPUESTA y lagunas:**
  - `type`: `preventive`, `corrective`, `installation` (CLAUDE.md §3; Maestro 642 «sin Inspección/ITE»).
  - `status`: `pending`, `assigned`, `in_progress`, `pending_approval`, `completed`, `cancelled`. Solo
    cambia por el módulo `work_orders`; el modelo no lo impide por sí solo. Propongo que el rol de la app
    tenga `UPDATE` sobre `work_order` pero que un trigger/regla de CHECK impida saltos inválidos solo si la
    fundadora lo pide (hoy lo garantiza el código y su 100 % de tests).
  - `scheduled_date`: «fecha prevista» sin hora definida. **PROPUESTA:** `date`. **DECIDIR** si necesita hora.
  - «Criticidad» de la OT: **sin valores** (el Maestro solo la nombra en T2). **PROPUESTA provisional:**
    `low`, `medium`, `high`. **DECIDIR.** (Distinta de la «severidad» de incidencia: alta/media/leve.)
  - T2 lista «motivo/avería» y «descripción»; la sección 7 solo tiene «motivo». **PROPUESTA:** `reason`
    y `description` (anulable). **DECIDIR.**
  - `assigned_technician_id` anulable (Pendiente no lo tiene); `CHECK` de que no sea nulo en
    `assigned`, `in_progress`, `pending_approval`, `completed`... no lo propongo: una OT cancelada desde
    Pendiente no tiene técnico, y «No realizada» puede volver a Asignada. Lo valida el backend.
  - `origin_work_order_id` (`ot_origen_id`) anulable; autorreferencia.
  - Motivos: `not_done_reason`, `cancellation_reason` y `cancellation_previous_status`. Quién cancela y
    cuándo (Maestro 6.2, T12) está en `audit_log`, no en columnas nuevas.
  - `unlocked_blocks text[]` con valores `photos`, `measurements`, `observations`, `materials`.
  - Próxima acción: `next_action_type` con `schedule_review`, `create_corrective`, `close_without_action`
    y `leave_to_manager` (esta última sale del Maestro 12.10, no de la sección 7) y `next_action_date`.
  - Excepciones de fotos: `photo_exception` + `photo_exception_reason`; `photos_unavailable` +
    `photos_unavailable_reason` (D43; la marca la pone el gerente y se audita).
  - `result`: `correct`, `correct_with_observations`, `requires_follow_up`, `not_done` (Maestro 12.6).
  - `involves_refrigerant` y `has_checklist` booleanos no nulos.
  - Creada por: `created_by` (usuario). Una OT creada por «Sistema» (T1) tiene `created_by` nulo?
    **DECIDIR**: propongo que sea siempre un usuario (el que confirma la próxima revisión).

### P21 · `work_order`: tiempos
- **Fuente:** Maestro 6.4 («las marcas de tiempo proceden del dispositivo y se conserva también la hora de
  sincronización»), Definición 7 y 5.
- **Laguna:** una sola columna por marca no puede guardar a la vez la hora del dispositivo y la del servidor.
- **PROPUESTA:** las columnas `assigned_at`, `started_at`, `submitted_at`, `closed_at` guardan la **hora del
  dispositivo** cuando el evento ocurre en campo y la del servidor en los demás casos; la hora de sincronización se
  consulta en `sync_operation.received_at`. **DECIDIR** (alternativa: columnas `*_device_at` separadas).
- El tiempo efectivo es minutos: no hay columna en la sección 7. **PROPUESTA:** `effective_minutes integer`
  anulable, que el backend fija al enviar (T6), calculado desde `started_at` menos `wo_pause`. **DECIDIR**
  (alternativa: calcularlo siempre).
- `created_at` sirve como marca de creación.

### P22 · `wo_equipment`
- **PROPUESTA:**
  - `UNIQUE (tenant_id, work_order_id, equipment_id)` y `position integer` (`orden`).
  - Todos los equipos de la OT son de la instalación de la OT (Definición 5): se garantiza con
    `installation_id` redundante en `wo_equipment` y FKs compuestas a `work_order` y a `equipment`
    (ambos con `installation_id`). Alternativa: trigger. **DEFECTO** (FKs).
  - `result` con los valores de P20 menos `not_done`. **DECIDIR** si el resultado por equipo existe con
    esos valores (la sección 7 dice solo «resultado»). `next_review_date date` anulable.

### P23 · `wo_arrival` y `wo_startup_check`
- **PROPUESTA:**
  - `wo_arrival`: `options text[]` con `normal`, `abnormal_compressor_noise`, `visible_fluid_leak`,
    `wont_start`, `degraded_casing`, `other` (Maestro 12.2); `CHECK`: `normal` excluyente y `other`
    exige texto. `equipment_verified_by`: `qr` o `manual` (la verificación manual confirma el nº de serie;
    no hace falta guardarlo aparte). Un registro por `wo_equipment`.
  - `wo_startup_check`: cinco columnas (`start_signal`, `ventilation`, `condensate_drainage`,
    `stability`, `no_visible_leaks`) con valores `ok` o `issue`, anulables hasta que se responden.
    Un registro por `wo_equipment`. Los cinco nombres vienen del Maestro 12.3. **No hay fuente** sobre si
    una incidencia de arranque guarda comentario o se enlaza con `wo_incident`. **DECIDIR.**

### P24 · `wo_measurement`
- **Fuente:** Maestro 12.4.
- **PROPUESTA:**
  - `type`: `supply_temperature` (Inyección), `return_temperature`, `voltage`, `current`, `high_pressure`,
    `low_pressure`, `evaporation_pressure`, `condensation_pressure`.
  - `measurement_point`: selector solo definido para la intensidad (`mains`, `compressor`, `indoor_fan`);
    para el resto, anulable. **DECIDIR** si hace falta más.
  - `unit`: `celsius`, `volt`, `ampere`, `bar`. **Presión:** CLAUDE.md §10 dice bar/PSI como ajuste de usuario
    de visualización. **PROPUESTA:** guardar siempre en bar y convertir al mostrar; `unit` quedaría
    redundante pero la dejo por la sección 7. **DECIDIR.**
  - `numeric(10,3)` para el valor.
  - `CHECK`: si `not_measured` entonces `value` es nulo y hay motivo; si no, `value` no es nulo.
  - `anomalous` booleano (las observaciones obligatorias se validan en el backend).

### P25 · `wo_refrigerant` y `wo_incident`
- `wo_refrigerant`: una fila por OT y circuito (`UNIQUE`). `kg_added` y `kg_recovered` `numeric(8,3) >= 0`;
  `leak_location` texto anulable; `leak_test_passed` booleano anulable. El nº de certificado no se guarda aquí
  (sale del perfil y se copia al libro de gas, P18). **DEFECTO.**
- `wo_incident`:
  - Severidad `high`, `medium`, `low`. Decisión `resolved_in_visit`, `corrective_created`,
    `risk_communicated`, anulable hasta decidir.
  - **Laguna:** «riesgo comunicado» exige motivo (Definición 5, D28), pero la sección 7 no tiene campo de
    motivo. **PROPUESTA:** `decision_reason` (`CHECK`: obligatorio si `risk_communicated`).
  - `linked_work_order_id` obligatorio si `corrective_created`; `decided_by`, `decided_at`.
  **DEFECTO.**

### P26 · `wo_photo`
- **PROPUESTA:** `object_key` (único) con `CHECK` de prefijo `tenant_id || '/'`; `sha256` como `text` de 64
  caracteres hexadecimales en minúscula (`CHECK`); `size_bytes integer > 0`; `captured_at timestamptz`
  (hora del dispositivo); `uploaded boolean` por defecto falso.
  La sección 7 dice «subida (sí/no)». Para depurar subidas, `uploaded_at` anulable sería útil.
  **DECIDIR** si se añade. El `sha256` no se modifica nunca después de insertar (el hash entra en la
  instantánea firmada).

### P27 · `wo_material` y `wo_pause`
- `wo_material`: `quantity numeric(10,2) > 0`; `unit` texto libre (sin catálogo, Maestro 12.6).
- `wo_pause`: `ended_at` nulo mientras la pausa está abierta; `CHECK ended_at > started_at`. Las pausas no
  pueden solaparse (se valida en el backend). **DEFECTO.**

### P28 · `wo_signature`
- **Fuente:** Definición 10; CLAUDE.md §7.8.
- **PROPUESTA y lagunas:**
  - **Snapshot como `text`, no `jsonb`.** El hash se calcula sobre los bytes del JSON canónico; `jsonb`
    reordena claves y normaliza espacios y números, así que no garantiza reproducir los mismos bytes. Se
    guarda el texto exacto (`snapshot_json text`). Si se quiere consultar, una columna `jsonb` adicional
    generada. **DECIDIR.**
  - `snapshot_sha256` como en P26.
  - La imagen del trazo (PNG): **no hay fuente** sobre dónde se guarda. **PROPUESTA:** en almacenamiento de
    objetos (`image_key`, prefijo de empresa), no en la base. Su hash va dentro de la instantánea
    (**falta fuente**: la Definición 10 incluye el hash de fotos, no el del trazo). **DECIDIR.**
  - `signer_name` y `signer_role` (cargo): datos personales (PII).
  - `signed_at` (hora del dispositivo). Versión del formato de la instantánea (`snapshot_version integer`):
    no está en la sección 7, pero hace falta para poder recalcular el hash años después. **DECIDIR.**
  - Una firma por OT: tras subsanación no se firma de nuevo (Definición 10, punto 4), así que
    `UNIQUE (tenant_id, work_order_id)`. Si la fundadora quiere permitir re-firma, se quita. **DECIDIR.**
  - Solo inserción: el rol de la app sin `UPDATE` ni `DELETE`; además un trigger que lo rechace por si el
    rol cambia. Sin técnico firmante propio: se deduce del `assigned_technician_id` en el momento (se
    incluye dentro de la instantánea).
- **CERRADA el 27/10/2026 (fundadora):**
  - Una única firma por OT, la del cliente: `UNIQUE (tenant_id, work_order_id)`, sin re-firma.
  - `snapshot_json` como `text`; `snapshot_version integer` añadido.
  - Trazo en el almacenamiento de objetos (`image_key`, prefijo de empresa), con su hash dentro de la
    instantánea.
  - Si el cliente no firma (ausente o se niega), la OT puede cerrarse y enviarse solo si el técnico
    registra el motivo obligatorio de la ausencia de firma. Ese motivo queda en la trazabilidad y
    aparece en el informe. **Pendiente para E6** (cuando llegue `wo_signature`): dónde se guarda el
    motivo y sus valores.

### P29 · `wo_post_sign_change`, `wo_note`, `wo_review`
- `wo_post_sign_change`: `field` (nombre de campo), `old_value` y `new_value` en `jsonb` (valores de tipos
  distintos), `author_id`, `reason` obligatorio (Maestro 12.8), fecha = `created_at`. Se enlaza a la OT, no a
  la firma (solo hay una).
- `wo_note`: `author_id`, `body` texto no vacío. Solo el Gerente, post-cierre (Maestro 6.1). Sin edición
  (ver P07).
- `wo_review`: `type` `approval` o `fix_request`; `reason` obligatorio si `fix_request`;
  `unlocked_blocks text[]` solo en `fix_request`. Los rechazos de una «No realizada» (cancelar o
  reprogramar) **no** están en la sección 7; quedan en `audit_log`. **DECIDIR** si deben ser tipos
  de `wo_review`.

### P30 · `report`
- **PROPUESTA:** `type` `provisional` o `final`; `pdf_key` anulable (P03); `generated_at` anulable;
  `sent_to text[]` (direcciones, PII) y `sent_at` anulable. **Laguna:** tras una subsanación se
  regenera el provisional, y puede haber reenvíos; no hay fuente sobre versiones. **PROPUESTA:** sin
  `UNIQUE`, varias filas por OT y tipo; la más reciente por `generated_at` es la vigente; el definitivo
  se limita a uno por OT con índice único parcial. **DECIDIR.**

### P31 · `audit_log`
- **Fuente:** CLAUDE.md §7.5; Maestro 12.12.
- **PROPUESTA:**
  - `user_id` anulable para acciones del sistema (p. ej. T1 «Sistema», aprobación automática).
    **DECIDIR.**
  - `entity` texto (nombre de la tabla) y `entity_id` uuid sin FK (la entidad puede ser de cualquier tabla).
  - `action_type` texto; lista cerrada **por definir** en E1.
  - `delta_payload jsonb` con `{field_changed, old_value, new_value}`.
  - **RGPD:** el payload puede contener datos personales (nombre, email, texto de motivos). Conflicto con la
    supresión. **PROPUESTA:** no guardar valores de datos personales en el delta cuando se pueda guardar una
    referencia (`entity_id`), y al anonimizar un interesado, reescribir esos campos mediante una función
    del rol de mantenimiento, documentada, que es la única excepción al «sin UPDATE». **DECIDIR**
    en la revisión RGPD.
  - Índices por `(tenant_id, entity, entity_id, timestamp_utc)` y `(tenant_id, timestamp_utc)`.
  - Sin FK a `user` con `ON DELETE CASCADE`; solo `RESTRICT` (los usuarios no se borran).

### P32 · `sync_operation`
- **Fuente:** Definición 7 y 8; CLAUDE.md §7.6.
- **PROPUESTA y lagunas:**
  - `id` propio generado en servidor y `op_id` (el UUID del dispositivo) con `UNIQUE (tenant_id, op_id)`
    para la idempotencia. Si prefieres `id = op_id`, se simplifica.
  - `device_id text` (identificador estable del dispositivo, generado por la app; sin datos del usuario).
  - `result`: **sin valores definidos.** Propongo `applied`, `duplicate`, `rejected`, más `error_code text`
    anulable (CLAUDE.md §7.6: «código claro»). **DECIDIR** la lista de códigos en E4.
  - `received_at timestamptz`. Solo inserción: el resultado se conoce en la misma transacción que la inserta.
    **DEFECTO.**

## Cierres de T05 (27/10/2026)

Decisiones de la fundadora sobre `docs/db/t05-propuesta-0001.md`. El texto original de cada entrada se
conserva; estas decisiones están **CERRADAS el 27/10/2026**.

- **P11 (CERRADA):** sin `DEFAULT` en BD para `language` ni `pressure_unit`; la app fija `es` / `bar`.
- **P12 (CERRADA):** `UNIQUE (tenant_id, user_id, type)` y `expires_on` anulable.
- **Trigger contra UPDATE/DELETE (CERRADA):** `audit_log` y `sync_operation` solo con permisos y RLS,
  sin trigger. El trigger de `wo_signature` se decide en E6.
- **Reparto T05/T06 (CERRADA):** las políticas RLS van en la migración 0001 (T05). T06 conserva la
  dependencia de FastAPI que hace `SET LOCAL` desde el token, el test a nivel HTTP (un `tenant_id` en el
  cuerpo se ignora) y la nota para el ADR de RLS.
- **Renombrado de `user` a `app_user` (CERRADA):** evita que `SELECT * FROM user` sin comillas devuelva el
  rol actual de PostgreSQL (`user` es palabra reservada). Donde este documento y `er.md` dicen `user`
  como tabla, léase `app_user`.
- **Columnas de clave foránea hacia `app_user`:** se mantiene `user_id` (no `app_user_id`). Motivo: la
  convención de `er.md` §0 no obliga a nombrar la columna como la tabla, `CLAUDE.md` §7.5 fija `user_id`
  para `audit_log`, y `user_id` expresa el concepto de dominio. Las FK con rol propio (`technician_id`,
  `author_id`, `created_by`) no cambian.
- **Roles (interpretación a confirmar):** «aeris_dev solo para migraciones» se aplica así: `aeris_dev`
  (superusuario del contenedor) solo aprovisiona los roles; las migraciones las ejecuta `aeris_owner`
  (sin superusuario ni BYPASSRLS) y la API conecta como `aeris_app`.
