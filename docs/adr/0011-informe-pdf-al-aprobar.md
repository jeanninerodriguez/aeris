# ADR 0011 · Informe de intervención en PDF al aprobar (V0)

- **Estado:** Aceptada (con pendientes)
- **Fecha:** 2026-11-28
- **Tarea:** S8
- **Fuentes:** Definición del Aplicativo v1.4, secciones 7 y 10; CLAUDE.md §4 y §7; ADR 0003
  (generación de PDF), ADR 0009 (firma) y ADR 0010 (fotos). No confundir este ADR con la
  migración `0011_wo_report`: la coincidencia del número es casual.

## Contexto

El ADR 0003 eligió WeasyPrint y dejó prevista la generación en segundo plano. V0 necesita el
Informe de intervención definitivo de cada OT aprobada y se aparta de esa previsión: genera el PDF
de forma síncrona. El segundo plano queda para E6.

## Decisión

1. **Síncrono al aprobar.** `approve` genera el PDF en la misma petición, con la OT bloqueada. La
   transición, la fila de `wo_report` (migración `0011_wo_report`) y la auditoría van en una sola
   transacción. La subida al almacenamiento es el último paso antes del commit. Si algo falla antes
   del commit, la OT no cambia; si falla el commit, se intenta borrar el objeto subido.
2. **Un informe definitivo por OT.** `aeris_app` solo tiene SELECT e INSERT sobre `wo_report`. La
   clave del objeto la genera el servidor (`{tenant_id}/reports/{uuid}.pdf`). La fila guarda el
   SHA-256 y el tamaño del PDF.
3. **Concurrencia:** como máximo 2 generaciones a la vez por proceso, con 5 s de espera por un
   hueco.
4. **Errores de `approve` propios del informe:** 422 `signature_missing`; 409
   `signature_integrity_error` (la firma guardada no pasa `verify_stored_signature`; no se lee
   ninguna foto); 503 `storage_unavailable`; 503 `report_busy`; 500 `report_generation_failed`.
5. **Descarga por la API** (`GET /work-orders/{id}/report`): el navegador no habla con el
   almacenamiento. Solo con la OT finalizada y su fila final (si no, 404 `report_not_found`);
   administrador y gerente, cualquier OT de su empresa; el técnico, solo las suyas. Antes de
   entregar el archivo se comprueba su SHA-256 contra el guardado (si no coincide, 500
   `report_integrity_error` y no se sirve nada) y se confirma la auditoría `report.download`.
6. **M1, aviso de cambios tras la firma.** `has_changes_since_signature` reconstruye la instantánea
   con los datos actuales y la compara con la firmada, usando la misma función que al firmar. Si no
   coinciden (por ejemplo, tras una subsanación), el PDF muestra el aviso en el bloque de la firma:
   «Este parte tiene cambios posteriores a la firma del cliente. Constan en el registro de
   auditoría.» No detalla qué cambió; eso queda para `wo_post_sign_change` (E6).
7. **Imágenes (M2).** Las fotos y la firma se recodifican con Pillow antes de incrustarlas, con un
   tope de 16 000 000 de píxeles; las fotos salen en JPEG de 1600 px de lado como máximo. El hash de
   cada foto se comprueba antes de decodificarla. Si una imagen no se puede usar (hash distinto,
   formato, tamaño o datos rotos), el PDF pone «Imagen no disponible» y la aprobación sigue. Un
   fallo al leerla del almacenamiento no se trata así: es 503 `storage_unavailable`.
8. **`LOAD_TRUNCATED_IMAGES`.** WeasyPrint pone el global
   `PIL.ImageFile.LOAD_TRUNCATED_IMAGES = True` al importarse, lo que en todo el proceso haría que
   Pillow aceptase imágenes truncadas. `reports/images.py` lo vuelve a `False` antes de abrir y
   antes de cargar cada imagen. **Quien mueva el import de WeasyPrint o decodifique imágenes en otro
   módulo debe mantener esta protección.**

## Alternativas descartadas

- **Generación en segundo plano en V0:** no se descarta como diseño; se aplaza a E6.
- **Descarga directa desde el almacenamiento:** la descarga pasa por la API, que así comprueba el
  SHA-256 y audita antes de entregar el archivo.

## Consecuencias

- Una OT aprobada por este flujo queda con su informe: la transición y la fila se confirman juntas,
  salvo por el riesgo conocido de abajo sobre el objeto.
- La petición de `approve` incluye el render y la subida, y mientras tanto mantiene abierta la
  transacción y bloqueada la OT.
- Un fallo del almacenamiento o del render impide aprobar.
- **Un objeto de foto borrado en Garage bloquea la aprobación** (detalle en el ADR 0003).
- Las OT finalizadas antes de este cambio no tienen informe (404 `report_not_found`).

## Riesgos conocidos

- **Commit confirmado y conexión cortada antes de la respuesta.** `publish_report` trata cualquier
  excepción del commit como un fallo y borra el PDF. Si PostgreSQL llegó a confirmar y solo se
  perdió la respuesta, **se borra el PDF de una OT ya aprobada**: la OT queda finalizada, con su
  fila en `wo_report` y sin objeto. La descarga daría 503 `storage_unavailable` en cada intento. La
  aplicación no puede arreglarlo: no puede modificar ni borrar la fila, y la OT ya no se puede
  volver a aprobar. No hay procedimiento de recuperación definido. Si además falla el borrado, el
  PDF se conserva, pero el log lo anota como `Objeto huérfano` aunque `wo_report` lo referencie:
  **ninguna limpieza de huérfanos debe borrar un objeto sin comprobar antes la base de datos.**
  Ningún test cubre este caso: los de fallo de commit prueban un commit que no llega a confirmarse.

**Pruebas que respaldan la decisión** (`apps/api/tests/`):

- `test_approve_report.py`: informe al aprobar, errores sin cambios en la OT, fallo de commit,
  reintento y concurrencia.
- `test_report_http.py`: descarga por rol y empresa, SHA-256 y auditoría.
- `test_report_service.py`: integridad de la firma, fallos de almacenamiento y de render, y M1.
- `test_report_images.py`: recodificación, tope de píxeles y
  `test_truncated_images_are_rejected_even_if_weasyprint_enabled_them`.
- `test_report_db.py`, `test_report_render.py`, `test_report_fetcher.py`,
  `test_report_catalog.py` y `test_work_order_has_report.py`: tabla y permisos, plantilla, fuentes
  y recursos permitidos, textos y `has_report`.

## Pendientes

- **[PENDIENTE] Generación en segundo plano** (E6).
- **[PENDIENTE] Corregir el borrado del PDF tras un commit incierto** y definir la recuperación de
  una OT finalizada sin objeto.
- **[PENDIENTE] Desbloqueo de una OT con un objeto de foto perdido** (ADR 0003).
- **[PENDIENTE] Informe en el idioma del cliente:** V0 lo genera solo en español.
- **[PENDIENTE] `wo_post_sign_change`** (E6).
- **[PENDIENTE] Escaneo de la imagen Docker** de la API (ADR 0003).
