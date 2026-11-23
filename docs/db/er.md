# Aeris · Modelo entidad-relación (T03)

Versión 0.1 · 26/10/2026 · Autor: db-security · Fuente: Definición del Aplicativo v1.4, sección 7
(con 4, 5, 9 y 10), Maestro v1.6 (4.1, 6, 7, 12, Anexo C) y `CLAUDE.md` §7, §8, §10, §11.

Actualización 10/11/2026 (S1): las migraciones 0002 y 0003 añaden `failed_login_count` y `locked_until` a
`app_user`, la tabla `auth_session` y las funciones de autenticación (secciones 2.2, 5 y 6).

Esto es un **diseño**. Actualización 27/10/2026: la migración 0001 (T05) ya existe
(`apps/api/migrations/versions/0001_initial.py`) y la tabla `user` se llama **`app_user`** en la base de
datos (`user` es palabra reservada de PostgreSQL); en este documento, «user» como tabla equivale a
`app_user`. Las columnas de clave foránea hacia ella siguen llamándose `user_id`. La migración 0001 solo
incluye `tenant`, `app_user`, `credential`, `audit_log`, `sync_operation` y una tabla de prueba para RLS; el resto llega en su
etapa. Las dudas y supuestos están en `docs/db/decisiones-modelo.md`; las marcas `[Pnn]` de este
documento apuntan allí y **son propuestas, no decisiones**.

## 0. Convenciones

- Son **30 tablas**: las 29 filas de la sección 7, con `checklist_template` y `template_item` separadas [P01].
- **Cuatro columnas comunes** en toda tabla de negocio (se repiten en cada tabla para poder revisarlas):
  `id uuid PK`, `tenant_id uuid NOT NULL FK → tenant(id)`, `created_at timestamptz NOT NULL DEFAULT now()`,
  `updated_at timestamptz NOT NULL DEFAULT now()`. Excepciones: `tenant` (su `id` es la empresa [P04]) y las
  dos tablas globales (sin `tenant_id` [P08]).
- UUID: `id` lo genera el servidor, salvo en las tablas que nacen en el móvil, donde lo genera el
  dispositivo [P33] (columna «Móvil» en el resumen).
- Fechas `timestamptz` en UTC; fechas sin hora `date`; tiempo en minutos (`integer`); cargas en kg
  (`numeric(8,3)`).
- «Enums»: `text` con `CHECK (col IN (...))`, valores en inglés [P06].
- FKs compuestas `(tenant_id, x_id) → x(tenant_id, id)` en todas las tablas de negocio, con
  `UNIQUE (tenant_id, id)` en el destino [P05]. En las tablas de abajo escribo la FK simple (`→ x`) por
  legibilidad; implica la compuesta. Todas las FKs son `ON DELETE RESTRICT` [P09].
- Todos los índices compuestos de consulta empiezan por `tenant_id`.
- Marcas: **SI** = solo inserción (la app sin `UPDATE` ni `DELETE`); **PII** = datos personales; **G** =
  tabla global sin `tenant_id`.

### Resumen de las 30 tablas

| # | Tabla | Módulo | Móvil | Notas |
|---|---|---|---|---|
| 1 | `tenant` | tenants | no | Raíz; sin `tenant_id` propio |
| 2 | `user` | users | no | PII |
| 3 | `credential` | users | no | Solo el admin corrige |
| 4 | `customer` | customers | no | PII (particulares) |
| 5 | `installation` | customers | no | |
| 6 | `report_recipient` | customers | no | PII |
| 7 | `equipment` | equipment | no | |
| 8 | `refrigerant_circuit` | compliance | no | |
| 9 | `equipment_warning` | equipment | no | |
| 10 | `gas_log_entry` | compliance | no | Candidata a SI [P07] |
| 11 | `checklist_template` | checklists | no | **G**, solo SELECT |
| 12 | `template_item` | checklists | no | **G**, solo SELECT |
| 13 | `work_order` | work_orders | sí (T2) | Estado solo por transiciones |
| 14 | `wo_equipment` | work_orders | sí | |
| 15 | `wo_arrival` | work_orders | sí | |
| 16 | `wo_checklist_answer` | checklists | sí | |
| 17 | `wo_startup_check` | work_orders | sí | |
| 18 | `wo_measurement` | work_orders | sí | |
| 19 | `wo_refrigerant` | compliance | sí | |
| 20 | `wo_incident` | work_orders | sí | |
| 21 | `wo_photo` | evidence | sí | |
| 22 | `wo_material` | work_orders | sí | |
| 23 | `wo_pause` | work_orders | sí | |
| 24 | `wo_signature` | signatures | sí | **SI**, PII |
| 25 | `wo_post_sign_change` | signatures | no | Candidata a SI [P07] |
| 26 | `wo_note` | work_orders | no | |
| 27 | `wo_review` | work_orders | no | Candidata a SI [P07] |
| 28 | `report` | reports | no | PII (`sent_to`) |
| 29 | `audit_log` | audit | no | **SI** |
| 30 | `sync_operation` | sync | no | **SI** |

Más, **fuera de las 30** [P02]: `auth_session`, ya creada por la migración 0002 (sección 5), y `auth_token`,
solo propuesta (sección 5).

---

## 1. Diagramas

Un diagrama por módulo para que sean legibles. Solo se muestran claves y relaciones; los campos están
en las tablas de la sección 2. Las entidades de otros módulos aparecen sin atributos.

### 1.1 tenants y users

```mermaid
erDiagram
  tenant ||--o{ user : "tiene"
  user ||--o{ credential : "tiene"
  tenant {
    uuid id PK
    text name
    text tax_id
  }
  user {
    uuid id PK "tabla app_user"
    uuid tenant_id FK
    text email "UNIQUE global"
  }
  credential {
    uuid id PK
    uuid tenant_id FK
    uuid user_id FK
  }
```

### 1.2 customers, equipment y compliance

```mermaid
erDiagram
  customer ||--o{ installation : "tiene"
  customer ||--o{ report_recipient : "destinatarios"
  installation ||--o{ refrigerant_circuit : "tiene"
  installation ||--o{ equipment : "tiene"
  refrigerant_circuit |o--o{ equipment : "agrupa"
  equipment ||--o{ equipment_warning : "historial"
  refrigerant_circuit ||--o{ gas_log_entry : "libro de gas"
  user ||--o{ equipment_warning : "activa o desactiva"
  user ||--o{ gas_log_entry : "tecnico"
  work_order ||--o{ gas_log_entry : "origen"
```

### 1.3 work orders

```mermaid
erDiagram
  installation ||--o{ work_order : "se interviene en"
  user |o--o{ work_order : "tecnico asignado"
  user ||--o{ work_order : "creada por"
  work_order |o--o{ work_order : "ot_origen"
  work_order ||--|{ wo_equipment : "incluye"
  equipment ||--o{ wo_equipment : "se revisa en"
  checklist_template |o--o{ wo_equipment : "plantilla code+version"
  wo_equipment ||--o| wo_arrival : "llegada"
  wo_equipment ||--o| wo_startup_check : "arranque"
  wo_equipment ||--o{ wo_checklist_answer : "respuestas"
  template_item ||--o{ wo_checklist_answer : "item"
  wo_equipment ||--o{ wo_measurement : "mediciones"
  wo_equipment ||--o{ wo_incident : "incidencias"
  work_order |o--o{ wo_incident : "correctiva vinculada"
  work_order ||--o{ wo_refrigerant : "refrigerante"
  refrigerant_circuit ||--o{ wo_refrigerant : "circuito"
  work_order ||--o{ wo_material : "materiales"
  work_order ||--o{ wo_pause : "pausas"
  work_order ||--o{ wo_note : "notas post-cierre"
  work_order ||--o{ wo_review : "decisiones del gerente"
  user ||--o{ wo_note : "autor"
  user ||--o{ wo_review : "autor"
```

### 1.4 checklists globales

```mermaid
erDiagram
  checklist_template ||--|{ template_item : "items"
  checklist_template {
    uuid id PK
    text code
    int version
  }
  template_item {
    uuid id PK
    uuid template_id FK
  }
```

### 1.5 evidence, signature y report

```mermaid
erDiagram
  work_order ||--o{ wo_photo : "fotos"
  wo_equipment |o--o{ wo_photo : "foto de equipo"
  work_order ||--o| wo_signature : "firma (SI)"
  work_order ||--o{ wo_post_sign_change : "cambios tras firmar"
  work_order ||--o{ report : "informes"
  user ||--o{ wo_post_sign_change : "autor"
```

### 1.6 sync y audit

```mermaid
erDiagram
  tenant ||--o{ audit_log : "registra (SI)"
  user |o--o{ audit_log : "autor"
  tenant ||--o{ sync_operation : "recibe (SI)"
  user ||--o{ sync_operation : "envia"
```

---

## 2. Tablas

Abreviaturas de la columna «Nulo»: **NN** = NOT NULL; **N** = admite nulo. Los índices son únicamente los
obvios; se afinarán con las consultas reales.

### 2.1 `tenant` (empresa) · módulo tenants

Raíz del aislamiento. No lleva `tenant_id` propio: `id` es el tenant [P04]. Política RLS: `id = app.tenant_id`.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `name` | text | NN | no vacío |
| `tax_id` | text | NN | CIF; UNIQUE |
| `logo_key` | text | N | clave del objeto (prefijo `{tenant_id}/`) |
| `auto_approval_enabled` | boolean | NN | por defecto false; solo lo cambia un Administrador (ajuste «Aprobación automática») |
| `created_at` | timestamptz | NN | por defecto now() |
| `updated_at` | timestamptz | NN | por defecto now() |

Índices: PK; UNIQUE (`tax_id`).

### 2.2 `user` (en BD: `app_user`) · módulo users · PII [P10, P11]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `name` | text | NN | |
| `email` | text | NN | **UNIQUE global** sobre `lower(email)`, sin `tenant_id` |
| `password_hash` | text | N | Argon2id; nulo hasta aceptar la invitación |
| `active` | boolean | NN | por defecto true; se desactiva, no se borra |
| `roles` | text[] | NN | CHECK: no vacío, sin repetidos, valores de `admin`, `manager`, `technician` |
| `language` | text | NN | CHECK `es`, `en`; sin DEFAULT en BD (la app fija `es`) [P11, cerrada 27/10/2026] |
| `pressure_unit` | text | NN | CHECK `bar`, `psi`; sin DEFAULT en BD (la app fija `bar`) [P11] |
| `failed_login_count` | integer | NN | por defecto 0; CHECK `app_user_failed_login_count_valid` (>= 0). Migración 0002 |
| `locked_until` | timestamptz | N | fin del bloqueo temporal (15 min tras el 5.º fallo). Migración 0002 |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`lower(email)`); UNIQUE (`tenant_id`, `id`); (`tenant_id`, `active`).
Acceso previo al login solo por función de permiso acotado (Q4). Desde la 0002 (PD1), `aeris_app` no
puede escribir `password_hash`, `failed_login_count` ni `locked_until`: ver la sección 6.

### 2.3 `credential` · módulo users [P12, cerrada 27/10/2026]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `user_id` | uuid | NN | FK → app_user (compuesta con `tenant_id`) |
| `type` | text | NN | CHECK `gas`, `rite` |
| `number` | text | NN | no editable en la OT; solo el Administrador lo corrige (auditado) |
| `category` | text | N | CHECK `any_load`, `under_3kg`; obligatoria si `type = gas`, nula si `rite` |
| `expires_on` | date | N | caducidad |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`tenant_id`, `user_id`, `type`); (`tenant_id`, `expires_on`) para el aviso a 30 días.

### 2.4 `customer` · módulo customers · PII [P13]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `type` | text | NN | CHECK `company`, `individual` |
| `name` | text | NN | razón social o nombre |
| `tax_id` | text | N | obligatorio si `company` (CHECK); UNIQUE (`tenant_id`, `tax_id`) cuando no es nulo |
| `contact_name` | text | N | |
| `contact_phone` | text | N | |
| `contact_email` | text | N | |
| `report_language` | text | NN | CHECK `es`, `en` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `name`).

### 2.5 `installation` · módulo customers [P14]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `customer_id` | uuid | NN | FK → customer |
| `name` | text | NN | **propuesta**, no está en la sección 7 |
| `address_line` | text | NN | |
| `postal_code` | text | N | |
| `city` | text | N | |
| `province` | text | N | |
| `building_use` | text | NN | CHECK, lista por decidir (provisional: `residential`, `commercial`, `industrial`, `other`) |
| `contact_name` | text | N | |
| `contact_phone` | text | N | |
| `access_notes` | text | N | |
| `contract_text` | text | N | texto opcional |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `customer_id`).

### 2.6 `report_recipient` · módulo customers · PII

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `customer_id` | uuid | NN | FK → customer |
| `name` | text | NN | |
| `email` | text | NN | formato validado en la app |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`tenant_id`, `customer_id`, `lower(email)`).

### 2.7 `equipment` · módulo equipment [P15]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `installation_id` | uuid | NN | FK → installation |
| `circuit_id` | uuid | N | FK compuesta (`circuit_id`, `installation_id`) → refrigerant_circuit; nulo en un fancoil |
| `typology` | text | NN | CHECK `wall_split`, `cassette`, `ducted`, `multisplit_vrv`, `fancoil`, `chiller`, `ahu`, `rooftop`, `other` (lista por confirmar) |
| `brand` | text | N | |
| `model` | text | N | |
| `serial_number` | text | N | confirmación manual en llegada |
| `location` | text | N | |
| `warranty_until` | date | N | formato por decidir |
| `periodicity_months` | integer | NN | por defecto 6; CHECK > 0 |
| `qr_token` | text | N | opaco; UNIQUE global cuando no es nulo |
| `qr_short_code` | text | N | **propuesta** (Maestro 12.2); UNIQUE global cuando no es nulo |
| `qr_label_location` | text | N | CHECK `exterior`, `interior`, `other` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `installation_id`); (`tenant_id`, `circuit_id`); UNIQUE (`qr_token`) parcial;
UNIQUE (`tenant_id`, `id`, `installation_id`) para las FKs compuestas de `wo_equipment`.

### 2.8 `refrigerant_circuit` · módulo compliance [P16]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `installation_id` | uuid | NN | FK → installation; UNIQUE (`id`, `installation_id`) |
| `outdoor_brand` | text | N | |
| `outdoor_model` | text | N | |
| `outdoor_serial` | text | N | |
| `outdoor_location` | text | N | |
| `refrigerant` | text | NN | p. ej. «R32» (sin catálogo) |
| `gwp` | numeric(8,2) | NN | PCA; CHECK >= 0 |
| `nameplate_charge_kg` | numeric(8,3) | NN | CHECK >= 0 |
| `additional_charge_kg` | numeric(8,3) | NN | por defecto 0; CHECK >= 0 |
| `additional_charge_reason` | text | N | obligatorio si `additional_charge_kg > 0` (CHECK) |
| `total_charge_kg` | numeric(8,3) | NN | **columna generada** = placa + adicional |
| `hermetic` | boolean | NN | |
| `leak_detection` | boolean | NN | |
| `annex` | text | NN | CHECK `I`, `II` |
| `qr_token` | text | N | opaco; UNIQUE global cuando no es nulo |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

tCO2eq y frecuencia de control de fugas **no se guardan**: se calculan (total × PCA / 1000), y se muestran como orientativas.
Índices: (`tenant_id`, `installation_id`).

### 2.9 `equipment_warning` · módulo equipment [P17]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `equipment_id` | uuid | NN | FK → equipment |
| `active` | boolean | NN | CHECK coherente con `deactivated_at` |
| `text` | text | NN | no vacío |
| `activated_by` | uuid | NN | FK → user |
| `activated_at` | timestamptz | NN | |
| `deactivated_by` | uuid | N | FK → user; no nulo si `active = false` |
| `deactivated_at` | timestamptz | N | |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE parcial (`tenant_id`, `equipment_id`) WHERE `active`; (`tenant_id`, `equipment_id`, `activated_at`).

### 2.10 `gas_log_entry` · módulo compliance [P18]

Candidata a solo inserción [P07].

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `circuit_id` | uuid | NN | FK → refrigerant_circuit |
| `work_order_id` | uuid | NN | FK → work_order |
| `performed_at` | timestamptz | NN | |
| `operation` | text | NN | CHECK `leak_check`, `charge`, `recovery`, `leak_repair` |
| `kg_added` | numeric(8,3) | NN | por defecto 0; CHECK >= 0 |
| `kg_recovered` | numeric(8,3) | NN | por defecto 0; CHECK >= 0 |
| `result` | text | N | valores por definir |
| `technician_id` | uuid | NN | FK → user |
| `certificate_number` | text | NN | copia del número en ese momento |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `circuit_id`, `performed_at`); (`tenant_id`, `work_order_id`).

### 2.11 `checklist_template` · módulo checklists · **G** [P08, P19]

**Excepción a CLAUDE.md §7.1**: sin `tenant_id` ni RLS. Rol de la app: **solo SELECT**. Las escribe el rol de
migraciones desde `apps/api/seeds/checklists/<plantilla>.v<n>.json`. Una plantilla publicada es inmutable.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `code` | text | NN | CHECK `direct_expansion`, `fancoil`, `chiller`, `generic` |
| `version` | integer | NN | CHECK > 0 |
| `typologies` | text[] | NN | tipologías de equipo a las que se ofrece |
| `active` | boolean | NN | |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`code`, `version`); UNIQUE parcial (`code`) WHERE `active`.

### 2.12 `template_item` · módulo checklists · **G** [P19]

Misma excepción y mismos permisos que la anterior.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `template_id` | uuid | NN | FK → checklist_template |
| `item_key` | text | NN | clave estable entre versiones (**propuesta**) |
| `text_es` | text | NN | |
| `text_en` | text | NN | |
| `help_es` | text | N | |
| `help_en` | text | N | |
| `answer_type` | text | NN | CHECK, valores por definir (provisional: `ok_issue_na`, `free_text`) |
| `required` | boolean | NN | |
| `position` | integer | NN | orden |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`template_id`, `item_key`); UNIQUE (`template_id`, `position`).

### 2.13 `work_order` · módulo work_orders [P20, P21]

El estado **no es editable por PATCH**: solo lo cambia el módulo `work_orders` mediante las acciones de transición.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; lo genera el móvil en T2 |
| `tenant_id` | uuid | NN | FK → tenant |
| `installation_id` | uuid | NN | FK → installation; UNIQUE (`tenant_id`, `id`, `installation_id`) |
| `type` | text | NN | CHECK `preventive`, `corrective`, `installation` |
| `status` | text | NN | CHECK `pending`, `assigned`, `in_progress`, `pending_approval`, `completed`, `cancelled` |
| `assigned_technician_id` | uuid | N | FK → user |
| `scheduled_date` | date | N | ¿con hora? por decidir |
| `involves_refrigerant` | boolean | NN | |
| `has_checklist` | boolean | NN | |
| `criticality` | text | N | CHECK, valores por definir (provisional `low`, `medium`, `high`) |
| `reason` | text | N | motivo / avería |
| `description` | text | N | **propuesta** (Maestro 6.2, T2) |
| `origin_work_order_id` | uuid | N | FK → work_order (`ot_origen_id`) |
| `created_by` | uuid | NN | FK → user |
| `assigned_at` | timestamptz | N | |
| `started_at` | timestamptz | N | |
| `submitted_at` | timestamptz | N | envío |
| `closed_at` | timestamptz | N | |
| `effective_minutes` | integer | N | **propuesta**; CHECK >= 0; lo fija el backend al enviar |
| `result` | text | N | CHECK `correct`, `correct_with_observations`, `requires_follow_up`, `not_done` |
| `technical_notes` | text | N | observaciones técnicas |
| `next_action_type` | text | N | CHECK `schedule_review`, `create_corrective`, `close_without_action`, `leave_to_manager` |
| `next_action_date` | date | N | |
| `photo_exception` | boolean | NN | por defecto false |
| `photo_exception_reason` | text | N | obligatorio si `photo_exception` |
| `photos_unavailable` | boolean | NN | por defecto false |
| `photos_unavailable_reason` | text | N | obligatorio si `photos_unavailable` |
| `not_done_reason` | text | N | obligatorio si `result = not_done` |
| `cancellation_reason` | text | N | obligatorio si `status = cancelled` |
| `cancellation_previous_status` | text | N | mismos valores que `status`; obligatorio si `status = cancelled` |
| `unlocked_blocks` | text[] | NN | por defecto vacío; valores `photos`, `measurements`, `observations`, `materials` |
| `created_at` | timestamptz | NN | marca de creación |
| `updated_at` | timestamptz | NN | |

CHECK adicionales: `origin_work_order_id <> id`. Índices: (`tenant_id`, `status`, `scheduled_date`);
(`tenant_id`, `assigned_technician_id`, `status`); (`tenant_id`, `installation_id`);
(`tenant_id`, `origin_work_order_id`).

### 2.14 `wo_equipment` · módulo work_orders [P22]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; lo genera el móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK compuesta (`work_order_id`, `installation_id`) → work_order |
| `equipment_id` | uuid | NN | FK compuesta (`equipment_id`, `installation_id`) → equipment |
| `installation_id` | uuid | NN | redundante; garantiza que todos los equipos son de la instalación de la OT |
| `position` | integer | NN | orden; CHECK > 0 |
| `template_code` | text | N | nulo si la OT va sin checklist |
| `template_version` | integer | N | FK compuesta (`template_code`, `template_version`) → checklist_template; ambos nulos o ambos presentes |
| `result` | text | N | CHECK `correct`, `correct_with_observations`, `requires_follow_up` |
| `next_review_date` | date | N | |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`tenant_id`, `work_order_id`, `equipment_id`); (`tenant_id`, `equipment_id`) para el historial por equipo.

### 2.15 `wo_arrival` · módulo work_orders [P23]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `wo_equipment_id` | uuid | NN | FK → wo_equipment; UNIQUE |
| `options` | text[] | NN | CHECK: no vacío; valores `normal`, `abnormal_compressor_noise`, `visible_fluid_leak`, `wont_start`, `degraded_casing`, `other`; `normal` excluyente |
| `other_text` | text | N | obligatorio si `options` contiene `other` |
| `equipment_verified_by` | text | NN | CHECK `qr`, `manual` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

### 2.16 `wo_checklist_answer` · módulo checklists [P19]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `wo_equipment_id` | uuid | NN | FK → wo_equipment |
| `template_item_id` | uuid | NN | FK → template_item (tabla global) |
| `answer` | text | N | valores por definir |
| `comment` | text | N | |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`tenant_id`, `wo_equipment_id`, `template_item_id`).

### 2.17 `wo_startup_check` · módulo work_orders [P23]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `wo_equipment_id` | uuid | NN | FK → wo_equipment; UNIQUE |
| `start_signal` | text | N | CHECK `ok`, `issue` |
| `ventilation` | text | N | CHECK `ok`, `issue` |
| `condensate_drainage` | text | N | CHECK `ok`, `issue` |
| `stability` | text | N | CHECK `ok`, `issue` |
| `no_visible_leaks` | text | N | CHECK `ok`, `issue` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

### 2.18 `wo_measurement` · módulo work_orders [P24]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `wo_equipment_id` | uuid | NN | FK → wo_equipment |
| `type` | text | NN | CHECK `supply_temperature`, `return_temperature`, `voltage`, `current`, `high_pressure`, `low_pressure`, `evaporation_pressure`, `condensation_pressure` |
| `value` | numeric(10,3) | N | nulo solo si `not_measured` |
| `unit` | text | NN | CHECK `celsius`, `volt`, `ampere`, `bar` |
| `measurement_point` | text | N | CHECK `mains`, `compressor`, `indoor_fan` (definido para la intensidad) |
| `not_measured` | boolean | NN | por defecto false |
| `not_measured_reason` | text | N | obligatorio si `not_measured`; CHECK de coherencia con `value` |
| `anomalous` | boolean | NN | por defecto false |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `wo_equipment_id`).

### 2.19 `wo_refrigerant` · módulo compliance [P25]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `circuit_id` | uuid | NN | FK → refrigerant_circuit |
| `kg_added` | numeric(8,3) | NN | por defecto 0; CHECK >= 0 |
| `kg_recovered` | numeric(8,3) | NN | por defecto 0; CHECK >= 0 |
| `leak_location` | text | N | |
| `leak_test_passed` | boolean | N | |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: UNIQUE (`tenant_id`, `work_order_id`, `circuit_id`). Genera filas del libro de gas.

### 2.20 `wo_incident` · módulo work_orders [P25]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `wo_equipment_id` | uuid | NN | FK → wo_equipment |
| `description` | text | NN | |
| `severity` | text | NN | CHECK `high`, `medium`, `low` |
| `decision` | text | N | CHECK `resolved_in_visit`, `corrective_created`, `risk_communicated` |
| `decision_reason` | text | N | **propuesta**; obligatorio si `risk_communicated` |
| `linked_work_order_id` | uuid | N | FK → work_order; obligatorio si `corrective_created` |
| `decided_by` | uuid | N | FK → user |
| `decided_at` | timestamptz | N | `decision`, `decided_by` y `decided_at` van juntos (CHECK) |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `wo_equipment_id`); (`tenant_id`, `severity`, `decision`) para incidencias abiertas.

### 2.21 `wo_photo` · módulo evidence [P26]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `wo_equipment_id` | uuid | N | FK → wo_equipment |
| `object_key` | text | NN | UNIQUE; CHECK empieza por `tenant_id/` |
| `sha256` | text | NN | CHECK 64 hexadecimales en minúscula; inmutable |
| `size_bytes` | integer | NN | CHECK > 0 |
| `captured_at` | timestamptz | NN | hora del dispositivo |
| `uploaded` | boolean | NN | por defecto false |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`); (`tenant_id`, `work_order_id`) WHERE NOT `uploaded` (fotos pendientes).

**V0 (migración 0010, S6).** La tabla real difiere del diseño de arriba porque la foto entra por la
API y no por URL firmada: `object_key` → `storage_key`; sin `uploaded` (toda fila ya está subida);
sin `wo_equipment_id` (fotos libres por OT); más `content_type` (solo `image/jpeg`), `width`, `height`,
`captured_at_source` (`device` o `upload`) y `uploaded_by`. `created_at` es la hora de subida.
UNIQUE (`tenant_id`, `work_order_id`, `sha256`): una foto no se sube dos veces a la misma OT.
`aeris_app`: SELECT, INSERT y DELETE (borrar antes de firmar, decidido por la API y auditado);
nunca UPDATE.

### 2.22 `wo_material` · módulo work_orders

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `description` | text | NN | |
| `quantity` | numeric(10,2) | NN | CHECK > 0 |
| `unit` | text | NN | texto libre |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`).

### 2.23 `wo_pause` · módulo work_orders [P27]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `started_at` | timestamptz | NN | |
| `ended_at` | timestamptz | N | nulo si sigue abierta; CHECK `ended_at > started_at` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`).

### 2.24 `wo_signature` · módulo signatures · **SI** · PII [P28]

Solo inserción: el rol de la app sin `UPDATE` ni `DELETE` (y un trigger de defensa). Una firma por OT.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; móvil |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order; UNIQUE (`tenant_id`, `work_order_id`) |
| `signer_name` | text | NN | PII |
| `signer_role` | text | NN | cargo |
| `image_key` | text | NN | PNG del trazo en almacenamiento de objetos; CHECK prefijo `tenant_id/` |
| `signed_at` | timestamptz | NN | hora del dispositivo |
| `snapshot_json` | text | NN | JSON canónico exacto (no jsonb) |
| `snapshot_version` | integer | NN | **propuesta**: versión del formato |
| `snapshot_sha256` | text | NN | CHECK 64 hexadecimales; el servidor lo recalcula y rechaza si no coincide |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | no cambia nunca |

### 2.25 `wo_post_sign_change` · módulo signatures [P29]

Candidata a solo inserción [P07].

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `field` | text | NN | |
| `old_value` | jsonb | N | |
| `new_value` | jsonb | N | |
| `author_id` | uuid | NN | FK → user |
| `reason` | text | NN | no vacío |
| `created_at` | timestamptz | NN | es la fecha del cambio |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`, `created_at`).

### 2.26 `wo_note` · módulo work_orders [P29]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `author_id` | uuid | NN | FK → user |
| `body` | text | NN | no vacío |
| `created_at` | timestamptz | NN | es la fecha de la nota |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`, `created_at`).

### 2.27 `wo_review` · módulo work_orders [P29]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `type` | text | NN | CHECK `approval`, `fix_request` |
| `author_id` | uuid | NN | FK → user |
| `reason` | text | N | obligatorio si `fix_request` |
| `unlocked_blocks` | text[] | NN | por defecto vacío; no vacío solo si `fix_request`; valores como en `work_order` |
| `created_at` | timestamptz | NN | es la fecha de la decisión |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`, `created_at`).

### 2.28 `report` · módulo reports · PII [P30]

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `work_order_id` | uuid | NN | FK → work_order |
| `type` | text | NN | CHECK `provisional`, `final` |
| `pdf_key` | text | N | nulo mientras se genera; CHECK prefijo `tenant_id/` |
| `generated_at` | timestamptz | N | |
| `sent_to` | text[] | N | direcciones de envío (PII) |
| `sent_at` | timestamptz | N | **propuesta** |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | |

Índices: (`tenant_id`, `work_order_id`, `type`); UNIQUE parcial (`tenant_id`, `work_order_id`) WHERE `type = 'final'`.

### 2.29 `audit_log` · módulo audit · **SI** [P07, P31]

Solo inserción: la app no tiene `UPDATE` ni `DELETE` (CLAUDE.md §7.5).

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `user_id` | uuid | N | FK → user; nulo en acciones del sistema |
| `timestamp_utc` | timestamptz | NN | |
| `entity` | text | NN | nombre de la entidad |
| `entity_id` | uuid | NN | sin FK (cualquier tabla) |
| `action_type` | text | NN | lista por definir en E1 |
| `delta_payload` | jsonb | NN | `{field_changed, old_value, new_value}` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | no cambia nunca |

Índices: (`tenant_id`, `entity`, `entity_id`, `timestamp_utc`); (`tenant_id`, `timestamp_utc`).

### 2.30 `sync_operation` · módulo sync · **SI** [P32]

Solo inserción. Garantiza la idempotencia de `POST /sync/push`.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK |
| `tenant_id` | uuid | NN | FK → tenant |
| `op_id` | uuid | NN | generado en el dispositivo; UNIQUE (`tenant_id`, `op_id`) |
| `user_id` | uuid | NN | FK → user |
| `device_id` | text | NN | identificador del dispositivo |
| `received_at` | timestamptz | NN | |
| `result` | text | NN | provisional `applied`, `duplicate`, `rejected` |
| `error_code` | text | N | obligatorio si `rejected` |
| `created_at` | timestamptz | NN | |
| `updated_at` | timestamptz | NN | no cambia nunca |

Índices: UNIQUE (`tenant_id`, `op_id`); (`tenant_id`, `user_id`, `received_at`).

---

## 3. Permisos de la app por tabla (resumen para T05 y T06)

| Grupo | Tablas | Rol de la app |
|---|---|---|
| Globales | `checklist_template`, `template_item` | SELECT |
| Solo inserción | `audit_log`, `wo_signature`, `sync_operation` | SELECT, INSERT |
| Empresa | `tenant` | SELECT y UPDATE de su fila (RLS por `id`) |
| Empresa | `wo_photo` (0010) | SELECT, INSERT, DELETE; sin UPDATE |
| Empresa | resto | SELECT, INSERT, UPDATE; sin DELETE [P09] |
| Excepciones (0002) | `app_user`, `auth_session`, `audit_log` | por columnas; ver la sección 6 |

Todas las tablas con `tenant_id` llevan RLS activada y forzada (`app.tenant_id` fijado con `SET LOCAL`).
El rol de migraciones es distinto y no lo usa la app.

## 4. Comprobaciones hechas

- 30 tablas descritas (las 25 «entidades» del encargo se explican en P01).
- Las 27 tablas de negocio con `tenant_id` llevan `id`, `tenant_id`, `created_at` y `updated_at`;
  `tenant` usa su `id`; las dos globales llevan `id`, `created_at` y `updated_at`.
- Solo inserción marcadas: `audit_log`, `wo_signature`, `sync_operation`. Candidatas en P07.
- `checklist_template` y `template_item` sin `tenant_id`, solo SELECT, excepción documentada.
- No hay datos reales; los ejemplos («R32») son tipos de refrigerante.
- Todo lo que no tiene fuente en la Definición o en el Maestro va marcado «propuesta» o con `[Pnn]`.

## 5. Tablas auxiliares (fuera de las 30) [P02]

Ambas llevan `id`, `tenant_id`, `created_at` y `updated_at`.

### 5.1 `auth_session` (creada en la migración 0002)

Sesión opaca única (ADR 0004, puntos 1 y 2, decisión del 10/11/2026): sin refresco, **sin `family_id`,
`replaced_by` ni `device_id`**. Solo se guarda el hash del token.

| Campo | Tipo | Nulo | Clave / restricciones |
|---|---|---|---|
| `id` | uuid | NN | PK; por defecto `gen_random_uuid()` |
| `tenant_id` | uuid | NN | FK → tenant, `ON DELETE RESTRICT` |
| `user_id` | uuid | NN | FK compuesta (`tenant_id`, `user_id`) → app_user (`tenant_id`, `id`), `ON DELETE RESTRICT` |
| `token_hash` | text | NN | UNIQUE; CHECK `^[0-9a-f]{64}$` (SHA-256 en hexadecimal) |
| `created_at` | timestamptz | NN | por defecto now() |
| `updated_at` | timestamptz | NN | por defecto now(); trigger `set_updated_at` |
| `expires_at` | timestamptz | NN | CHECK `expires_at > created_at`; la calcula la API (23:59 Europe/Madrid, en UTC) |
| `revoked_at` | timestamptz | N | nulo mientras la sesión no se revoca |

Índices: PK; UNIQUE (`token_hash`); (`tenant_id`, `user_id`); (`expires_at`). RLS activada y forzada con la
política `tenant_isolation` (`aeris_app`, `aeris_owner`).

### 5.2 `auth_token` (solo propuesta, pendiente de E1)

| Tabla | Campos |
|---|---|
| `auth_token` | `user_id` FK, `purpose` (`invite`, `password_reset`), `token_hash` text UNIQUE, `expires_at` (72 h / 1 h), `used_at` N |

Se guarda solo el hash de cada token. La consulta previa al login por token usará una función de permiso
acotado, igual que el login (Q4).

---

## 6. Autenticación en la base de datos (migraciones 0002 y 0003)

### 6.1 Funciones

Todas son `SECURITY DEFINER`, propiedad de `aeris_auth`, con `search_path = pg_catalog, pg_temp`,
`EXECUTE` revocado a PUBLIC y concedido solo a `aeris_app`. Las que reciben `p_tenant_id` (o leen la
empresa de la fila) añaden la condición `app_tenant_id() IS NULL OR app_tenant_id() = <empresa>`: si hay
contexto de empresa, solo actúan sobre esa empresa; **sin contexto aceptan los identificadores del
llamante** (riesgo aceptado, ADR 0004).

| Función | Devuelve | Qué hace |
|---|---|---|
| `login_lookup(p_email text)` | tabla (`id` uuid, `tenant_id` uuid, `password_hash` text, `active` boolean) | Busca por `lower(email)`. Desde la 0002 solo devuelve cuentas activas, con contraseña y no bloqueadas (`locked_until` nulo o pasado): inexistente, inactiva, invitada y bloqueada dan cero filas |
| `record_login_failure(p_user_id uuid, p_tenant_id uuid)` | tabla (`new_failed_count` integer, `new_locked_until` timestamptz); vacía si no cuenta | Suma un fallo con un solo UPDATE; al 5.º fija `locked_until = now() + 15 min` y escribe `login_locked` en `audit_log`. No cuenta cuentas bloqueadas en vigor, inactivas ni sin contraseña. Si el bloqueo ya caducó, el contador reinicia en 1 |
| `reset_login_counter(p_user_id uuid, p_tenant_id uuid)` | void | Pone `failed_login_count = 0` y `locked_until = NULL` si había algo que limpiar |
| `create_session(p_tenant_id uuid, p_user_id uuid, p_token_hash text, p_expires_at timestamptz)` | uuid (id de la sesión) o NULL | Inserta en `auth_session` si el usuario es de esa empresa, está activo y tiene contraseña; NULL en otro caso |
| `resolve_session(p_token_hash text)` | tabla (`user_id` uuid, `tenant_id` uuid, `roles` text[], `active` boolean, `name` text, `language` text) | Sesión no revocada, no caducada y con usuario activo; si no, cero filas |
| `revoke_session(p_token_hash text)` | boolean | Marca `revoked_at = now()` si la sesión seguía vigente; devuelve si revocó algo |

**Tope de 24 h (migración 0003).** `create_session` lanza `invalid_session_expiry` (SQLSTATE `22023`) si
`p_expires_at` es nulo, no es posterior a `now()` o supera `now() + 24 h` (límite superior inclusivo). La
API calcula la caducidad; la BD solo impide valores absurdos. Misma firma, propietario y permisos que en la
0002.

### 6.2 Permisos tras PD1 (migración 0002)

`aeris_app` (la API):

- `app_user`: se le quitan `UPDATE` e `INSERT` de tabla completa. Queda con `UPDATE (name, language,
  pressure_unit, roles, active)` e `INSERT (id, tenant_id, name, email, active, roles, language,
  pressure_unit)`. No puede escribir `password_hash`, `failed_login_count` ni `locked_until`.
- `auth_session`: `SELECT (id, tenant_id, user_id, created_at, updated_at, expires_at, revoked_at)`, sin
  `token_hash` y sin ninguna escritura; toda escritura va por las funciones.

`aeris_auth` (NOLOGIN, propietario de las funciones):

- `app_user`: `SELECT (id, tenant_id, email, password_hash, active)` (0001) más `SELECT (name, roles,
  language, failed_login_count, locked_until)`; `UPDATE (failed_login_count, locked_until)`. Políticas
  `auth_lookup` (0001) y `auth_lockout` (UPDATE).
- `auth_session`: `SELECT (id, tenant_id, user_id, token_hash, expires_at, revoked_at)`; `INSERT
  (tenant_id, user_id, token_hash, expires_at)`; `UPDATE (revoked_at)`. Políticas `auth_select`,
  `auth_insert` y `auth_revoke`.
- `audit_log`: solo `INSERT (tenant_id, user_id, entity, entity_id, action_type, delta_payload)` y la
  política `auth_insert`; sin SELECT, UPDATE ni DELETE (para auditar el bloqueo).
- `CREATE` sobre el esquema `public` solo durante la migración (se concede y se revoca dentro de ella).
