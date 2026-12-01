# Aeris · Caso de estudio

**Una aplicación web para empresas pequeñas de mantenimiento de climatización.**
Estado: V0 funcional en local, con datos ficticios. Desarrollo en pausa.
[English version](case-study.md) · [README del proyecto](../../README.md)

## Contexto y problema

Aeris está pensado para pymes españolas de mantenimiento de climatización (HVAC) con entre 3 y 20
técnicos. El punto de partida: la información de un trabajo se reparte entre partes en papel,
mensajes de WhatsApp y hojas de Excel. Cuesta saber qué se hizo, quién lo hizo y cuándo, y preparar
el informe para el cliente lleva trabajo a mano.

La propuesta es gestionar cada intervención en un solo sitio: la oficina la planifica, el técnico la
completa en el móvil, el cliente firma y el gerente la aprueba.

La validación prevista es solo con un técnico de climatización con experiencia. **Todavía no hay
validación de mercado.**

## Mi papel

Me encargué del **producto, las decisiones técnicas, la revisión y las pruebas**. **El código lo
escribieron agentes de IA bajo mi dirección.** Mi forma de trabajar:

- Revisaba los planes antes de aprobarlos.
- En la lógica, los tests iban primero.
- Los commits los hice yo.
- Las decisiones técnicas principales quedaron escritas en
  [documentos de decisión (ADR)](../adr/README.md).

## Qué construí en V0

V0 recorre un trabajo de principio a fin. Cada trabajo es una **OT** (orden de trabajo):

1. El gerente crea la OT y la asigna a un técnico con fecha.
2. El técnico la abre en el móvil e inicia la intervención.
3. Completa la revisión, las mediciones y las fotos.
4. El cliente firma en el móvil (firma electrónica simple; su valor legal está pendiente de revisión
   por un abogado).
5. El gerente la aprueba o pide una corrección.
6. Al aprobar, Aeris genera el Informe de intervención en PDF.

Varias empresas pueden compartir la aplicación y cada una ve solo sus datos. La interfaz está en
español e inglés; el PDF, de momento, solo en español.

## Qué dejé fuera y por qué

El producto mínimo completo se centra en OT, móvil, revisión, pruebas del trabajo, firma e informe.
No busca ser un programa de gestión de mantenimiento completo. Por eso quedan fuera de él, entre
otras cosas, la facturación, el control de stock, la IA, las aplicaciones nativas y el portal del
cliente.

V0 es un recorte todavía menor:

| Fuera de V0 | Situación y motivo |
|---|---|
| Uso sin conexión | Lo probé aparte, en un prototipo. V0 trabaja con conexión; en la aplicación queda para más adelante |
| Gestión de usuarios | Los usuarios se crean con scripts de desarrollo |
| Más plantillas de revisión | Solo hay una: preventivo de split (pared y cassette) |
| Refrigerante y gases fluorados | En la hoja de ruta |
| Envío del informe por email | El envío se probó en un prototipo, contra un buzón local |
| PDF en segundo plano | V0 lo genera al aprobar. El segundo plano se aplaza a una etapa posterior ([ADR 0011](../adr/0011-informe-pdf-al-aprobar.md)) |
| Puesta en producción | La revisión de protección de datos (RGPD) y la elección de alojamiento están pendientes |

**Motivo común:** preferí cerrar un recorrido completo, de la OT al PDF, antes que
añadir más funciones. El uso sin conexión y el refrigerante quedaron fuera de V0 por ser las piezas
de más esfuerzo y riesgo. El riesgo del uso sin conexión lo validé antes con un prototipo.

## Tres decisiones técnicas

### 1. La base de datos separa las empresas ([ADR 0001](../adr/0001-aislamiento-rls.md))

**Decisión:** usar una función de PostgreSQL (Row-Level Security, RLS) que filtra las filas de cada
empresa. La empresa sale de la sesión, nunca de lo que envíe el navegador.
**Por qué:** si el filtro estuviera solo en la aplicación, un olvido podría mostrar datos de otra
empresa. Sin empresa identificada, no se ve nada.
**Coste:** cada función nueva de la API necesita su prueba de aislamiento.

### 2. Sesión opaca ([ADR 0004](../adr/0004-autenticacion.md), punto 1)

**Decisión:** la cookie lleva un código aleatorio sin datos del usuario; la base de datos guarda
solo su huella. Caduca a las 23:59, hora de Madrid. Sustituyó a un diseño con dos tokens (JWT y
refresco).
**Por qué:** los roles y el estado del usuario se leen en cada petición, así que una baja o un
cambio de rol tiene efecto inmediato. Además, desaparecen la clave de firma de los tokens y su
rotación. Una sesión diaria encaja con la jornada, según el técnico de campo.
**Estado:** esta parte está decidida; el ADR completo sigue como propuesta, con puntos abiertos.

### 3. El PDF se genera al aprobar ([ADR 0011](../adr/0011-informe-pdf-al-aprobar.md))

**Decisión:** en V0, aprobar y generar el informe son una misma operación.
**Por qué:** V0 necesita el informe definitivo de cada OT aprobada. El cambio de estado, el registro
del informe y la auditoría se guardan juntos; si algo falla antes de confirmarlos, la OT no cambia.
**Coste:** el gerente espera mientras se genera, y un fallo al generar o guardar el PDF impide
aprobar. Queda documentado un caso raro sin resolver: si se corta la conexión justo al confirmar, la
OT puede quedar aprobada sin su PDF.

## Riesgos que probé primero con prototipos

### Trabajo sin conexión y fotos

Resultados del [prototipo offline](../../prototypes/pwa-offline/README.md), con datos ficticios:

| Prueba (31/10/2026) | Android | iPad |
|---|---|---|
| Peso de cada foto, antes y después de comprimir | 1,8–2,9 MB → 105–238 KB | 2,3–3,0 MB → 262–326 KB |
| Envíos pendientes sin red → tras recuperarla | 7 → 0 | 5 → 0 |
| Duplicados | 0 | 0 |

- El 29/10/2026, en dos Android, la cola se conservó tras cerrar la aplicación a la fuerza. En iPad
  se comprobó lo mismo el 31/10/2026.
- **Un hallazgo útil:** al comprimir, Safari añadía metadatos a las fotos (sin ubicación ni fecha).
  Se corrigió y la nueva prueba en iPad salió limpia (2 de 2).
- **Límites:** el servidor era simulado, falta probar en un iPhone real y no se midió si los datos
  se conservan varios días. Alguna foto de iPad superó el objetivo de unos 300 KB.

### Informe PDF con muchas fotos

El [prototipo de PDF](../../prototypes/pdf-weasyprint/README.md) generó un informe con 20 fotos en
1,08 s y unos 6 MB; con 40 fotos, en 1,33 s y unos 12 MB. Con esos datos, **el riesgo es el peso
para enviarlo por email, más que el tiempo**. Se usaron fotos sintéticas en un ordenador de
desarrollo potente.

## Resultados medibles

| Qué | Dato | Dónde comprobarlo |
|---|---|---|
| Tests de la API | 1870; última ejecución completa (30/11/2026): 1869 superados y 1 omitido | [README](../../README.md#calidad) |
| Tests de la web | 1522 superados el 30/11/2026 (1365 y 157) | `pnpm --filter @aeris/web test` |
| Integración continua (CI) | Tres trabajos: web, API y cliente de la API | [`ci.yml`](../../.github/workflows/ci.yml) |
| Búsqueda de secretos | Análisis local del historial con gitleaks 8.28.0 (29/11/2026): sin hallazgos. Hay un falso positivo excluido. No forma parte del CI | [README](../../README.md#seguridad) y [`.gitleaksignore`](../../.gitleaksignore) |

El test de la API omitido necesita activar una prueba con el almacenamiento de archivos. Estas
cifras no equivalen a una auditoría de seguridad externa.

## Qué haría después

1. Gestión de usuarios: alta, invitación, roles y desactivación.
2. Modo sin conexión completo.
3. Refrigerante y gases fluorados.
4. Generación del PDF en segundo plano.

Es el orden previsto si se retoma el desarrollo, sin fechas.
