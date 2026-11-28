# ADR 0009 · Firma del cliente (V0)

- **Estado:** Aceptada
- **Fecha:** 2026-11-21
- **Tarea:** S7 (pasos 1, 2a y 2b)
- **Fuentes:** Definición del Aplicativo v1.4, sección 10; CLAUDE.md §7 (regla 8) y §9; ADR 0001
  (aislamiento), ADR 0002 (sincronización) y ADR 0003 (PDF). No confundir este ADR con la
  migración `0009_wo_signature`: la coincidencia del número es casual.

## Contexto

Al terminar la intervención, el cliente firma en el móvil del técnico y el parte queda sellado. Se
trata de una **firma electrónica simple (art. 25.1 del Reglamento eIDAS)**: no es firma avanzada ni
cualificada y no se llama «firma digital». Su valor como prueba depende de poder demostrar que el
parte no cambió después de firmarlo, por eso cada firma guarda una instantánea sellada.

**Este ADR no afirma validez legal ni cumplimiento de ninguna norma.** El valor legal de la firma
está **pendiente de revisión por un abogado antes del uso comercial** (ver Pendientes).

En V0 la firma se hace con conexión. La Definición §10 prevé que el dispositivo construya la
instantánea; ese paso llega en E4 con el offline, y hasta entonces la construye el servidor.

## Decisión

1. **Tabla `wo_signature` de solo inserción** (migración `0009_wo_signature`). `aeris_app` solo
   tiene SELECT e INSERT: ni UPDATE (tampoco por columna), ni DELETE, ni TRUNCATE. `aeris_auth` no
   tiene nada. RLS con `ENABLE` y `FORCE` y la política `tenant_isolation`. Una firma por OT
   (`UNIQUE (tenant_id, work_order_id)`), relajable más adelante sin tocar datos. Las claves
   foráneas son compuestas con `tenant_id` y `ON DELETE RESTRICT`, hacia `work_order` y `app_user`
   (quien firma por el cliente en el dispositivo es el técnico): no se puede borrar una OT firmada
   ni su técnico.
2. **Instantánea como `text`, no `jsonb`.** `jsonb` reordena claves y quita espacios, y el hash
   dejaría de poder reverificarse. Se guarda el JSON canónico (claves ordenadas, separadores
   `,` y `:` sin espacios, UTF-8, `ensure_ascii=False`) tal cual lo construyó la API. Versión del
   formato: `snapshot_version = 1` (CHECK); un formato nuevo exige migración. Tope de 1 MiB
   (`octet_length`).
3. **Contenido de la instantánea V0** (`signatures/snapshot.py`): versión, OT (id, tipo, equipos en
   orden de `position`), plantilla (código y versión, o `null` si la OT no lleva checklist),
   respuestas ordenadas por código, mediciones como texto (`measurement_text`, función común que
   también usa la auditoría), firmante (nombre y cargo), técnico, `signed_at`, SHA-256 del PNG y
   `photos`: lista de `{id, sha256, captured_at}` ordenada por id (vacía en las firmas anteriores a
   S6; detalle en el ADR 0010). `snapshot_version` sigue en 1.
4. **Hashes calculados por el servidor y comprobados por la BD.** El cliente no envía ningún hash.
   El servidor calcula el SHA-256 del PNG y el de la instantánea (sobre los mismos bytes UTF-8 que
   se guardan). La BD lo vuelve a comprobar con `CHECK` usando `sha256()` de PostgreSQL (sin
   extensión): `png_sha256 = sha256(signature_png)` y `snapshot_sha256 = sha256(snapshot en UTF-8)`,
   ambos en hexadecimal minúscula de 64 caracteres. Así ni un fallo de la app puede insertar un hash
   que no corresponda. Otros CHECK obligan a que el `snapshot` sea un objeto JSON cuyo `png_sha256`,
   `snapshot_version`, `work_order.id`, `signer.name`, `signer.role` y `technician.user_id`
   coincidan con las columnas (con `coalesce(..., false)`: una clave ausente no cuenta como «cumple»).
5. **`signed_at` lo fija el servidor**, sin `DEFAULT` en la BD: es el mismo instante que entra en el
   snapshot, y un default de BD sería otro instante y descuadraría el hash. La BD no lo comprueba
   contra el snapshot (formato ISO distinto de `timestamptz`); lo valida la API.
6. **PNG en `bytea`**, de 1 byte a 204 800 (200 KB) y con la cabecera PNG de 8 bytes (CHECK). El
   POST lo recibe en base64 estricto, con tope de longitud antes de decodificar. La API valida la
   estructura sin descomprimir los datos de imagen (`signatures/image.py`): firma PNG, CRC de cada
   bloque, IHDR primero (dimensiones hasta 4000 px y combinaciones de color y profundidad válidas),
   al menos un IDAT, IEND al final y sin bytes de más. **Lista cerrada de bloques**: `IHDR`, `PLTE`,
   `IDAT`, `IEND`, `sRGB`, `gAMA`, `pHYs` y `cHRM`; cualquier otro (texto, EXIF, `eXIf`…) se
   rechaza. Todo fallo es el mismo `422 invalid_signature_image`, sin detallar la causa.
   Límite conocido: no se valida la longitud de los datos por tipo de bloque ni el orden de `PLTE`;
   por eso el PDF recodifica la imagen antes de incrustarla (hecho en S8, ADR 0011).
7. **Nombre y cargo del firmante:** de 1 a 120 caracteres, recortados. Se rechazan NUL y surrogates
   sueltos con 422 (si no, serían un 500 en el driver). La API aplica el mismo recorte que el CHECK.
8. **Firma conservada tras `request-fix`.** No se pide firma nueva (Definición §10). La firma no se
   borra ni se modifica; los cambios posteriores a la firma irán a `wo_post_sign_change`, **que
   todavía no existe** (ver Pendientes).
9. **Checklist bloqueado tras la firma** (paso 2b). Con la OT firmada, `PUT` del checklist sigue
   este orden: 404 OT → 404 plantilla → 403 escritura → 409 estado → bloqueo por firma
   (`409 checklist_locked`) → 422 ítems. Reglas tal como quedaron implementadas
   (`checklists/service.py`, `_check_lock`):
   - **Sin subsanación abierta** (`work_order.unlocked_blocks` vacío) **cualquier cambio da 409**,
     y se comprueba antes de validar los ítems (un ítem inválido cuenta como cambio). Un PUT
     idéntico a lo guardado da 200 sin escribir ni auditar.
   - **Con subsanación abierta** (OT en ejecución y `unlocked_blocks` del último `request-fix`),
     primero se valida (422) y luego se aplica el bloqueo según el bloque:
     - `measurements` desbloquea solo las **mediciones**.
     - `observations` desbloquea solo el **texto de observación de ítems ya respondidos**.
     - `photos` y `materials` **no desbloquean nada del checklist**: con solo esos bloques, todo
       cambio es 409.
     - **Las respuestas OK / Incidencia / No aplica siguen bloqueadas siempre**: cambiar un
       `result`, o responder un ítem nuevo, da 409 aunque haya bloques abiertos.
   - El cuerpo del 409 no lleva `extra`, ni códigos de ítem, ni datos de la OT.
   - Poner una medición a `null` cuenta como cambio de esa medición.
10. **Claves duplicadas (R3) y `verify`.** Un JSON con una clave repetida (`{"a":1,"a":2}`) es
    ambiguo: `json.loads` conserva la última y `snapshot::jsonb` también, así que una recanonización
    ingenua podría dar el mismo texto con otro significado. `verify_stored_signature`
    (`signatures/verify.py`, función pura) analiza el texto con `object_pairs_hook` y falla con
    `duplicate_key` ante una clave repetida en cualquier nivel (raíz, anidada o dentro de un
    elemento de array), **antes** de comprobar ningún hash. Después exige que el texto sea
    exactamente su recanonización (`not_canonical`; incluye surrogates sueltos, literales o
    escapados), recalcula el hash de la instantánea (`snapshot_hash_mismatch`) y el del PNG
    (`png_hash_mismatch`), comprueba que el PNG declarado en la instantánea coincida
    (`png_hash_in_snapshot_mismatch`) y que cada UUID sea canónico, en minúsculas y con guiones
    (`uuid_not_canonical`). Las comparaciones de hash son en tiempo constante. **Desde S8 la usa el
    informe:** al aprobar, antes de leer ninguna foto; si falla, 409 `signature_integrity_error`
    (ADR 0011).
11. **`aeris_owner` conserva UPDATE y DELETE** como propietario de la tabla. Es una limitación
    asumida: «solo inserción» se garantiza frente a la aplicación (`aeris_app`), no frente al
    propietario. Mitigaciones: las claves foráneas `RESTRICT` impiden borrar la OT o el técnico
    de una firma; el `CHECK` de hash impide dejar una fila con un hash que no corresponda a su
    contenido; y la supresión solo se hace a mano (ver RGPD). Un propietario que cambie el
    contenido y recalcule el hash no queda detectado por la BD: la copia de seguridad y la
    auditoría de operaciones del propietario quedan para la revisión de E8.

## Alternativas descartadas

- **`jsonb` para el snapshot:** reordena claves y quita espacios; el hash no sería reverificable.
- **Hash enviado por el cliente (Definición §10, paso 3):** en V0 la instantánea la construye el
  servidor, así que no hay hash de cliente que recalcular. En E4 vuelve el esquema de la Definición.
- **`DEFAULT now()` en `signed_at`:** sería otro instante que el del snapshot.
- **Firma nueva tras cada subsanación:** contradice la Definición §10.
- **Trigger que prohíba UPDATE y DELETE también al propietario:** se descarta para V0; añadiría
  complejidad a las migraciones y a la supresión por RGPD. Se reconsiderará con la revisión de
  seguridad de E8.

## Consecuencias

- La integridad no depende solo de la aplicación: la BD rechaza hashes que no correspondan.
- El tope de 200 KB y la lista cerrada de bloques reducen la superficie de la imagen. Al firmar no
  hay descompresión en el servidor; al generar el informe sí se decodifica, con tope de píxeles
  (ADR 0011).
- Desde S6 la instantánea incluye el SHA-256 de cada foto (ADR 0010). Las firmas anteriores
  llevan `photos: []` y siguen verificando, pero no protegen fotos.
- La firma V0 requiere conexión.
- Una vez corregido un parte tras `request-fix`, la instantánea guardada ya no describe el parte
  actual. Desde S8 el PDF avisa de que hay cambios posteriores a la firma (ADR 0011); el detalle de
  esos cambios llegará con `wo_post_sign_change` (E6).

**Pruebas que lo respaldan** (`apps/api/tests/`):

- `test_signature_db.py`: tabla, CHECK, permisos de `aeris_app`, RLS, propietario y `RESTRICT`.
- `test_signature_http.py`: POST, errores 4xx, surrogates y NUL en nombre y cargo.
- `test_signature_image.py`: validación estructural del PNG y lista cerrada de bloques.
- `test_signature_snapshot.py`: instantánea canónica y hashes.
- `test_signature_verify.py`: `verify_stored_signature`, incluido `duplicate_key` (R3).
- `test_work_order_submit_signature.py`: la firma como requisito del envío (T6).
- `test_checklist_lock.py`: bloqueo del checklist y desbloqueo por bloque tras `request-fix`
  (26 tests); además `test_checklist_http.py` y `test_checklist_db.py` para el PUT sin firma.

## Pendientes

- **[PENDIENTE] Valor legal.** Revisión por un abogado antes del uso comercial. Hasta entonces,
  ningún texto de la aplicación, del informe ni de la web afirma validez legal ni cumplimiento.
- **[PENDIENTE] RGPD** (revisión antes de E8; hasta entonces solo datos ficticios o propios):
  - base legal del tratamiento del nombre, el cargo y el trazo del firmante;
  - plazo de conservación de la firma y de la instantánea;
  - supresión: solo se puede hacer **a mano, como `aeris_owner`**, porque `aeris_app` no tiene
    DELETE. Hay que definir el procedimiento, quién lo ejecuta, cómo se audita y qué pasa con el
    PDF ya emitido.
- **[PENDIENTE] Tope de cuerpo del proxy de despliegue.** El POST admite hasta 273 068 caracteres
  de base64 (200 KB de PNG). El proxy o balanceador de producción debe permitir como mínimo ese
  tamaño de cuerpo en este endpoint; sin ese ajuste, una firma legítima fallaría antes de llegar a
  la API. Se fija al elegir hosting (ADR 0007, reservado).
- **[PENDIENTE] Instantánea en el dispositivo (E4).** Pasa a construirse y hashearse en el móvil,
  como dice la Definición §10; el servidor recalcula y rechaza si no coincide. Esto afectará al
  ADR 0002 y puede exigir `snapshot_version = 2` y una migración.
- **[HECHO en S6] Fotos en la instantánea.** `photos` lleva id, SHA-256 y hora de captura de cada
  foto (ADR 0010). Firmar exige al menos 3 fotos.
- **[PENDIENTE] `wo_post_sign_change`** (E6). Registro de cambios tras la firma; aún no existe en
  el modelo.
- **[HECHO en S8] `verify_stored_signature` en el informe.** No hay una comprobación periódica.
- **[HECHO en S8] Aviso de instantánea desactualizada tras la corrección:** el PDF indica que hay
  cambios posteriores a la firma (ADR 0011).
- **[PENDIENTE] Foto perdida tras la firma.** Una OT firmada no se puede aprobar si falta en Garage
  el objeto de una de sus fotos (detalle en el ADR 0003).
- **[PENDIENTE] Escanear la imagen Docker** de la API (ADR 0003).
