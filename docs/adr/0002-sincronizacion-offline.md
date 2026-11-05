# ADR 0002 · Sincronización offline

- **Estado:** Aceptada (con pendientes marcados [PENDIENTE])
- **Fecha:** 2026-11-05

## Contexto

El técnico trabaja a menudo sin cobertura y la PWA debe guardar la OT y sus fotos en el móvil y
enviarlas al volver la red, sin pérdidas ni duplicados (CLAUDE.md §7, regla 6). El mayor riesgo de E0
era iOS e IndexedDB. Se midió con el Prototipo 1 (T13, PWA offline con Dexie) y el Prototipo 2 (T12,
compresión y subida de fotos), ambos en `prototypes/pwa-offline/` y con datos ficticios. Las pruebas
en dispositivos se hicieron el 29/10/2026 y el 31/10/2026, con la PWA instalada y servida por un túnel
HTTPS temporal.

Este ADR recoge lo que el prototipo **probó**. Los endpoints reales `GET /sync/pull` y
`POST /sync/push` son el **contrato de diseño** (CLAUDE.md regla 6; Definición del Aplicativo, §8):
**no están implementados ni probados**. El prototipo usó un endpoint simulado (`/api/sync`).

## Decisión

- **Dexie (IndexedDB) como almacén local y una cola local de operaciones idempotente.** Cada
  operación lleva un `op_id` (UUID generado en el dispositivo) y se envía con la cabecera
  `Idempotency-Key` igual al `op_id`. El servidor descarta las repetidas y responde «duplicada»
  (200). Tipos de operación del prototipo: `create_wo`, `upload_photo` y `add_photo` (una
  `upload_photo` y una `add_photo` por foto).
- **Reintentos con espera creciente:** 1, 2, 4… segundos, con tope de 30 s.
- **Disparadores del envío:** el evento `online`, la apertura de la app y un botón. No se depende de
  Background Sync, que iOS no tiene: la cola solo se vacía con la app abierta.
- **`navigator.storage.persist()`** se solicita al arrancar y su resultado se muestra en pantalla.
- **Detección por capacidades** (`navigator.storage.persist`, `standalone`), nunca por user agent:
  Safari en iPad se identifica como macOS.
- **Contrato de sincronización del producto:** `GET /sync/pull` (con cursor) y `POST /sync/push` (cola
  ordenada con `op_id`), idempotentes. Es un diseño, no un resultado de las pruebas.
- **Fotos:** comprimidas en el dispositivo, SHA-256 calculado en el móvil, subida aparte con URL
  prefirmada y metadatos retirados explícitamente (`stripMetadata`: APP1 y APP13).
- **Service Worker:** el prototipo usó uno **escrito a mano**, solo con precache y caché primero.
  La elección para el producto (propio o Workbox/Serwist) **no está decidida**: [PENDIENTE] para el
  inicio de E4.
- **iPad como prueba de WebKit en E0 y iPhone real antes del cierre de E4:** D91 (Documento Maestro).

## Alternativas consideradas

Solo constan las siguientes; el resto, **no evaluado**:

- **Detección de iOS o de navegador por user agent:** descartada; Safari en iPad se identifica como
  macOS. Se decide por capacidades.
- **Depender de Background Sync:** descartada para iOS, que no lo tiene.
- **Service Worker propio frente a Workbox o Serwist:** sin evaluar; CLAUDE.md §4 deja abiertas las
  dos opciones y el prototipo solo usó un SW a mano. [PENDIENTE].
- Otras librerías de almacenamiento o sincronización local: no evaluado.

## Resultados de las pruebas

**29/10/2026.**

- Chrome de escritorio sin conexión: OK.
- 2 Android con la PWA instalada: OK. `persist()` concedido. Una OT con 2 fotos de cámara creada en
  modo avión queda en la cola, se conserva tras cierre forzado y sincroniza sola al volver la red
  (pendientes a 0).
- Cada foto de cámara pesa ~2,7 MB sin comprimir: una OT con 3 fotos son ~8 MB. Es el argumento para
  comprimir en el dispositivo.

**31/10/2026** (Prototipo 2; dos túneles cloudflared, que conservan la cabecera `Host`).

| Dispositivo | `persist()` | Cuota | Fotos | Cola y red | Duplicados |
|---|---|---|---|---|---|
| Android (Chrome, PWA instalada) | concedido | ~10 GB | 6 fotos, 1,8–2,9 MB → 105–238 KB (q 0,8) | modo avión: 7 pendientes → 0 al volver la red | 0 (8 operaciones) |
| iPad (Safari, pantalla de inicio) | concedido | ~33 GB | HEIC sin errores; 2,3–3,0 MB → 262–326 KB (q 0,6–0,65) | sin red: 5 pendientes; el cierre forzado conserva OT y cola; sincroniza con el evento `online` y la app en primer plano | 0 (7 operaciones) |

- Compresión: 394–547 ms en Android y 295–486 ms en iPad. Subida: 197–1250 ms en Android y
  148–908 ms en iPad.
- Orientación correcta en ambos (EXIF 6 aplicada por el navegador en iPad).
- `verify.mjs` en Android: 6/6 con el SHA-256 coincidente y sin EXIF.
- El iPad vale como prueba de WebKit; **el iPhone sigue pendiente** (D91, Documento Maestro).

**Idempotencia.** Verificada por línea de comandos contra el endpoint simulado: el mismo `op_id` da
200 «duplicada»; con el modo de fallo, la operación se guarda y responde 500 y su reintento da
«duplicada», sin duplicar. JSON roto o sin `op_id` da 400.

**Hallazgo EXIF de Safari.** Al recodificar, Safari añade un APP1 Exif (76 B: ColorSpace y
PixelX/YDimension; sin GPS, fecha, marca ni modelo) y un APP13 «Photoshop 3.0» (56 B). `verify.mjs`
lo detectó en Garage (5/5 MAL). Corregido en `83418b8`: `stripMetadata` quita APP1 y APP13 en todos
los navegadores y conserva el resto (ICC incluido). Reprueba en el iPad: 2/2 OK, sin EXIF.

## Consecuencias

- **Mejora:** el flujo central funcionó en Chrome, Android y WebKit (iPad): OT y fotos sobreviven al
  cierre forzado sin red y se envían una sola vez. La compresión en el móvil reduce el envío de ~2,7
  MB por foto a ~100–330 KB.
- **Se complica:**
  - Sin Background Sync en iOS, la cola solo se vacía con la app abierta. Un técnico que cierre la app
    sin red no sincroniza hasta volver a abrirla; la interfaz debe mostrar los pendientes.
  - Las fotos de iOS pesan más que las de Android con la misma resolución (262–326 KB frente a
    105–238 KB): el objetivo de ~300 KB puede no cumplirse siempre.
  - Todo índice por el que se ordene en Dexie debe declararse; si no, `orderBy` lanza `SchemaError`.
  - Si un PUT llega a Garage pero la respuesta se pierde, el reintento pide otra clave y el objeto
    anterior queda huérfano. Hay que decidir la clave al crear la operación.
  - La hora de captura se guarda aparte (`File.lastModified`) porque el recodificado elimina el EXIF.
- **Límites de la medición:** datos ficticios; endpoint simulado, no `sync/pull` ni `sync/push`; sin
  conflictos de edición ni reasignación de OT; sin staging ni dominio estable (el origen del túnel
  cambia al reiniciarlo); el iPhone no se ha probado.

## Pendientes

- **[PENDIENTE] iPhone real antes del cierre de E4** (D91, Documento Maestro): Blobs en IndexedDB tras
  cierre forzado, apertura sin red tras reinicio, sincronización solo con la app abierta y resultado de
  `persist()`.
- **[PENDIENTE] Persistencia a 1, 3 y 7 días** (sobre todo iOS), en E4, con un dominio estable.
- **[PENDIENTE] Service Worker del producto:** propio o Workbox/Serwist, a decidir al inicio de E4.
- **[PENDIENTE] Implementar y probar `GET /sync/pull` y `POST /sync/push`** reales, con las reglas de
  CLAUDE.md §7 regla 6 (técnico asignado, rechazo con código claro, histórico).
- **[PENDIENTE] Reinicio del móvil** con la PWA instalada, en Android e iOS: el README define la
  prueba pero no recoge resultado.
- **[PENDIENTE] Tiempo de apertura sin red** (objetivo < 2 s, T14): no hay cifra registrada en las
  fuentes.
- **[PENDIENTE] Cobertura intermitente y segundo plano de 5 minutos:** pruebas definidas, sin
  resultado registrado.
- **[PENDIENTE] Varias actualizaciones del Service Worker** con la PWA instalada.
- **[PENDIENTE] `stripMetadata`:** tests en Vitest y decidir qué pasa con un JPEG de estructura
  inesperada (hoy se devuelve sin tocar).
- **[PENDIENTE] Clave del objeto decidida al crear la operación,** para evitar objetos huérfanos.
- **[PENDIENTE] Dónde se registran los resultados de dispositivos:** T14 prevé
  `docs/e0-prueba-dispositivos.md`, que no existe todavía.
