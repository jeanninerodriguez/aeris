# ADR 0010 · Fotos de la OT (V0)

- **Estado:** Aceptada (backend; falta el frontend, S6 paso 4)
- **Fecha:** 2026-11-23
- **Tarea:** S6 (pasos 1 y 2)
- **Fuentes:** Documento Maestro (T6, fotos), Definición del Aplicativo v1.4 (sección 10);
  CLAUDE.md §7 (reglas 7 y 8); ADR 0005 (Garage), ADR 0008 (lectura en servidor y POST por
  proxy) y ADR 0009 (firma).

## Contexto

El parte necesita evidencias fotográficas que no se puedan cambiar tras la firma sin que quede
rastro. En V0 hay conexión, así que la subida pasa por la API (multipart) y no por una URL firmada
del navegador al almacenamiento; la URL firmada llegará con el offline (E4).

## Decisión

1. **Tabla `wo_photo`** (migración `0010`): sin UPDATE; DELETE solo antes de firmar o con el bloque
   `photos` abierto por una subsanación (lo decide la API). Único por (empresa, OT, sha256).
2. **Reglas:** mínimo 3 fotos para firmar, enviar (submit) y aprobar; máximo 10 por OT. Orden común
   de comprobaciones: checklist → fotos → firma (422 `photos_missing` con `photos_count` y
   `photos_required`).
3. **Subida** (`POST /work-orders/{id}/photos`, multipart: `file`, `sha256`, `captured_at`
   opcional). Solo el técnico asignado, OT en ejecución. Orden: 404 → 403 → 409 estado → 409
   `photos_locked` → 413 → 422 hash → 422 imagen → foto repetida → 409 tope.
4. **Límite de tamaño:** 512 KB por foto. FastAPI lee el multipart antes de resolver dependencias,
   así que el tope se aplica en un middleware ASGI específico de esa ruta (`Content-Length` y
   cuenta de bytes si va en trozos), con 16 KB de margen para las cabeceras multipart.
5. **Validación JPEG sin dependencias** (`evidence/image.py`): recorre los segmentos con una lista
   cerrada de marcadores, un solo SOF (8 bits, 1 o 3 componentes, lado de 1 a 4000 px) y EOI como
   último byte. **Elimina EXIF/GPS (APP1), otros APPn y comentarios**; conserva JFIF, tablas y
   datos. No descomprime (sin riesgo de bombas) y no comprueba que los datos sean decodificables.
   No se añade Pillow sin aprobación.
6. **Hash:** el cliente envía el SHA-256 de los bytes que manda (422 `photo_hash_mismatch` si no
   coincide). Lo que se guarda y entra en la instantánea es el hash de los bytes ya limpios.
7. **Reintento idempotente:** la misma foto (mismo hash guardado) en la misma OT devuelve **200**
   con la existente, sin fila ni objeto nuevos y sin contar para el tope. El bloqueo por la firma
   (409) va antes. La misma foto en otra OT es una foto nueva (201). No existe `photo_duplicate`.
8. **`captured_at`:** hora del archivo del móvil (`lastModified`). Si falta o es posterior a la hora
   del servidor, se usa la de subida y `captured_at_source = "upload"`; si no, `"device"`.
9. **Bloqueo:** con firma, subir y borrar dan 409 `photos_locked` salvo que `unlocked_blocks`
   contenga `photos` (solo ese bloque lo abre).
10. **Coherencia BD ↔ almacenamiento** (no comparten transacción):
    - subida: fila + auditoría, luego el objeto, luego commit. Si falla el objeto, rollback y 503
      `storage_unavailable`. Si falla el commit, se intenta borrar el objeto; si tampoco, queda un
      aviso `Objeto huérfano` con la clave en el log.
    - borrado: fila + auditoría y commit; después el objeto. Si el objeto no se borra, aviso de
      huérfano y 204.
11. **Lectura por la API** (`GET .../photos`, `GET .../photos/{id}/content`): `image/jpeg`,
    `nosniff`, `Cache-Control: private`. Fallo del almacenamiento: 503.
12. **Auditoría** (`photo.upload`, `photo.delete`): id, hash, tamaño, hora y origen de la hora;
    nunca la clave del objeto ni el nombre del archivo. Al borrar queda constancia del hash.
13. **Instantánea:** `photos` = `[{id, sha256, captured_at}]` por id; `snapshot_version` sigue en 1
    y las firmas antiguas con `photos: []` verifican igual. `verify` comprueba que los ids sean
    UUID canónicos y los hash, SHA-256 en minúsculas.
14. **Configuración:** `S3_ENDPOINT_URL`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`,
    `S3_SECRET_ACCESS_KEY`, solo por entorno. Sin ellos la API arranca y las fotos dan 503.
15. **Dependencias nuevas:** `boto3` y `python-multipart` (última estable, `uv audit` limpio).
    boto3 no trae tipos: `mypy` ignora los imports de `boto3` y `botocore` (sin `boto3-stubs`).

## Alternativas descartadas

- URL firmada desde el navegador: con conexión no aporta y obliga a CORS y a un segundo canal de
  errores; se retoma en E4.
- 409 `photo_duplicate` en el reintento: un reintento tras un corte de red es normal y debe ser
  inofensivo; con 200 el cliente puede reintentar sin lógica extra.
- Pillow para reencodear: dependencia pesada; la web ya recomprime en el móvil y aquí se valida y
  se limpia la estructura.

## Consecuencias

- Las OT firmadas antes de S6 sin fotos no pueden enviarse ni aprobarse hasta que se abra el bloque
  `photos` con una subsanación; en desarrollo se regeneran los datos de demo.
- Este validador no garantiza que los datos de imagen sean decodificables. Por eso, **desde S8 el
  PDF recodifica las fotos antes de incrustarlas** (M2: Pillow con tope de 16 000 000 de píxeles;
  ADR 0011). La subida sigue sin usar Pillow.
- Un objeto puede quedar huérfano si fallan a la vez el commit o el borrado y el almacenamiento;
  solo se registra en el log. Pendiente: limpieza periódica de huérfanos.
- Pendiente (paso 4): pantalla de fotos del técnico y resumen del gerente; el proxy web debe
  admitir cuerpos de hasta ~530 KB y un tiempo de espera mayor (`API_PROXY_TIMEOUT_MS=60000`).

## Límites conocidos

- En V0, los cambios de fotos tras una subsanación solo quedan en `audit_log`; el registro en
  `wo_post_sign_change` se hará en E6.
