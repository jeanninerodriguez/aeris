# Prototipo 1 · PWA offline con Dexie (T13) + Prototipo 2 · fotos con URL firmada (T12)

**Código desechable. Solo datos ficticios.** Una OT ficticia y 2-3 fotos de la cámara se guardan
en IndexedDB (Dexie) sin red, con una cola de operaciones (`create_wo`, luego un `add_photo` por
foto) y, al volver la red, se envían a un endpoint simulado que descarta duplicados por `op_id`.

## Preparación (una vez)

```bash
cd prototypes/pwa-offline
pnpm install --ignore-workspace
```

## Arranque

Para las pruebas con móvil o iPad (con subida de fotos a Garage) sigue la sección «Arranque para la
prueba en Android e iPad (dos túneles)» más abajo: Garage en marcha, `scripts/start.sh` y dos túneles.
**No uses `pnpm start` a secas**: el servidor no leería las credenciales de Garage ni
`S3_PUBLIC_ENDPOINT` del `.env` de la raíz, y las subidas fallarían. En local, en el ordenador:

```bash
pnpm build && scripts/start.sh      # puerto 3100
```

El túnel de la PWA (`cloudflared tunnel --url http://localhost:3100`) imprime una URL
`https://….trycloudflare.com`: esa es la que se abre en el móvil.

**Por qué el puerto 3100 y no el 3000:** en `http://localhost:3000` el Service Worker del
prototipo y el de `apps/web` comparten origen y se mezclan (cachés y registro del SW). Con el 3100
cada uno tiene su propio origen, su IndexedDB y su SW. Si abres el prototipo en Chrome de
escritorio, usa `http://localhost:3100` (u otra vez la URL del túnel).

**Avisos importantes**

- La URL del túnel **cambia cada vez que se reinicia** el túnel. Si cambia, hay que borrar la PWA
  del móvil y reinstalarla (el origen es otro, también otra IndexedDB y otro Service Worker).
- Mantén **todos los procesos vivos durante toda la prueba** (servidor y túneles). Si paras
  `scripts/start.sh` o un túnel, el móvil pierde el servidor simulado (la app abre desde la caché, pero no sincroniza).
- El Service Worker solo se registra en producción: nunca pruebes con `pnpm dev`.
- Lo recibido se guarda en `.data/received.json` (ignorado por Git). Se ve en `/received`
  (botón «Ver lo recibido») y se vacía con «Vaciar .data».

## Cómo leer la pantalla

- **Red**: estado de `navigator.onLine`.
- **persist()**: resultado de `navigator.storage.persist()` al arrancar.
- **Almacenamiento**: `navigator.storage.estimate()` (usado y cuota).
- **Pendientes**: operaciones aún en la cola. Debe llegar a 0 al sincronizar. Desde el Prototipo 2
  cada foto suma 2 (`upload_photo` y `add_photo`): una OT con 3 fotos son 7 pendientes. `/received`
  solo lista las operaciones que llegan a `/api/sync` (`create_wo` y `add_photo`): 4 para esa OT.
- **Modo de fallo**: si está activado, el servidor guarda cada operación y responde 500.
  El móvil reintenta con espera creciente (1, 2, 4… hasta 30 s); al apagar el modo, los reintentos
  reciben «duplicada» (200) y la cola se vacía sin duplicar nada.

## Batería de pruebas · Android / Chrome

Antes de cada prueba pulsa «Vaciar .data» en `/received` y anota la hora de inicio.

1. **Línea base e instalación.** Abre la URL del túnel en Chrome. Menú ⋮ → «Instalar aplicación».
   Ábrela desde el icono. Anota `persist()` y la cuota. Crea una OT con 3 fotos **con red** y
   comprueba que en `/received` hay 4 operaciones (1 `create_wo` + 3 `add_photo`) y 0 pendientes.
2. **Modo avión con OT y 3 fotos.** Activa el modo avión. Abre la app (anota si abre en < 2 s).
   Crea una OT con 3 fotos. Esperado: **7 pendientes** (1 `create_wo` + 3 `upload_photo` + 3 `add_photo`), red «Sin conexión», las
   fotos se hicieron.
3. **Cierre forzado.** Con 7 pendientes y sin red, cierra la app desde multitarea (deslizar).
   Ábrela de nuevo: siguen **7 pendientes** y la OT sigue guardada.
4. **Reinicio del móvil.** Sin red, reinicia el móvil. Abre la app: **7 pendientes**, abre sin red.
5. **Recuperar red.** Desactiva el modo avión con la app abierta. Esperado: se sincroniza sola
   (evento «Red recuperada»), pendientes a 0, y en `/received` 4 operaciones únicas (las `upload_photo` no se listan).
6. **Idempotencia con el modo de fallo.** Activa «modo de fallo» (con red). Crea una OT con 2 fotos
   y pulsa «Sincronizar ahora»: el registro muestra errores HTTP 500 y reintentos. Apaga el modo de
   fallo. Esperado: la cola se vacía sola; en `/received` cada operación aparece **una sola vez**
   y «Duplicados descartados» es mayor que 0; el registro muestra «duplicada».
7. **Cobertura intermitente.** Crea una OT con 3 fotos sin red. Activa y desactiva el modo avión
   cada ~5 s durante 1 minuto (o aléjate de la cobertura). Esperado: ninguna pérdida, ningún
   duplicado en `/received`, la cola termina en 0.
8. **Segundo plano 5 min.** Con operaciones pendientes y sin red, deja la app en segundo plano
   5 minutos (pantalla apagada). Vuelve: los pendientes siguen; con red, se sincronizan.

### Prueba de escritorio (Chrome, DevTools), en este orden

Usa la URL del túnel (o `http://localhost:3100`, que también cuenta como origen seguro).

1. **Abrir con red.** Abre la URL en Chrome con DevTools abierto (F12). Application → Service
   Workers: debe aparecer `sw.js` «activated and running». Console sin errores rojos.
2. **Recargar una vez** (F5) para que el Service Worker controle la página.
3. **Cache Storage frente a Network.** Application → Cache Storage → `aeris-proto-v1`. Debe haber
   `/`, `/received`, `/manifest.webmanifest`, 3 iconos y 8 recursos `/_next/static/chunks/*`
   (7 `.js` y 1 `.css`) más 1 del chunk de `/received` (cifras del 29/10, sin recomprobar). En Network, recarga y compara: todo
   `/_next/static/*` que pida la página debe estar en la caché (Size: «ServiceWorker»). Anota
   cualquier URL de `_next/static` que salga en Network y no en la caché.
4. **Offline.** Network → «No throttling» → «Offline» (o Application → Service Workers →
   casilla «Offline»).
5. **Recargar.** La página debe abrir desde la caché (anota «DOMContentLoaded» en Network;
   objetivo < 2 s). El estado debe decir «Sin conexión».
6. **Crear OT con 2 fotos de fichero.** En «Añadir foto» elige un fichero de imagen; repite con
   otro; pulsa «Guardar OT en el móvil». Esperado: Pendientes = 5 (1 `create_wo` + 2 `upload_photo` + 2 `add_photo`).
   Application → IndexedDB → `aeris-proto-offline` → `outbox` (5 filas) y `photos` (2 Blobs).
   Opcional: cierra la pestaña y reábrela (sigue Offline): siguen 5.
7. **Volver online.** Desmarca «Offline». El registro debe mostrar «Red recuperada», tres líneas
   «recibida» y «Cola vacía: todo enviado»; Pendientes = 0 (con Garage y la firma de subida disponibles).
8. **Ver /received.** Pulsa «Ver lo recibido»: 3 operaciones únicas (`create_wo` y 2 `add_photo`
   con SHA-256 y tamaño). Duplicados descartados = 0 (sube en la prueba 6 de Android).
   Al terminar, «Vaciar .data».

## PRUEBA CORTA PARA IPHONE (Safari, iOS 18)

1. Abre la URL del túnel en **Safari** → Compartir → «Añadir a pantalla de inicio». Abre la app
   desde el icono (no desde Safari). Anota modelo, versión de iOS, `persist()` y cuota.
2. Activa el modo avión (con la app instalada ya abierta una vez con red).
3. Abre la app desde el icono y crea una OT con **2 fotos**. Esperado: 5 pendientes.
4. Cierre forzado: desliza la app hacia arriba y vuelve a abrirla. Siguen 5 pendientes.
5. Desactiva el modo avión con la app abierta. Esperado: sincroniza sola (iOS no tiene Background
   Sync: solo funciona con la app abierta). Pendientes a 0; `/received` con 3 operaciones (`create_wo` y 2 `add_photo`).
6. Anota: `persist()` (concedido o no), cuota, tiempo de apertura sin red y cualquier fallo.

## Prototipo 2 · compresión y subida de fotos (T12)

Cada foto se comprime en el móvil (lado largo 1600 px, JPEG, calidad 0,8 → 0,6 hasta ~300 KB; si no
llega se acepta y se marca ⚠), se calcula su SHA-256 y se sube a Garage con una URL prefirmada de
PUT que emite `/api/presign` (caduca a los 5 min, `content-type` y `content-length` firmados). La
clave `{tenant}/{ot}/{uuid}.jpg` la genera el servidor. La cola tiene ahora `upload_photo` antes de
cada `add_photo`, con backoff. La pantalla muestra una tabla por foto (antes, después, calidad,
ms de compresión, ms de subida, estado).

Preparación (Garage debe estar en marcha: ver `infra/README.md`):

```bash
scripts/init-proto-storage.sh http://localhost:3100       # bucket aeris-proto + CORS (idempotente)
pnpm build && scripts/start.sh                            # puerto 3100, lee ~/aeris/.env en el servidor
node --no-warnings scripts/verify.mjs [--save]            # compara SHA-256; --save deja copias en .data/verify/
node scripts/inspect-exif.mjs .data/verify/*.jpg          # solo lectura: segmentos y etiquetas EXIF de las copias
pnpm icons                                                # regenera los iconos ficticios de public/
```

### Arranque para la prueba en Android e iPad (dos túneles)

Garage debe estar en marcha (`infra/README.md`). Cuatro terminales (o pestañas):

```bash
# 1. Túnel de Garage (puerto 3900). Copia la URL https://….trycloudflare.com que imprime.
~/.local/bin/cloudflared tunnel --url http://localhost:3900

# 2. Servidor del prototipo. La URL del túnel de Garage va SIN barra final; con ella se firman las
#    URLs de subida (también puede ir como S3_PUBLIC_ENDPOINT en ~/aeris/.env; la línea de comandos manda).
cd prototypes/pwa-offline
pnpm build
S3_PUBLIC_ENDPOINT=https://<túnel-garage>.trycloudflare.com scripts/start.sh   # puerto 3100

# 3. Túnel de la PWA (puerto 3100). Esta es la URL que se abre en el Android y en el iPad.
~/.local/bin/cloudflared tunnel --url http://localhost:3100

# 4. CORS de Garage para los orígenes de la PWA (una vez por cada URL nueva del túnel)
scripts/init-proto-storage.sh http://localhost:3100 https://<túnel-pwa>.trycloudflare.com
```

`scripts/start.sh` imprime «Las URLs de subida se firman para: …»; si en su lugar avisa de que falta
`S3_PUBLIC_ENDPOINT`, el móvil recibiría URLs con `localhost:3900`. **Por qué hace falta:** SigV4
firma la cabecera `Host`, y Garage la valida tal como le llega; una URL firmada para
`localhost:3900` y enviada a `…trycloudflare.com` da 403 (comprobado en local: firmada y enviada con
el mismo host, 404 de objeto inexistente = firma válida; con otro host, 403). Si aun así hubiera
403 con el túnel, comprueba que cloudflared no reescribe `Host` (opción `--http-host-header`).

Al terminar, o si se cambia de URL: `scripts/verify.mjs` en el ordenador (ver arriba). Para parar,
**Ctrl+C en cada terminal** (túnel de Garage, servidor y túnel de la PWA). Al reiniciar un túnel la
URL cambia: repite los pasos 1 a 4, borra la PWA del dispositivo y reinstálala.

**Qué se ve en pantalla, por foto:** al añadirla, miniatura con «tamaño original → final» y ms de
compresión; en «Fotos guardadas», tamaño antes y después, dimensiones y orientación EXIF, calidad,
ms de compresión, ms de subida y estado. `verify.mjs` descarga cada objeto de Garage y, además de
comparar el SHA-256, comprueba en el propio objeto que no hay segmento APP1/Exif (si lo hay, sale con
error).

**Tres puntos a vigilar en el iPad:**

- **User agent:** el código no detecta iOS ni ningún navegador por el user agent (revisado:
  ninguna referencia a `userAgent`, `iPhone`, `iPad` ni `platform`). Safari en iPad se identifica como
  macOS, así que cualquier detección así fallaría; el ADR debe decidirlo por capacidades
  (`navigator.storage.persist`, `standalone`), no por user agent.
- **Orientación:** `createImageBitmap(file, { imageOrientation: "from-image" })` aplica la etiqueta
  EXIF. Como red de seguridad, `compress.ts` lee la etiqueta y, si es de 5 a 8 y el mapa de bits sale
  sin girar, la aplica a mano (la pantalla lo marca «manual»). Las orientaciones 2 a 4 no cambian las
  dimensiones y no se pueden detectar así. Prueba: una foto vertical y otra horizontal tomadas con la
  cámara del iPad y del Android; la miniatura y `.data/verify/` (`verify.mjs --save`) deben verse
  derechas, y la columna «px · orient.» debe mostrar dimensiones verticales para una foto vertical.
- **HEIC:** Safari entrega el HEIC de la cámara como JPEG al seleccionar con `accept="image/*"`. Si
  llegara un HEIC sin convertir, `createImageBitmap` fallaría y el registro mostraría «Error al
  comprimir»: anótalo.

**Comprobado en dispositivo el 31/10/2026** (resultados en «Hallazgos para el ADR de
sincronización»): orientación correcta en Android y en iPad, y cloudflared conserva la cabecera
`Host`. Queda el iPhone real.

### Hallazgos para el ADR (Prototipo 2)

- **Firma SigV4 a mano solo en el prototipo** (`src/lib/sigv4.ts`, `node:crypto`). En la API real:
  **boto3 en FastAPI**, sin criptografía propia.
- Las credenciales de Garage solo se leen en el servidor (`/api/presign`); ninguna `NEXT_PUBLIC_`.
  Comprobado: tras `pnpm build`, ni la clave de acceso ni el secreto aparecen en `.next/static`.
- Con `content-length` y `content-type` firmados, Garage v2.5.0 **rechaza** (403 «Invalid
  signature») un PUT de 1 byte más, de 1 byte menos o con otro `content-type`. Con el tamaño exacto
  responde 200. El tamaño máximo se valida en `/api/presign` (no se puede limitar de otro modo con
  PUT prefirmado; un POST policy lo permitiría).
- CORS de Garage: el preflight responde con el origen permitido; un origen ajeno recibe 403.
- Si un PUT llega a Garage pero la respuesta se pierde, el reintento pide otra clave y el objeto
  anterior queda huérfano. A resolver en el diseño real (clave decidida al crear la operación).
- Descarte de una sospecha de redimensionado: una foto de 3.965 KB que sale a 63 KB (q 0,8) era un
  panorámico oscuro y desenfocado (1600×560, imagen completa y sin recortes); no es un fallo.
- Dexie: `orderBy` sobre un campo sin índice lanza `SchemaError` y rompía el refresco de la pantalla.
  Hay que declarar todo índice por el que se ordene (aquí, v2 con `createdAt` en `photos`).
- La hora de captura se guarda aparte (`File.lastModified`) porque el recodificado elimina el EXIF.

## Pendiente para staging

- **Persistencia a 1, 3 y 7 días** (sobre todo iOS: expulsión de datos por falta de uso, unos
  7 días en Safari sin instalar). No es medible aquí: el origen del túnel cambia al reiniciarlo.
  Hay que probarlo con un dominio estable.
- Reinicio del móvil en iOS, pendiente de la prueba en iPhone real.
- Comportamiento con la PWA instalada y varias actualizaciones del Service Worker.

## Hallazgos para el ADR de sincronización

Decisión del prototipo: **Service Worker escrito a mano**, sin Workbox ni Serwist, porque el
prototipo solo necesita precache + caché primero; la decisión para el producto queda en el ADR.

Verificado por línea de comandos (sin navegador; `curl` contra `pnpm start`):

- `tsc` estricto y `next build` de producción sin errores; `/` y `/received` salen estáticas.
- Endpoint: `create_wo` y `add_photo` dan 200 «recibida»; el mismo `op_id` da 200 «duplicada» y
  suma `duplicateHits`; con el modo de fallo la operación se guarda y responde 500, y su reintento
  da 200 «duplicada» (sin duplicar); JSON roto o sin `op_id` da 400; DELETE vacía.
- El HTML de `/` cita 8 recursos `/_next/static/chunks/*` (7 JS y 1 CSS), todos con 200, y el SW
  los precachea al instalar. No hay fuentes ni `url()` en el CSS. `/received` cita un chunk más,
  que el SW precachea al instalar (`/received` está en su lista de páginas).
- Sin cubrir, a propósito: los manifiestos de build (`_buildManifest.js`…), que el App Router no
  carga, y el chunk de `_global-error`, que solo se pide ante un error grave.

Resultados de las pruebas en dispositivos (29/10/2026):

- **Chrome de escritorio, sin conexión: OK.**
- **2 Android con la PWA instalada: OK.**
  - `navigator.storage.persist()` concedido.
  - OT con 2 fotos de cámara creada en modo avión: queda en la cola (pendientes > 0).
  - Se conserva tras cierre forzado de la app.
  - Al volver la red sincroniza sola y los pendientes llegan a 0.
  - Cada foto de cámara pesa **~2,7 MB sin comprimir**: una OT con 3 fotos son ~8 MB en
    IndexedDB y en la subida. Es el argumento para comprimir en el dispositivo (Prototipo 2,
    objetivo ~300 KB por foto, regla 7 de CLAUDE.md).

Resultados de las pruebas en dispositivos (31/10/2026), Prototipo 2:

Montaje: dos túneles cloudflared (Garage :3900 y PWA :3100); la URL firmada usa el host público
(`S3_PUBLIC_ENDPOINT`). cloudflared conserva el `Host`: ningún 403 y sin `--http-host-header`.

- **Android (Chrome, PWA instalada): OK.**
  - `persist()` concedido; cuota ~10 GB.
  - 6 fotos de cámara: 1,8–2,9 MB → 105–238 KB con q 0,8. Compresión 394–547 ms (en escritorio
    hubo casos de ~6,8 s). Subida 197–1250 ms, 1 intento.
  - Orientación correcta (1200×1600 / 1600×1200). Chrome entrega la orientación EXIF como 0: el
    mapa de bits ya viene girado.
  - Modo avión: 7 pendientes → 0 al volver la red; 8 operaciones, 0 duplicados.
  - `verify.mjs`: 6/6 OK, sin EXIF.
- **iPad (Safari, en pantalla de inicio): OK.** Vale como prueba de WebKit; el iPhone sigue
  pendiente.
  - `persist()` concedido; cuota ~33 GB.
  - Fotos HEIC de cámara sin errores de compresión. Orientación correcta (EXIF 6 aplicada por el
    navegador).
  - 2,3–3,0 MB → 262–326 KB con q 0,6–0,65. Una de 326 KB queda por encima del objetivo aun con la
    calidad mínima. Compresión 295–486 ms; subida 148–908 ms.
  - Sin red: 5 pendientes. El cierre forzado sin red conserva la OT y la cola. Al volver la red
    sincroniza con el evento `online` y la app en primer plano; 7 operaciones, 0 duplicados.
- **Hallazgo EXIF.** Al recodificar, Safari añade un APP1 Exif (76 B: ColorSpace y
  PixelX/YDimension; sin GPS, fecha, marca ni modelo) y un APP13 «Photoshop 3.0» (56 B).
  `verify.mjs` lo detectó en Garage (5/5 MAL). Corregido en `83418b8`: `stripMetadata` quita APP1 y
  APP13 en todos los navegadores y conserva el resto (ICC incluido); el tamaño, el SHA-256 y
  `exifAfter` se calculan sobre el resultado limpio. Reprueba en el iPad: 2/2 OK, sin EXIF.

Para el ADR y la app real (E4/E5):

- Quitar los metadatos de forma explícita, sin fiarse del navegador, con tests en Vitest.
- Decidir qué pasa si un JPEG tiene una estructura inesperada: ahora se devuelve sin tocar.
- Las fotos de iOS pesan más que las de Android con la misma resolución (~262–326 KB frente a
  105–238 KB): el objetivo de ~300 KB puede no cumplirse siempre en iOS.
- Pendiente: iPhone real antes del cierre de E4 (la «PRUEBA CORTA PARA IPHONE» de arriba:
  Blobs tras cierre forzado, apertura sin red tras reinicio, sincronización solo con la app abierta,
  porque iOS no tiene Background Sync) y persistencia a 1/3/7 días cuando haya staging.

Por verificar en dispositivos (T14):

- iOS: **no hay Background Sync**; la cola solo se vacía con la app abierta (eventos `online`,
  apertura y botón). Diseñar la sincronización asumiendo esto.
- iOS: resultado de `navigator.storage.persist()` en PWA instalada y en Safari.
- iOS: expulsión de datos por falta de uso (~7 días en Safari, no aplica en PWA instalada según
  Apple; confirmar a 1/3/7 días en staging).
- iOS: Blobs en IndexedDB (fotos de cámara) sin pérdida tras cierre forzado.
- iOS y Android: Service Worker y apertura sin red tras reinicio del móvil.
- Nota técnica: el SW guarda los fragmentos `/_next/static/*` al instalar y por mensaje de la
  página; las copias antiguas solo se borran al cambiar `VERSION` en `public/sw.js`.
