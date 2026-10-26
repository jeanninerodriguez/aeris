**DOCUMENTO MAESTRO DEL PROYECTO**

Gestor de mantenimiento HVAC — Aeris

*Estado 0 · v1.6 · Actualizado 16/10/2026*

**Leyenda de etiquetas.** [DECISIÓN] confirmada por la fundadora, en el Maestro o en la entrevista técnica · [HIPÓTESIS] pendiente de validar con empresas reales · [PENDIENTE] decisión abierta · [BACKLOG] / [FUERA DEL MVP] · [INVESTIGACIÓN EXTERNA] con fuente y fecha (Anexo D). Las referencias D1–D11 remiten a las decisiones del 01/10/2026 tras la revisión documental; D12–D17, a las del 04/10, 05–06/10 y 13/10/2026; D18–D24, a las del 13/10/2026 recogidas en la Definición del Aplicativo; D25–D31 y D32–D45, a las del 14/10/2026; D46–D52, a las del 15–16/10/2026 (sección 16).

**Nombre.** Aeris es el nombre definitivo del producto desde el 13/10/2026 [DECISIÓN D23]. Antes de comprar dominio o publicar más con el logo queda pendiente la búsqueda de la marca en OEPM/EUIPO (clases 9 y 42). «Climatiza» es un nombre anterior y «PredictaHVAC» el de un prototipo Django previo; ambos se consideran históricos y equivalen a este proyecto.

**Índice**

# 1. Propósito del documento

Este documento consolida el estado actual del proyecto Aeris y es la referencia principal para diseñar, validar y posteriormente programar el producto. Distingue entre decisiones tomadas, hipótesis, elementos pendientes de validar y funcionalidades fuera del MVP.

**Jerarquía de fuentes** (de mayor a menor rango):

- Decisiones explícitas de la fundadora en una conversación.

- Este Documento Maestro (versión más reciente).

- Resumen de la entrevista técnica (audio 29): fuente prioritaria para lo funcional y de campo, por delante del prototipo y del manual de identidad. Es un resumen generado por IA y puede contener errores; los datos técnicamente dudosos se señalan.

- Prototipo v10 y Ficha de negocio. El Plan de negocio, sus ocho secciones y el Plan de Acción pasaron al histórico el 16/10/2026 [D52]: lo vigente de ellos está en este Maestro (Anexo E).

- Guía de identidad verbal y Manual de marca: referencia de tono, no de requisitos ni de datos de mercado.

- Resumen de chats: archivado en el histórico [D52]; puede estar desactualizado.

- Investigación externa.

Cuando una fuente contradice a otra de rango superior, la contradicción se registra en el Anexo A y no se resuelve en silencio.

**Documentos derivados** (resumen para el equipo; si contradicen a este Maestro, manda el Maestro):

- *Aeris · Definición del Aplicativo (MVP) v1.2* (Claude Doc, 14/10/2026): especificación técnica del MVP (arquitectura, modelo de datos, API, sincronización, plan por etapas E0–E8).

- *Aeris · Definición de la Web comercial v1.2* (Claude Doc, 14/10/2026): web básica de una página, en español e inglés.

- *Manual de marca Aeris v1.3* (`claude/Manual_de_marca_Aeris_v1.3.md`) y artefacto *Kit de marca Aeris v1.3*: identidad visual, plantilla del Informe de intervención y piezas de redes.

- *Aeris · Ficha de negocio* y *Aeris - Guía de Identidad Verbal*: documentos vivos de negocio y de tono. Si contradicen a este Maestro, manda el Maestro.

**Histórico** [D52]: los documentos superados se conservan fuera del proyecto en `Aeris_historico_2026-10-16.zip`, con un índice de su contenido y de qué parte de este Maestro los sustituye.

# 2. Estado actual

**Fase:** prototipo HTML clickable **v10**, alineado con el Manual de marca Aeris v1.2 (el v1.3 no cambia las reglas de interfaz). El prototipo v4 se revisó en una entrevista técnica con el experto de campo del proyecto (técnico HVAC con experiencia en Chile y España); las versiones v5 a v10 incorporan esa revisión y las decisiones posteriores. Todavía no hay programación real; la etapa E0 de desarrollo está prevista desde el 19/10/2026.

**Evolución del prototipo:** v4 (revisado en la entrevista técnica) → v5 (flujo de OT consolidado, 04/10) → v6 (decisiones S1–S7, F1–F2, 05–06/10) → v7 (marca v1.2) → v8 (vistas móviles del gerente y Nuevo cliente) → v9 (el móvil es del técnico) → v10 (partes propios y PDF solo de OT Finalizadas), todas del 13/10 salvo indicación. En el proyecto queda la v10 (vigente); la v9 está en el ZIP del histórico [D52] y v4–v8 se eliminaron por espacio.

**Estado del flujo vertical** [DECISIÓN]: cerrado funcionalmente con validación experta para pasar a especificación técnica. **No está validado por el mercado.** El desarrollo avanza con la experiencia de campo del técnico experto como única validación funcional, y el piloto con empresas queda para después del MVP [DECISIÓN D18]. La entrevista técnica es validación de un técnico, no de clientes.

**Producto:** Aeris es el nombre definitivo [D23], pendiente de la búsqueda de marca.

**Stack definido:** Next.js/React/TypeScript en frontend, FastAPI/Python en backend, PostgreSQL, PWA con soporte offline para el técnico. El prototipo Django anterior («PredictaHVAC») queda como histórico.

**IA:** explícitamente fuera del MVP.

# 3. Objetivo del MVP

Construir y validar el flujo vertical de mantenimiento HVAC para empresas de 3–20 técnicos en España, de forma que una pyme gestione una intervención completa desde la oficina hasta el móvil del técnico y obtenga un parte cerrado, firmado, documentado y trazable, sin depender de WhatsApp, papel y Excel.

**Flujo vertical [DECISIÓN]:** cliente → instalación → equipo → OT → inspección de llegada → checklist por tipología → comprobación de arranque → mediciones y fotos → refrigerante (si aplica) → firma → aprobación → informe PDF → próxima acción.

**Foco:** OT + móvil + checklist + evidencias + firma + informe. No es una GMAO completa ni compite por número de módulos.

# 4. Usuario objetivo y roles

**Segmento** [DECISIÓN]: empresas HVAC de 3–20 técnicos en España, con mantenimiento preventivo y/o correctivo. Base inicial: Oviedo (Asturias). El buyer persona «Miguel» (30–50 años, foco en 35–45) es [HIPÓTESIS] (Anexo B).

**Autónomos** [DECISIÓN D47]: pueden usar Aeris con el ajuste de aprobación automática, pero no son segmento objetivo: no se buscan para el piloto ni se dirige a ellos la comunicación. La Ficha de negocio se ajusta a este criterio.

## 4.1 Roles del MVP [DECISIÓN D2]

| **Rol** | **Puede** | **No puede** |
| --- | --- | --- |
| Administrador | Gestionar empresa, usuarios y ajustes (incluida la aprobación automática). Corregir datos del certificado de un usuario (con auditoría). Hereda todo lo del Gerente. | — |
| Gerente | Crear, asignar, reasignar (antes de En ejecución), reprogramar, aprobar, rechazar y cancelar OT. Consultar clientes, equipos, historial e informes. Activar warnings. Añadir notas post-cierre. | Aprobar sus propias OT si no está activa la aprobación automática. |
| Técnico | Ver sus OT asignadas y las fichas de equipo necesarias. Ejecutar el checklist en móvil (offline). Crear OT correctiva en sitio y cancelar las que ha creado él [D12]. Marcar visita como «No realizada» (en Asignada o En ejecución) [D13]. Proponer la próxima acción. Consultar **sus propios** partes anteriores y compartir el Informe de intervención solo de OT Finalizadas [D16]. | Cancelar OT asignadas por el Gerente, aprobar o editar su número de certificado. Ver los partes de otros técnicos. |

- Un mismo usuario puede tener los roles Gerente y Técnico (encargado que sale a campo o autónomo).

- **El móvil es la herramienta del técnico** [D15]: todo el trabajo de campo se hace ahí.

- **Gerente en el móvil** [DECISIÓN D20, acotada el 14/10/2026]: consulta todo y decide (aprobar, subsanar, reprogramar, asignar y cancelar OT) y da de alta clientes. Las demás altas (equipos, usuarios) y los ajustes se hacen en la web; esas pantallas son responsive, pero no se optimizan ni se prueban como flujo móvil.

- **Menú «Personas» / «People»** [D37]: gestión de administradores, gerentes y técnicos, con el botón «Invitar a una persona». Acceso con correo y contraseña; el Administrador invita por email y la recuperación es por email [D19].

- **Idioma** [D32, D33]: cada usuario elige el idioma de la interfaz (español o inglés).

- **«Autónomo» no es un rol:** es el ajuste de empresa «Aprobación automática», activable solo por el Administrador. Con el ajuste activo, la OT pasa directamente a Finalizada cuando la cierra un usuario que es Gerente y Técnico. Sin el ajuste, nadie aprueba sus propias OT.

- Se eliminan los «permisos adicionales» por casillas del prototipo.

- El ayudante no tiene credenciales; solo el técnico titular ejecuta y cierra la OT.

- Cliente / propietario de la instalación: [FUERA DEL MVP]; prevista vista futura de solo lectura [BACKLOG].

# 5. Inventario funcional del prototipo v10

El prototipo vigente es **v10** (`claude/Aeris_prototipo_pantallas_v10.html`, 13/10/2026). Los cambios que la v1.2 pedía para una «futura v5» (tipologías y cargas del equipo, tres roles y dos credenciales, sin «En camino», tipos de OT, nuevo orden del checklist, «Informe de intervención», etc.) están incorporados desde la v5–v6 y se mantienen en la v10. Las pestañas «Cambios v6» y «Qué cambia (v7–v10)» del prototipo documentan cada cambio.

| **Pantalla** | **Qué muestra en la v10** |
| --- | --- |
| Login | Fondo claro con logo A (decisión 13/10). Selector de tema claro/oscuro. |
| App del técnico (móvil) | Pantalla principal del MVP [D15]. «Mis OT de hoy» con escaneo QR, «Antes de ir» (acceso, riesgo comunicado y última incidencia), «Cómo llegar» y «Llamar», verificación del equipo, llegada, checklist por tipología, arranque, mediciones (con «No medido» y «⚠ Anómala»), refrigerante, fotos, materiales, tiempo, observaciones, firma, próxima acción y envío; modo sin conexión simulado. Ficha de equipo con **sus** partes anteriores (fotos, mediciones y firma) y PDF compartible solo si la OT está Finalizada [D16]. |
| Dashboard | Indicadores y alertas de cumplimiento (certificados, controles de fugas orientativos, garantías). Vista móvil del gerente. |
| Clientes / Nuevo cliente | Ficha mínima: datos, instalaciones (uso del edificio, contacto, notas de acceso) y destinatarios del informe [D13 S4]. Tipo Empresa/Particular [D22], NIF opcional en particulares e idioma del informe [D34]. Vista móvil del gerente. |
| Equipos / Nuevo equipo / Ficha de equipo | Tipologías, carga de placa + adicional = total, hermético, detección de fugas, anexo del gas, periodicidad del plan, warning de criticidad y libro de gas. Exenciones de control de fugas del art. 5 [D13 F1]. Vista móvil del gerente. |
| Usuarios / Nuevo usuario | Tres roles, sin casillas de permisos; certificado de gases y carné RITE separados. |
| Órdenes (gerente) / Nueva OT | Listado y detalle por estado; aprobación, subsanación por bloques [D13 S5], reprogramar o cancelar «No realizada», tabla de cancelación por estado. Nueva OT con tipos Preventivo / Correctivo / Instalación y bloqueo sin certificado. Vista móvil del gerente. |
| Historial | OT cerradas en solo lectura; «Informe de intervención» con bloque «Evidencias de firma» [D13 F2]. Vista móvil del gerente. |
| Máquina de estados | Referencia única de estados, transiciones T1–T12 y cancelación por estado (sección 6). |
| Casos de uso / Recorridos | Tres roles y transiciones vigentes. |

**Diferencias con el prototipo v10** (decididas el 14/10/2026, sin dibujar): circuito frigorífico [D40], OT con varios equipos [D41], selector de idioma [D32], menú «Personas» [D37], campo «Etiqueta QR en» [D38], «Fotos no disponibles» [D43], importación CSV [D48] y la etiqueta «Inyección» [D49]. Propuesta: diseñarlas directamente en el desarrollo, sin prototipo v11 [PENDIENTE].

**Identidad visual del prototipo** [D14]: tokens del Manual de marca Aeris v1.2 (vigentes en el v1.3): hielo, carbón, cian de marca, azul profundo, gris pizarra y estados semánticos; Montserrat en títulos e Inter en texto, sin naranja en la app y sin degradados fuera del logo, foco visible de 2 px y objetivos táctiles de 44 px. Colores de estado: Pendiente neutro; Asignada y En ejecución info; Pdte. aprobación aviso; Finalizada ok; Cancelada alerta. Severidad: Alta alerta, Media aviso, Leve info.

**Plantilla del Informe de intervención:** diseñada en el Manual de marca v1.3 (sección «Plantilla del informe de intervención», ejemplo de 3 páginas A4) y en el Kit de marca v1.3 (componente `InformeIntervencion`).

# 6. Máquina de estados de la OT

## 6.1 Estados [DECISIÓN D1]

Se elimina el estado «En ruta / En camino». La máquina queda: **Pendiente → Asignada → En ejecución → Pendiente de aprobación → Finalizada**, más **Cancelada**.

| **Estado** | **Significado** | **Edición** |
| --- | --- | --- |
| Pendiente | Creada sin técnico asignado. | Gerente |
| Asignada | Técnico y fecha definidos. | Gerente (datos de planificación) |
| En ejecución | El técnico ha pulsado «Iniciar OT» tras identificar el equipo, o la ha creado en sitio. | Técnico asignado |
| Pendiente de aprobación | Parte enviado (completo o «No realizada»). Informe provisional generado. | Solo lectura; el Gerente decide |
| Finalizada | Aprobada. Informe definitivo. | Solo lectura; notas post-cierre del Gerente |
| Cancelada | Anulada con motivo obligatorio. | Solo lectura; notas post-cierre del Gerente |

## 6.2 Tabla de transiciones y roles

| **#** | **Origen → Destino** | **Rol** | **Disparador y validaciones** |
| --- | --- | --- | --- |
| T1 | — → Pendiente | Gerente / Sistema / Técnico | Creación manual; OT de continuación; próxima revisión confirmada al finalizar; «Crear OT correctiva» del técnico (por incidencia Alta o como próxima acción), creada al momento [D12]. Sin generación por cron en el MVP [D4]. |
| T2 | — → Asignada | Técnico | Correctiva creada en sitio sobre un equipo del inventario [D3, modificada por D12]: nace autoasignada en Asignada y pasa por el inicio normal (T5). Campos: equipo, motivo/avería, descripción, criticidad; con o sin checklist, elección fija [D13 S2]. Vinculable a la OT de origen (ot_origen_id). UUID generado en el dispositivo; funciona offline gracias al índice local del inventario [D26]. |
| T3 | Pendiente → Asignada | Gerente | Asigna técnico y fecha. Bloqueo si la OT requiere manipular refrigerante y el técnico no tiene certificado de gases vigente [D8], o si solo tiene el de carga inferior a 3 kg y el circuito tiene 3 kg o más [D40]. |
| T4 | Asignada → Asignada | Gerente | Reasignación o cambio de fecha, con la misma validación que T3. |
| T5 | Asignada → En ejecución | Técnico asignado | Valida que sigue Asignada, que sigue siendo el técnico asignado y el certificado si aplica. Equipo verificado (QR o manual) + estado de llegada → «Iniciar intervención». Registra la hora de inicio. |
| T6 | En ejecución → Pdte. aprobación | Técnico asignado | Con checklist: checklist completo, mediciones o «No medido + motivo», ≥3 fotos o excepción motivada, observaciones cuando toquen [D12], cada incidencia Alta con su decisión (resuelta en la visita, correctiva creada o riesgo comunicado al titular, este con motivo) [D28], firma y próxima acción. Con varios equipos, las validaciones se exigen en cada uno [D41]. Sin checklist: observaciones, mediciones elegidas, ≥3 fotos o excepción y firma. Confirmación explícita. Genera informe provisional. |
| T7 | Asignada / En ejecución → Pdte. aprobación | Técnico asignado | «No realizada» [D6] en OT asignadas por el Gerente; desde Asignada por D13 (S1). Motivo obligatorio, foto opcional. No exige checklist ni firma. |
| T8 | En ejecución → Finalizada | Gerente + Técnico | Aprobación automática activa. Mismas validaciones que T6. Genera la OT de la próxima acción. |
| T9 | Pdte. aprobación → Finalizada | Gerente (distinto del ejecutor) | Confirmación explícita; confirma o cambia la próxima revisión. Informe definitivo y envío automático a los destinatarios del cliente [D13 S4]. No pasa a Finalizada mientras haya fotos sin subir, salvo «Fotos no disponibles» con motivo [D43]. Si hay una incidencia Alta en «riesgo comunicado», pregunta al gerente si activa el aviso de riesgo del equipo [D42]. |
| T10 | Pdte. aprobación → En ejecución | Gerente | Solicitar subsanación con motivo obligatorio. El Gerente marca qué bloques se desbloquean (Fotos, Mediciones, Observaciones, Materiales) [D13 S5]. Se conservan datos, fotos y firma [D5]; el técnico reenvía directamente a Pdte. aprobación. |
| T11 | Pdte. aprobación → Asignada | Gerente | Reprogramar una OT «No realizada» con nueva fecha [D6]. |
| T12 | → Cancelada | Según tabla 6.3 | Motivo obligatorio; registra usuario, fecha/hora, motivo y estado anterior. No se reabre. Para una OT «No realizada» se reutiliza el motivo del técnico. |

## 6.3 Cancelación por estado [DECISIÓN D12]

| **Estado** | **Gerente / Admin** | **Técnico** |
| --- | --- | --- |
| Pendiente | Sí | No |
| Asignada | Sí | Solo correctivas creadas por él; en el resto, «No realizada» |
| En ejecución | Sí (y crea otra vinculada si hace falta) | Solo correctivas creadas por él; en el resto, «No realizada» |
| Pdte. aprobación | Solo si es «No realizada» | No |
| Finalizada / Cancelada | No; solo notas post-cierre | No |

## 6.4 Reglas generales

- Una OT En ejecución no se reasigna: el Gerente la cancela y crea una nueva vinculada. Si el primer técnico tenía datos sin sincronizar, se suben a la OT cancelada como histórico [D6]. La reasignación en caliente queda en [BACKLOG].

- Finalizada y Cancelada son estados finales de solo lectura para todos; solo se admiten notas post-cierre del Gerente, registradas en auditoría [D1].

- No existe estado «Pausada»: las pausas viven dentro de En ejecución [D12].

- Una OT puede incluir varios equipos de la misma instalación [D41]. Cada equipo tiene su llegada, checklist, arranque, mediciones e incidencias; la OT tiene un tiempo, materiales, observaciones generales, una firma y un informe. Los estados y transiciones son siempre de la OT completa.

- Cada OT registra fecha de creación, asignación, inicio, envío y cierre. Con trabajo offline, las marcas de tiempo proceden del dispositivo y se conserva también la hora de sincronización.

# 7. Cumplimiento normativo integrado

**Nota de control.** Que una regla esté en el producto no significa que esté verificada jurídicamente. Aeris se comunica como «preparado para RITE» y nunca promete cumplimiento legal automático. Las reglas marcadas como orientativas deben validarse con la normativa vigente y, cuando proceda, con un profesional habilitado.

## 7.1 Gases fluorados [DECISIÓN D7]

- **Circuito frigorífico** [D40]: la carga, las tCO₂eq, el control de fugas, el libro de gas y el QR de la exterior van con el circuito, no con cada unidad interior. Cada unidad interior es un equipo, porque así se revisa y se cobra. Un split 1×1 es un circuito con un equipo; un fancoil no tiene circuito propio; un chiller es su propio circuito. El criterio de carga por circuito se apoya en la guía de la Comisión Europea [IE-7]; confirmarlo con la autoridad autonómica antes del uso comercial [PENDIENTE].

- El circuito guarda carga de placa, carga adicional (con motivo, p. ej. longitud de línea) y carga total. Las tCO₂eq se calculan con la carga total: tCO₂eq = carga total (kg) × PCA / 1000.

- Se descarta justificar cargas superiores a la de placa por «purga de mangueras».

- Campos adicionales por circuito: sellado herméticamente (sí/no), sistema de detección de fugas (sí/no) y anexo del Reglamento al que pertenece el gas (I o II).

- Libro de gas por circuito, separado del historial general: fecha, operación (control de fugas, carga, recuperación, reparación de fuga), kg añadidos y recuperados, resultado, técnico y nº de certificado.

**Frecuencias de control de fugas — orientativas, pendientes de validación normativa** [INVESTIGACIÓN EXTERNA IE-1]:

| **Carga (gases anexo I)** | **Carga (gases anexo II, sección 1)** | **Sin sistema de detección** | **Con sistema de detección** |
| --- | --- | --- | --- |
| < 5 tCO₂eq | < 1 kg | Sin control periódico | — |
| 5 – < 50 tCO₂eq | 1 – < 10 kg | Cada 12 meses | Cada 24 meses |
| 50 – < 500 tCO₂eq | 10 – < 100 kg | Cada 6 meses | Cada 12 meses |
| ≥ 500 tCO₂eq | ≥ 100 kg | Cada 3 meses | Cada 6 meses |

Exenciones [DECISIÓN D13 F1, verificadas en el art. 5 del Reg. (UE) 2024/573 el 06/10/2026]: equipos sellados herméticamente y etiquetados como tales con menos de 10 tCO₂eq de gases del anexo I, menos de 2 kg de gases del anexo II, o menos de 3 kg en edificio residencial. Por eso la instalación guarda el dato «uso del edificio». Aeris calcula y avisa, pero no garantiza el cumplimiento: la responsabilidad sigue siendo del operador y del técnico.

## 7.2 Certificación del técnico [DECISIÓN D8]

- Bloqueo de asignación si la OT está marcada «con manipulación de refrigerante» y el técnico no tiene certificado de gases fluorados vigente registrado.

- Aviso (sin bloqueo) si el certificado caduca en los próximos 30 días o si la OT no implica refrigerante.

- Si un técnico sin certificado vigente crea una OT en sitio, el paso de refrigerante no se habilita; el sistema propone una correctiva para un técnico certificado como próxima acción.

- El número de certificado se carga desde el perfil y no es editable en la OT. Las erratas las corrige solo el Administrador en el perfil, con auditoría.

- Dos credenciales separadas en el perfil: certificado de gases fluorados (nº, tipo, caducidad), que figura en el paso de refrigerante y en el informe; y carné profesional RITE (opcional). Categorías del RD 115/2017 relevantes para climatización fija [IE-8]: «cualquier carga» y «carga inferior a 3 kg». La credencial guarda la categoría; la asignación se bloquea si el circuito tiene 3 kg o más y el técnico solo tiene la de menos de 3 kg. El matiz de los sistemas herméticos está [PENDIENTE de verificar] antes de E1; hasta entonces se aplica solo el límite de 3 kg.

## 7.3 RITE [DECISIÓN D4, D7]

- La periodicidad de revisión es el **plan de la empresa** por equipo (heredable del contrato, 6 meses por defecto), nunca un «plazo legal RITE».

- La periodicidad RITE depende de la potencia útil nominal total de la instalación, del uso del edificio, del tipo de equipo y del manual de uso y mantenimiento; por encima de 70 kW las operaciones son mensuales [IE-2, verificar en BOE consolidado].

- El PDF de cada OT se denomina **«Informe de intervención»**. El certificado de mantenimiento RITE es un documento anual con modelo autonómico, exigible por encima de 70 kW [IE-3]: queda en [BACKLOG].

- Se retiran del producto los textos que afirman cumplimiento («cumpliendo el libro de registro exigido por el RITE», «constituye el registro exigido para la inspección»).

## 7.4 Alertas de cumplimiento en el dashboard

Certificados próximos a caducar (30 días), controles de fugas próximos (orientativo) y garantías vencidas.

# 8. Decisiones pendientes

| **Tema** | **Estado** | **Siguiente paso** |
| --- | --- | --- |
| Precios y planes (D11) | [PENDIENTE] — propuesta registrada sin decidir: (a) modelo de precio como hipótesis, con opción por técnico y por empresa; (b) tramos solo con contenido del MVP; (c) sin cifras de competidores hasta verificarlas; (d) condiciones del piloto como hipótesis. Desde el 16/10, la **propuesta de precio v0** de la Ficha de negocio queda registrada como [HIPÓTESIS] (Anexo E). | Evaluar más adelante; validar disposición a pagar en el piloto. |
| Búsqueda de la marca «Aeris» | [PENDIENTE] — el nombre es definitivo [D23]. Hay marcas AERIS en el sector fuera de la UE y una app «Aeris Thermostat» [IE-9]; falta comprobar España y la UE. | Plan D44: búsqueda en TMview (fundadora) en las clases 9, 37 y 42. Si aparece algo, agente de propiedad industrial; si está limpio, solicitud en la OEPM (marca mixta «Aeris HVAC», clases 9 y 42). Antes de comprar dominio o publicar más con el logo. |
| Puntos técnicos a contrastar | Decididos (D9), pendientes de contraste: presión opcional en preventivo de split y punto de medida de intensidad. El término queda cerrado: «inyección» [D49]. | Revisión con el experto (sección 11 de la Definición del Aplicativo) y piloto. |
| Plantillas de checklist | Decididas (D10), pendientes de revisión ítem a ítem por el experto de campo (Anexo C). | Antes de E5; no bloquea E0–E4. |
| Diseño gráfico de la etiqueta QR | Contenido y tamaños decididos [D38]. | Claude prepara el diseño antes de E2. |
| Verificaciones normativas | Antes del uso comercial: tabla 3.1 IT 3.3 del RITE en el BOE consolidado; control de fugas por circuito [IE-7]. Antes de E1: matiz de herméticos en el certificado de menos de 3 kg [IE-8]. Valor de la firma y efectos de los warnings: dentro del paquete legal [D45]. Modelo de certificado de Asturias: al backlog, con el certificado anual RITE. Control de fugas (umbrales): verificado el 06/10 (IE-1). | Investigación y, en su caso, autoridad autonómica o profesional. |
| Revisión RGPD | [PENDIENTE] — datos del cliente final (fotos, firma, contactos, partes visibles por técnico). | Paquete legal [D45]: borradores de Claude en E6–E7 con los modelos de la AEPD [IE-10]; revisión de un profesional antes de E8. La beta usa datos ficticios o propios. |
| Contrato de encargo del tratamiento y condiciones del servicio | [PENDIENTE] — Aeris trata datos de los clientes de sus clientes (art. 28 RGPD). | Paquete legal [D45], antes de E8 y del primer cliente. |
| Piloto | Después del MVP [D18]: duración, condiciones y métricas de éxito. | Definir con las primeras empresas. |
| Relevancia de los umbrales de CO₂eq | [HIPÓTESIS] — qué proporción del segmento trabaja con equipos sujetos a control de fugas. | Preguntar a las primeras empresas. |
| Guía de tono y vocabulario en inglés | [PENDIENTE] — la guía de voz solo existe en español. | Antes de E5; revisión por alguien con inglés técnico de HVAC. |
| Prototipo v11 | [PENDIENTE] — D37, D38, D40, D41, D43 y el selector de idioma no están dibujados. | Recomendación: diseñarlos directamente en el desarrollo. |
| Impacto en el plan | [PENDIENTE de confirmar] — unas 2–3 semanas más por el inglés [D33] y las OT con varios equipos [D41], más unos 3–5 días por la importación CSV [D48]. | Revisar la fecha de la beta en la Definición del Aplicativo. |
| Hosting y email transaccional | [PENDIENTE] — el Maestro no fija proveedor; T9 necesita enviar el informe por email al aprobar. | Decidir en E0 (desde el 19/10/2026), con una prueba de envío del PDF. |
| CTA «Quiero ser empresa piloto» en la web | [PENDIENTE de confirmar] — D50 lo permite solo en la web; como el piloto va después del MVP [D18], la propuesta es que funcione como lista de espera («Apúntate y te avisamos cuando abramos el piloto»). | Confirmar antes de publicar la web. |
| Correcciones en documentos de marca | [PENDIENTE] — Guía de identidad verbal y Manual v1.3: eslogan «firmado» [D46], Pieza 1 y post sin piloto [D50], tres decisiones de D28 en la plantilla del informe, «inyección» [D49]. Ficha de negocio: autónomos [D47]. | Antes de publicar nuevas piezas. |
| Palabra clave principal de la web | [PENDIENTE] — «climatización» o «aire acondicionado» en el subtítulo, según el volumen del Planificador de Google Ads. | Antes de publicar la web. |
| Logo a una tinta y pulido para gran formato | [PENDIENTE] — sin impresión en esta fase. | Antes de materiales impresos. |

Cerrados el 16/10/2026: segmento y autónomos (D47), carga inicial de datos (D48), término «inyección» (D49), mención del piloto (D50), misión y valores (D51) y edad de Miguel (Anexo B). Cerrados el 14/10/2026: alcance del móvil del Gerente (D20 acotada), vista previa del Informe de intervención (la plantilla existe en el Manual v1.3) y nombre definitivo (D23, con la búsqueda de marca como pendiente aparte). En la ronda de pendientes: login (D19), plantillas como datos (D21), tipo de cliente (D22), confirmación de D28, nombre del menú (D37), etiqueta QR (D38), avisos visibles (D39) y fotos sin subir (D43).

La tabla completa de discrepancias resueltas y abiertas está en el Anexo A.

# 9. Backlog funcional identificado

Sale del backlog y pasa al MVP: **checklists adaptativos por tipología** [D1, D10].

- Rangos de referencia de mediciones y marcado automático de anomalías.

- Generación automática de preventivos por cron [D4].

- Calendario / agenda visual.

- Centro de notificaciones independiente del panel de alertas.

- Vista de solo lectura para el cliente / propietario.

- Plantillas de checklist editables por empresa [D10].

- Plantillas específicas para UTA, rooftop y otros [D10].

- Reasignación de OT en ejecución [D6].

- Certificado anual de mantenimiento RITE (>70 kW) [D7], con el modelo autonómico del Principado de Asturias.

- Firma electrónica avanzada o cualificada [D13 F2].

- Módulo de contratos (en el MVP, «contrato» es solo un dato opcional del que hereda la periodicidad) [D4].

- Campo «Acompañante / ayudante» en la OT.

- Trazabilidad de bombonas de refrigerante.

- Vinculación de materiales con stock / inventario (probablemente fuera del MVP).

- Registro autoservicio y prueba gratuita (en el MVP, el alta de empresa la hace Aeris).

- Importación CSV de usuarios y circuitos frigoríficos, y actualización masiva de registros ya importados (en el MVP solo se importan clientes, instalaciones y equipos nuevos) [D48].

- OT con equipos de varias instalaciones.

- Integración con impresoras térmicas de etiquetas.

- Otros idiomas además de español e inglés.

# 10. Arquitectura técnica de referencia

El detalle está en la Definición del Aplicativo v1.2 (secciones 6–10).

- Frontend: Next.js + React + TypeScript; Tailwind, React Hook Form, Zod y TanStack Query. Una sola app para técnico y gerente.

- Offline: Service Worker + IndexedDB/Dexie, con cola local de sincronización (Safari/iOS no soporta Background Sync). La PWA guarda sus OT, sus partes anteriores y un índice ligero de todo el inventario de la empresa para resolver cualquier QR sin cobertura [D26].

- Backend: Python + FastAPI + Pydantic. Base de datos: PostgreSQL.

- Almacenamiento de objetos (S3/R2/Azure Blob/GCS) para fotos y PDF, con URLs firmadas; compresión de fotos en el dispositivo.

- Redis y trabajos asíncronos cuando sean necesarios (p. ej., generación de PDF).

- Multiempresa: tenant_id en las tablas de negocio con Row-Level Security.

- Identificadores generados en el cliente (UUID) para OT y registros creados offline [D3].

- Auditoría en tabla de solo inserción; instantánea sellada con hash en el momento de la firma [D5], que incluye el SHA-256 de cada foto, calculado en el móvil antes de subirla [D27].

- Modelo de datos [D25]: además de lo ya previsto, la OT guarda observaciones técnicas, próxima acción propuesta, excepción de fotos con motivo y motivo de cancelación con estado anterior; cada incidencia guarda su decisión; el warning de criticidad tiene historial (quién y cuándo); las decisiones del Gerente (aprobación, subsanación con motivo y bloques) quedan registradas; el usuario elige la unidad de presión (bar / PSI).

- Nuevas tablas de la v1.5: `refrigerant_circuit` [D40] y `wo_equipment` [D41]; la credencial de gases guarda su categoría; el cliente, el idioma del informe; el usuario, el de la interfaz.

- Idiomas [D32]: next-intl con catálogos es / en; plantillas de checklist, informe y emails con textos por idioma; formato británico en inglés [D36]. Lo que escriben el técnico y el cliente no se traduce.

- Importación CSV [D48]: plantilla fija descargable, validación fila a fila con informe de errores, detección de duplicados y confirmación antes de guardar; cada importación queda en la auditoría. Solo en la web, para Administrador y Gerente.

- Hosting y email transaccional: [PENDIENTE] para E0.

- Sin Kubernetes ni microservicios prematuros.

# 11. Seguridad, privacidad y datos

Aislamiento entre empresas, contraseñas almacenadas de forma segura, expiración de sesión, roles y permisos, HTTPS, URLs firmadas, auditoría, copias de seguridad, exportación y borrado, y revisión RGPD. Las fotos y la firma pueden contener datos personales del cliente final: se aplicará minimización. Aeris actúa como encargado del tratamiento de los datos de los clientes de sus clientes, por lo que necesita un contrato de encargo (art. 28 RGPD) antes del primer cliente. Los requisitos legales concretos deben revisarse con un profesional antes de producción.

# 12. Flujo vertical prioritario y reglas de campo

## 12.1 Secuencia

- Crear empresa y usuarios.

- Crear cliente, instalación y equipo (características, QR), o importarlos desde CSV [D48].

- Crear OT y asignar técnico (o creación en sitio por el técnico).

- Abrir la OT en el móvil e identificar el equipo.

- Registrar el estado de llegada y pulsar «Iniciar OT».

- Ejecutar el checklist de la tipología.

- Comprobación funcional de arranque (5 puntos).

- Registrar mediciones.

- Registrar refrigerante o control de fugas, si aplica.

- Evidencias: fotos, materiales y horas.

- Observaciones técnicas y resultado.

- Firma del cliente.

- Proponer la próxima acción y enviar.

- Aprobación (manual o automática), informe definitivo y OT derivada.

## 12.2 Identificación e inspección de llegada [DECISIÓN D1]

- Escaneo del QR del equipo, también desde «Mis OT de hoy» [D15]. Alternativa si falta o está dañado: selección manual y confirmación del número de serie. Si el QR no corresponde a una OT del técnico, abre la ficha y ofrece crear una correctiva, también sin cobertura [D26]. Si el QR es de un circuito con varias unidades, el técnico elige la unidad.

- **Etiqueta QR** [D38]: el QR guarda solo un enlace con código opaco; debajo, un código corto legible para teclearlo si está dañado; marca de la mantenedora (nombre y teléfono) y «con Aeris» en pequeño; texto «Escanea para ver el mantenimiento · Scan for maintenance record». Tamaños de unos 100 × 60 mm (exterior) y 50 × 30 mm (interior), en PDF A4. Se pega en la unidad exterior, donde se toman las medidas; en la interior solo si la exterior es inaccesible. La ficha guarda «Etiqueta QR en: exterior / interior / otro». Se recomienda plastificarla.

- Antes de salir, «Antes de ir» muestra notas de acceso, riesgo comunicado y última incidencia del equipo, con «Cómo llegar» y «Llamar» [D15].

- La ficha muestra identificación, número de serie, garantía, ubicación y refrigerante.

- Estado de llegada, selección múltiple: Normal (excluyente), Ruido anómalo en compresor, Fuga visible de fluido/aceite, No arranca, Carcasa o condiciones exteriores degradadas, Otro (texto obligatorio). Ayuda de «Otro» con ejemplos de la entrevista técnica: bases de soporte podridas, aislante de tubería degradado, oxidación severa en muros.

## 12.3 Checklist por tipología y arranque [DECISIÓN D1, D10]

Tres plantillas específicas (expansión directa, fancoil, chiller) y una genérica, fijas en el MVP (contenido en el Anexo C). Antes de las mediciones, comprobación funcional obligatoria: señal de arranque, ventilación, evacuación de condensados, estabilidad (sin vibraciones) y circuitos sin fugas visibles.

## 12.4 Mediciones [DECISIÓN D9]

| **Medición** | **Unidad** | **Dónde** | **Obligatoriedad** |
| --- | --- | --- | --- |
| Temperatura de inyección | °C | Unidad interior | Según plantilla |
| Temperatura de retorno | °C | Unidad interior | Según plantilla |
| Tensión de alimentación | V (ref. 230 / 400) | Unidad interior / acometida | Según plantilla |
| Intensidad | A | Selector: acometida general / compresor / ventilador UI (por defecto compresor en UE para split) | Según plantilla |
| Presión alta / baja | bar / PSI | Unidad exterior | Split: opcional en preventivo; obligatoria si un punto del arranque es incidencia; siempre en correctiva [D13 S7] |
| Presiones de evaporación / condensación | bar / PSI | Chiller | Según plantilla |

- Ninguna medición es universal: un fancoil no tiene unidad exterior ni circuito de refrigerante.

- Toda medición obligatoria admite «No medido» con motivo obligatorio.

- Cada medición puede marcarse «⚠ Anómala»: hace obligatorias las observaciones y se destaca en el resumen y en el informe [D13 S3].

- Etiqueta «Inyección» con ayuda «aire impulsado a la estancia» [D49, modifica D9]. En inglés, «Supply air».

- Ayuda de la tensión: una caída respecto a la nominal (en la entrevista, 170 V en una línea que debería dar su tensión nominal) explica disparos térmicos y paradas del compresor; se marca como «⚠ Anómala». La referencia sigue siendo 230 / 400 V [D9].

## 12.5 Refrigerante y control de fugas [DECISIÓN D7]

- El paso de refrigerante aparece en OT Correctiva o de Instalación marcadas «con manipulación de refrigerante». En preventivos aparece la operación «Control de fugas» cuando el equipo está sujeto a control y le toca.

- Campos: tipo de refrigerante, carga de placa (lectura), kg añadidos, kg recuperados, ubicación de la fuga, prueba de estanqueidad superada y nº de certificado del técnico (precargado, no editable). Ayuda de la estanqueidad: prueba con nitrógeno o vacío, según la entrevista técnica.

## 12.6 Evidencias, tiempo, incidencias y observaciones [DECISIÓN D1]

- Mínimo tres fotos libres por OT [D12] (orientativo: antes, durante y después). Excepción «No se permite fotografiar» con motivo, auditada. Si las fotos se pierden antes de subirse (móvil roto o perdido), el gerente puede marcar «Fotos no disponibles» con motivo para aprobar; queda en la auditoría y en el informe [D43].

- Materiales: descripción, cantidad y unidad, sin catálogo ni stock (ejemplos de la entrevista: metros de aislante Armaflex, contactores, repuestos de bomba de condensados). Los kg de refrigerante no se duplican aquí.

- Tiempo calculado automáticamente desde «Iniciar intervención», descontando pausas; no editable y sin estado Pausada [D12]. Se muestra en horas decimales y se almacena en minutos.

- Incidencias con severidad Alta, Media o Leve. Cada incidencia Alta se cierra con una decisión: resuelta en la visita, correctiva creada (con su OT) o justificada con «riesgo comunicado al titular». Las tres cuentan como resueltas para enviar el parte [D28, confirmada con el experto de campo el 14/10/2026]. «Riesgo comunicado» exige motivo. El informe muestra cada decisión con quién y cuándo.

- Observaciones técnicas opcionales salvo incidencia, medición anómala, «No medido» u OT sin checklist, en cuyo caso son obligatorias [D12, modifica D1].

- Resultado: Correcto · Correcto con observaciones · Requiere seguimiento · No realizada.

## 12.7 Firma del cliente [DECISIÓN D5]

- Firma en pantalla del cliente o responsable, con nombre y cargo del firmante y marca de tiempo.

- Al firmar se guarda una instantánea de la versión del parte, sellada con hash, que incluye el SHA-256 de cada foto [D27]: sustituir una foto después de firmar rompe la huella.

- Es una firma electrónica simple: microcopy prudente («conformidad con la intervención») y bloque «Evidencias de firma» en el informe (firmante, hora, técnico y huella del parte). Nunca «firma digital» [D13 F2].

- [INVESTIGACIÓN EXTERNA 06/10/2026] La firma electrónica simple es admisible como prueba (art. 25.1 eIDAS) pero no equivale a la manuscrita; si se impugna, la empresa debe acreditarla (art. 3.2 Ley 6/2020 → art. 326.3 LEC). [PENDIENTE] revisión por un abogado antes de usarlo comercialmente.

## 12.8 Aprobación y rechazo [DECISIÓN D2, D5]

- Aprobación manual por un Gerente distinto del ejecutor; aprobación automática solo con el ajuste de empresa y usuario Gerente + Técnico.

- El rechazo exige motivo y devuelve la OT a En ejecución conservando datos, fotos y firma; no se exige firma nueva.

- Tras una subsanación, el técnico solo edita los bloques que el Gerente ha desbloqueado (Fotos, Mediciones, Observaciones, Materiales) y lo relacionado con el motivo [D13 S5].

- Si cambia datos ya firmados (mediciones, resultado, refrigerante), el informe final incluye el bloque «Modificaciones posteriores a la firma»: campo, valor anterior y nuevo, autor, fecha y motivo obligatorio.

## 12.9 Cancelación y visita no realizada [DECISIÓN D6]

- Cancelación: Gerente según la tabla 6.3; el técnico solo cancela las correctivas creadas por él [D12]. Motivo obligatorio (p. ej., equipo inaccesible, equipo dado de baja).

- «No realizada»: desde Asignada o En ejecución [D13 S1], el técnico envía la OT a aprobación con motivo; el Gerente cancela o reprograma. La visita queda en el historial para justificar el desplazamiento.

## 12.10 Próxima acción [DECISIÓN D4]

- El técnico propone: Programar próxima revisión · Crear OT correctiva · Cerrar sin acción (solo sin incidencias abiertas). En una OT sin checklist, «Crear OT correctiva» se sustituye por «Dejar la continuación al Gerente», solo con un problema sin resolver [D13 S6]. El Gerente confirma o cambia la próxima revisión al aprobar.

- «Crear OT correctiva» la crea el técnico al momento, en Pendiente [D12]. La próxima revisión se crea al pasar a Finalizada, en Pendiente (inmediata con aprobación automática). Si la OT se cancela, no se genera la revisión.

- «Programar próxima revisión» usa la periodicidad del equipo; el Gerente puede ajustar la fecha.

- Diferencia con T2: la correctiva de la próxima acción es para otro día (Pendiente); la creada en sitio nace Asignada al técnico y se inicia en el momento.

## 12.11 Warnings de criticidad [DECISIÓN D1]

- Ante anomalías graves de infraestructura o seguridad reiteradas y no subsanadas, el Gerente (o un usuario Gerente + Técnico) activa una marca de criticidad en la ficha del equipo. Se guarda el historial: texto, quién la activa y desactiva y cuándo [D25].

- La marca aparece destacada en los informes siguientes con la redacción «riesgo comunicado al titular», con fecha.

- Al aprobar una OT con una incidencia Alta en «riesgo comunicado», la app pregunta al gerente si activa la marca en el equipo [D42]. La decisión sigue siendo suya.

- Caso que lo motiva (entrevista técnica): la caída de una unidad condensadora por soportes metálicos oxidados avisados en visitas anteriores. Sirve para explicar la función, no como prueba de efectos legales.

- No se afirma que traslade responsabilidad civil o penal. Sus efectos legales son [HIPÓTESIS] y requieren revisión de un abogado antes de usarlos comercialmente.

## 12.12 Auditoría [DECISIÓN D1]

Cada modificación en una OT genera un registro permanente con: tenant_id, user_id, timestamp_utc, entity_id, action_type y delta_payload { field_changed, old_value, new_value }. Se auditan, como mínimo: transiciones de estado, cambios de datos de campo, rechazos y cancelaciones con su motivo, excepciones de fotos, decisiones sobre incidencias Altas, modificaciones posteriores a la firma, notas post-cierre y correcciones del certificado en el perfil.

## 12.13 Consulta de partes y envío del informe desde el móvil [DECISIÓN D16]

- En la ficha del equipo, el técnico ve solo **sus propios** partes anteriores (fotos, mediciones, firma). Los de otros técnicos aparecen como «no visibles», con la indicación de pedírselos al Gerente.

- Solo puede compartir el **Informe de intervención (PDF) de OT Finalizadas**. Con la OT en Pdte. aprobación, el informe es provisional y el botón queda desactivado con la explicación.

- Los avisos del equipo (riesgo comunicado, notas de acceso, última incidencia) son seguridad y acceso, no partes: se muestran a cualquier técnico [DECISIÓN D39]. De la última incidencia solo se muestran fecha, severidad, descripción breve y si sigue abierta; no fotos, mediciones ni firma.

## 12.14 Informe de intervención

- Plantilla del Manual de marca v1.3 y componente `InformeIntervencion` del Kit de marca v1.3.

- Estado en la cabecera: «Provisional · pendiente de aprobación» hasta la aprobación del Gerente; «Definitivo» después. El provisional no se puede compartir.

- Contenido: empresa, cliente e instalación, equipo, técnico y nº de certificado, cuatro cifras de resumen (tiempo efectivo, puntos revisados, incidencias, mediciones), resumen de incidencias, llegada, checklist, arranque, mediciones (anómalas destacadas, «No medido» con motivo), refrigerante, incidencias Altas con su decisión, fotos con fecha y hora, materiales, tiempo y pausas, observaciones, resultado, próxima acción, riesgo comunicado al titular si aplica, «Evidencias de firma» y «Modificaciones posteriores a la firma» si las hay.

- Con varios equipos, una sección por equipo [D41].

- Idioma: el del cliente, español o inglés [D34]; en inglés, formato británico [D36].

- Ningún texto afirma cumplimiento legal ni habla de «firma digital».

# 13. Fuera del MVP inicial

- Funciones basadas en IA.

- IoT, BACnet/Modbus y automatización avanzada.

- Optimización avanzada de rutas.

- Facturación completa (incl. Verifactu), nóminas y ERP.

- Inventario avanzado y control de stock.

- Aplicaciones nativas.

- Portal del cliente, multi-edificio, SLA y analítica de rentabilidad.

- Marketplace e integraciones masivas.

- Dashboards complejos y automatización regulatoria integral.

# 14. Validación comercial

**Decisión del 13/10/2026 [D18]:** el desarrollo del MVP avanza con la experiencia de campo del técnico experto como única validación funcional; el piloto con empresas queda para después del MVP. Riesgo reconocido (alto): el flujo puede no encajar en otras empresas. Mitigación: plantillas como datos, ajustes de empresa donde haya dudas, contraste con manuales de fabricante y enseñar la beta a empresas en cuanto exista.

**Piloto (después del MVP):** 3–5 empresas de 3–20 técnicos, preferentemente con mantenimiento recurrente, que hoy trabajen con Excel, Word y WhatsApp o con software fragmentado, y con volumen suficiente de equipos. Debe definir duración, usuarios, equipos, soporte, métricas, reuniones de seguimiento y condiciones posteriores.

**Métricas propuestas:** tiempo desde la creación hasta el cierre de la OT; % de OT cerradas con checklist, fotos y firma; horas administrativas ahorradas; % de preventivos a tiempo; revisitas por información incompleta; tiempo de entrega del informe; uso semanal por técnico; disposición a pagar.

**Umbrales de éxito del piloto** [HIPÓTESIS, del Plan de Acción]: más de 100 equipos dados de alta, al menos un 80 % de OT cerradas con checklist, fotos y firma, y 5 horas semanales ahorradas por empresa. Riesgo de abandono a vigilar: que no se adopte en los primeros 30–60 días o que los técnicos lo perciban como carga.

**Canal comercial inicial [DECISIÓN 13/10/2026]:** LinkedIn desde el perfil personal de la fundadora, sin página de empresa por ahora; llamada a la acción «Escríbeme y te lo enseño». La web comercial es básica [D31] y respalda ese canal, sin sustituirlo; su hero usa el lema de la campaña [D29] y la demo es de 15 minutos [D30].

**Lema y copy de la web** [DECISIÓN D46, 15/10/2026]: el eslogan pasa a **«El parte firmado antes de irte de la instalación»** (antes «cerrado»), porque el cierre lo hace el gerente al revisar las evidencias y aprobar, que es cuando el informe sale al cliente. Titular de la home: «Parte firmado en la instalación. Informe al cliente en cuanto lo apruebas.» Subtítulo: «Software de mantenimiento de climatización: tu técnico registra checklist, mediciones, fotos y firma, incluso sin cobertura. Tú revisas las evidencias, apruebas y el informe sale solo.» Reglas de copy: «firmado» en vez de «cerrado»; no decir «automático» sin mencionar la aprobación; el problema de los informes que no se envían se plantea como pregunta, no como dato.

**Mención del piloto** [DECISIÓN D50]: los posts no mencionan el piloto; la llamada «Quiero ser empresa piloto» solo aparece en la web (propuesta de formularla como lista de espera, sección 8). La web sale en español e inglés [D35]: la versión inglesa se dirige a empresas y técnicos angloparlantes que trabajan en España [HIPÓTESIS].

Las hipótesis a validar están en el Anexo B.

# 15. Próxima secuencia de trabajo

- Búsqueda de marca en TMview [D44] antes de comprar dominio o publicar más con el logo.

- Verificar el matiz de herméticos del certificado de menos de 3 kg antes de E1.

- E0 desde el 19/10/2026: fundaciones y prototipos de riesgo (PWA offline en iPhone y Android, fotos con URL firmada, PDF con WeasyPrint), y elección de hosting y email transaccional. Plan completo E0–E8 en la Definición del Aplicativo v1.2 (beta hacia finales de abril o principios de mayo de 2027, con el inglés y las OT con varios equipos; falta sumar la importación CSV [D48]).

- Corregir la Guía de identidad verbal, el Manual v1.3 y la Ficha de negocio según D46, D47, D49, D50 y D28.

- Revisión ítem a ítem de las plantillas de checklist con el experto de campo (antes de E5).

- Web comercial básica en español e inglés: 2–3 días, generada y revisada con IA, sin restar tiempo a la ruta crítica.

- Diseño gráfico de la etiqueta QR (Claude) y guía de tono en inglés (antes de E5).

- Cerrar las verificaciones normativas y legales pendientes (sección 8) antes del uso comercial.

- Beta de campo con el técnico experto (E8) y, después, piloto controlado con 3–5 empresas antes de ampliar módulos.

# 16. Registro de cambios

## 16.0 Cambios de la v1.6 respecto a la v1.5 (16/10/2026, consolidación documental)

- Revisión de todos los archivos del proyecto contra el Maestro v1.5 y ronda de pendientes con la fundadora.
- **D46** (15/10): eslogan «El parte firmado antes de irte de la instalación», titular y subtítulo de la home y reglas de copy (sección 14). Sustituye el lema de D29.
- **D47:** segmento de 3–20 técnicos; los autónomos se admiten pero no se buscan (sección 4).
- **D48:** importación CSV de clientes, instalaciones y equipos en el MVP (secciones 10 y 12.1). Usuarios y circuitos, a mano; el resto, al backlog.
- **D49:** «Inyección» en la app y en todos los documentos (modifica D9; sección 12.4).
- **D50:** el piloto no se menciona en los posts; la llamada a empresa piloto solo en la web.
- **D51:** misión, visión y valores de la Ficha de negocio (Anexo E).
- **D52:** limpieza documental: los documentos superados pasan a `Aeris_historico_2026-10-16.zip` y salen del proyecto.
- **Hipótesis:** propuesta de precio v0 (D11 sigue abierta), Miguel 30–50 con foco en 35–45, umbrales de éxito del piloto, Laura como segmento futuro, canales secundarios.
- **Pendientes nuevos:** hosting y email transaccional (E0), CTA de empresa piloto como lista de espera, correcciones en los documentos de marca, palabra clave de la web, impacto de la importación CSV en el plan.
- Ayudas de campo tomadas de la entrevista técnica (secciones 12.2, 12.4, 12.5, 12.6 y 12.11).
- Nuevo Anexo E (negocio y comercialización). Investigación externa: IE-11 (precios de la competencia, 01/10/2026) e IE-12 (Verifactu). Discrepancias: se resuelven #62 y #64–#69 y la #58; se abre #63. Se corrigen las referencias a la Definición del Aplicativo (v1.2).

## 16.1 Cambios de la v1.5 respecto a la v1.4 (14/10/2026, ronda de pendientes)

- **Confirmadas:** D19 (correo y contraseña), D21 (plantillas como datos, con textos en español e inglés), D22 (Empresa / Particular, NIF opcional, idioma del informe y «Notas de acceso») y D28 (con motivo obligatorio, confirmada con el experto de campo).
- **Nuevo requisito de idiomas** (petición de un cliente potencial): **D32** app preparada para varios idiomas desde E0; **D33** inglés completo en el MVP; **D34** idioma del informe por cliente; **D35** web en español e inglés; **D36** formato británico en inglés y unidades métricas.
- **D37:** menú «Personas» / «People».
- **D38:** etiqueta QR (contenido, tamaños y ubicación, según la experiencia del experto de campo).
- **D39:** avisos del equipo visibles para todo técnico, con la última incidencia limitada.
- **D40:** circuito frigorífico (en la empresa del experto, cada unidad interior de un multisplit se trataba y cobraba como un equipo).
- **D41:** OT con varios equipos de una instalación (el experto hacía todas las unidades en una sola visita).
- **D42:** pregunta del aviso de riesgo al aprobar.
- **D43:** «Fotos no disponibles» con motivo.
- **D44:** plan de marca (TMview → agente u OEPM).
- **D45:** paquete legal único antes de E8.
- **Certificado de gases:** categoría en la credencial y bloqueo por carga del circuito (sección 7.2).
- **Plan:** unas 2–3 semanas más; beta hacia finales de abril o principios de mayo de 2027.
- Investigación externa nueva: IE-7 a IE-10. Discrepancias: se resuelven #59 y #60; se abre #61.

## 16.2 Cambios de la v1.4 respecto a la v1.3 (14/10/2026)

- Se incorporan las decisiones del 13/10/2026 recogidas en la Definición del Aplicativo v1.0: **D18** (validación solo con el experto; piloto después del MVP), **D19** (login, propuesta), **D20** (móvil del gerente), **D21** (plantillas como datos, propuesta), **D22** (Empresa/Particular, propuesta), **D23** (Aeris, nombre definitivo) y **D24** (logos SVG actuales, solo uso digital). También el canal inicial: LinkedIn desde el perfil personal.
- Decisiones del 14/10/2026, tras revisar las Definiciones del Aplicativo y de la Web contra el Maestro y el Manual v1.3:
  - **D20 acotada:** el gerente consulta y decide en el móvil y da de alta clientes; el resto de altas y los ajustes, en la web.
  - **D25:** modelo de datos completo para T6 y el informe.
  - **D26:** índice ligero del inventario en la PWA para resolver cualquier QR sin cobertura.
  - **D27:** SHA-256 de cada foto en la instantánea firmada.
  - **D28:** una incidencia Alta justificada con «riesgo comunicado al titular» cuenta como resuelta, con decisión registrada (a confirmar con el experto de campo).
  - **D29:** el hero de la web usa el lema de la campaña.
  - **D30:** demo de 15 minutos en todos los textos.
  - **D31:** web comercial básica, generada y revisada con IA.
- Nuevas secciones 12.14 (Informe de intervención) y «Documentos derivados» en la sección 1.
- Pendientes: se cierran el alcance del móvil del gerente, la vista previa del informe y el nombre; se añaden búsqueda de marca, etiqueta QR, contrato de encargo del tratamiento y condiciones del servicio, confirmación de D28 y regla de fotos sin subir.
- Anexo A: se cierra la discrepancia #49 y se resuelven las #51–#57.
- Sin investigación externa nueva.

## 16.3 Cambios de la v1.3 respecto a la v1.2 (13/10/2026)

- Referencia del prototipo: v4 → **v10** en la jerarquía de fuentes, el estado actual y el inventario (secciones 1, 2 y 5). La sección 5 deja de ser una lista de cambios pendientes y pasa a inventario de la v10.

- Se incorporan decisiones tomadas en conversaciones posteriores a la v1.2 que ya estaban en el prototipo pero no en este documento:
  - **D12 (04/10/2026, base de la v5):** correctiva creada en sitio nace en Asignada (modifica T2/D3); cancelación por estado y el técnico cancela solo sus correctivas; mínimo 3 fotos libres; tiempo calculado con pausas, no editable, sin estado Pausada; observaciones opcionales salvo incidencia, anomalía, «No medido» u OT sin checklist (modifica D1); «Crear OT correctiva» se crea al momento en Pendiente.
  - **D13 (05–06/10/2026, v6):** S1 «No realizada» también desde Asignada; S2 correctiva con o sin checklist; S3 medición «⚠ Anómala»; S4 ficha mínima de cliente con instalaciones y destinatarios del informe; S5 subsanación por bloques; S6 próxima acción en OT sin checklist; S7 presiones del split (completa D9); F1 exenciones de control de fugas verificadas; F2 microcopy y evidencias de firma.

- Decisiones del 13/10/2026:
  - **D14:** prototipo alineado con el Manual de marca Aeris v1.2 (v7); login claro con logo A; colores de estado y severidad según el manual.
  - **D15:** el móvil es ante todo del técnico (v9): QR desde «Mis OT de hoy», «Antes de ir», «Cómo llegar» / «Llamar», partes anteriores con fotos. El Gerente tiene vistas móviles secundarias y se añade la pantalla Nuevo cliente (v8).
  - **D16:** el técnico solo ve sus propios partes; el PDF solo se comparte con la OT Finalizada (v10).
  - **D17:** el prototipo de referencia es la v10, con la v9 como copia; v4–v8 se eliminan del proyecto por espacio.

- Nuevos pendientes en la sección 8 y nueva discrepancia abierta en el Anexo A.2 (descripción del proyecto).

## 16.4 Cambios de la v1.2 respecto a la v1.1

- Nombre Aeris en todo el documento; Climatiza y PredictaHVAC como históricos.

- Estado: flujo vertical cerrado con validación experta; validación de mercado pendiente.

- Se añaden la jerarquía de fuentes y la leyenda de etiquetas.

- Roles: Administrador, Gerente y Técnico; «autónomo» pasa a ser el ajuste de aprobación automática; se eliminan los permisos por casillas (D2).

- Máquina de estados: se elimina «En ruta»; tabla de transiciones con roles; creación de OT en sitio (D3); visita «No realizada» y reprogramación; sin reasignación en ejecución (D6).

- Inspección de llegada y arranque de 5 puntos antes de las mediciones; horas decimales; observaciones técnicas; 3 fotos con excepción; materiales sin stock; auditoría con payload; warnings mínimos (D1).

- Checklists adaptativos pasan del backlog al MVP con tres plantillas y una genérica (D10); se añade Fancoil.

- Mediciones por tipología con «No medido + motivo»; intensidad con punto de medida; referencia 230/400 V; etiqueta «Impulsión» (D9).

- Gases: control de fugas en preventivos; tipos de OT sin «Inspección/ITE»; carga total como base de tCO₂eq; hermético, detección y anexo II en el modelo (D7).

- Certificado: bloqueo de asignación, aviso a 30 días, carnet no editable en OT y dos credenciales separadas; se cierra el pendiente del v1.1 (D8).

- Firma con instantánea sellada y bloque de modificaciones posteriores (D5).

- Próxima acción propuesta por el técnico y confirmada por el Gerente; periodicidad por equipo con 6 meses por defecto; sin cron (D4).

- El PDF por OT pasa a «Informe de intervención»; se retiran textos de cumplimiento legal.

- Precios: queda pendiente (D11) con propuesta registrada.

- Se añaden los anexos A (discrepancias), B (hipótesis), C (plantillas) y D (investigación externa).

# 17. Regla de trabajo para el Proyecto de Claude «Aeris – Gestor de mantenimiento HVAC»

- Este documento y sus versiones posteriores son la referencia consolidada del proyecto. Las referencias a «Proyecto de ChatGPT» en documentos antiguos se aplican a este Proyecto de Claude.

- El prototipo de referencia es la versión más reciente subida al proyecto (hoy v10). Al actualizar un documento o prototipo se conserva una copia de la versión anterior; las versiones superadas van al ZIP del histórico [D52].

- Se aplica la jerarquía de fuentes de la sección 1. Las contradicciones se señalan y se registran en el Anexo A; nunca se resuelven en silencio.

- Todo contenido se clasifica con las etiquetas de la leyenda, sin mezclar categorías.

- La información normativa, de mercado, de competencia o técnica que requiera actualidad se identifica como investigación externa, con fuente y fecha, y no se convierte en decisión sin confirmación de la fundadora.

- Control del alcance: antes de proponer algo nuevo se comprueba si está en el MVP, en el backlog o fuera del MVP, y se justifica por qué hace falta para validar el MVP.

- Cada conversación con decisiones termina con «Cambios para el Documento Maestro», separando decisiones, hipótesis, pendientes e investigación externa.

- La comunicación de marca sigue la identidad «Aliado de Taller» y nunca promete cumplimiento legal automático ni presenta hipótesis como hechos.

# Anexo A. Discrepancias resueltas y abiertas

## A.1 Resueltas

| **#** | **Tema** | **Resolución** | **Base** |
| --- | --- | --- | --- |
| 1 | Intensidad: unidad interior (E) frente a compresor en exterior (I) | Campo con selector de punto de medida; por defecto compresor en UE para split. | D9 |
| 2 | Ítems del checklist por tipología (E frente a I) | Fusión de E con lo válido de I; limpieza de batería del split como ítem opcional. | D10 |
| 3 | Carnet editable en OT (E) frente a prohibido (I) | No editable en OT; corrección solo en perfil por el Administrador, con auditoría. Carné RITE y certificado de gases separados. | D8 |
| 4 | «Revisión en 6 meses» fija frente a periodicidad por potencia | Periodicidad por equipo/contrato, 6 meses por defecto, como plan de empresa. | D4 |
| 5 | Módulo de gases solo en correctivas | Operación «Control de fugas» en preventivos cuando aplica. | D7 |
| 6 | Materiales (E) frente a inventario fuera del MVP (M) | Registro de materiales sí, stock no. | D1 |
| 7 | Técnico sin certificado: aviso o bloqueo | Bloqueo de asignación para OT con refrigerante; aviso a 30 días. | D8 |
| 8 | Nombres de roles | Administrador, Gerente, Técnico; autónomo como ajuste de empresa. | D2 |
| 10 | «129 €/usuario» frente a «35–129 €» de Praxedo | Se retiran las cifras y el adjetivo «abusivas» hasta verificar precios en euros con fecha. | Regla de marca; IE-4 |
| 11 | Warnings «trasladan responsabilidad civil y penal» | Redacción «riesgo comunicado al titular»; efectos legales como hipótesis. | D1; regla de marca |
| 12 | Estado: «se supera el prototipado» (E) frente a validación (M) | Cerrado funcionalmente con validación experta; mercado pendiente. | Jerarquía (M) |
| 13 | «En ruta» opcional (M, P) frente a eliminado (E, I) | Eliminado. | D1 |
| 14 | OT creada por el técnico (E, I) frente a solo OT asignadas (M) | Correctiva nueva vinculada, asignada a quien la crea. | D3 |
| 15 | Aprobación automática por ajuste (M, P) o por rol (E) | Ajuste de empresa + usuario Gerente + Técnico; nadie aprueba lo suyo sin ajuste. | D2 |
| 16 | Próxima acción: quién y cuándo | Propone el técnico, confirma el Gerente; se genera al finalizar. | D4 |
| 17 | Firma conservada tras rechazo e integridad | Instantánea sellada y bloque de modificaciones posteriores a la firma. | D5 |
| 18 | Visita fallida sin salida para el técnico | «No realizada» → Gerente cancela o reprograma. | D6 |
| 19 | Reasignación en ejecución | No se permite; cancelar y crear nueva vinculada. | D6 |
| 20 | Orden del checklist (P frente a E) | Orden de E: llegada → checklist → arranque → mediciones. | Jerarquía (E) |
| 21 | Opciones de llegada (4 en P, 6 en E) | Seis opciones de E, multiselección. | Jerarquía (E) |
| 22 | Minutos (P) frente a horas (E) | Horas decimales. | Jerarquía (E) |
| 23 | Recomendaciones (P) frente a observaciones técnicas (E) | Observaciones técnicas obligatorias con «Sin observaciones»; se mantiene «Resultado». | Jerarquía (E) |
| 24 | QR obligatorio (E) frente a «cuando proceda» (M) | QR con alternativa manual + nº de serie. | Jerarquía |
| 25 | Ayudante ejecuta (I) frente a sin credenciales (E) | Sin credenciales; campo acompañante en backlog. | Jerarquía (E) |
| 26 | Tres fotos obligatorias: ¿MVP? | Obligatorias con excepción motivada. | D1 |
| 27 | Carga superior justificada por purga de mangueras | Carga adicional con motivo; tCO₂eq con carga total. | D7 |
| 28 | Reglas de control de fugas incompletas | Hermético, detección y anexo II incorporados como orientativos. | D7; IE-1 |
| 29 | «Certificado de mantenimiento» por OT | «Informe de intervención»; certificado anual a backlog. | D7; IE-3 |
| 30 | Tipo de servicio «Inspección/ITE» | Eliminado; tipos Preventivo, Correctivo, Instalación. | D7 |
| 31 | Mediciones obligatorias universales | Obligatoriedad por plantilla con «No medido + motivo». | D9 |
| 32 | Tensión 220/380 V | Referencia 230/400 V. | D9 |
| 33 | «Inyección» (I) frente a «impulsión» (P) | Etiqueta «Impulsión», pendiente de contraste. Sustituida por «Inyección» (#66). | D9; D49 |
| 34 | Tipologías en alta (sin Fancoil) | Lista ampliada con Fancoil. | D10 |
| 36 | Datos presentados como hechos (2 h/día, 20 %, observación en terreno, testimonios) | Reclasificados como hipótesis o plantillas de ejemplo (Anexo B). | Regla de marca |
| 37 | «Checklist en 3 minutos» | Hipótesis a medir en el piloto. | Regla de marca |
| 38 | Piloto con 2–3 (PA) frente a 3–5 empresas (M) | 3–5 empresas; duración como hipótesis. | Jerarquía (M) |
| 39 | Trazabilidad de bombonas (I) | Backlog; fuera de la comunicación. | Control de alcance |
| 40 | Contratos y preventivo por calendario como módulos del MVP (A, PA) | Sin módulo de contratos ni cron; periodicidad por equipo. | D4 |
| 41 | Prototipo Django y nombre antiguo | Históricos; stack FastAPI. | Jerarquía (M) |
| 42 | Correctiva en sitio nace En ejecución (Maestro v1.2, T2) frente a Asignada (v5) | Nace Asignada, autoasignada, y pasa por T5. | D12 |
| 43 | Observaciones siempre obligatorias (v1.2) frente a obligatorias solo en casos (v5) | Opcionales salvo incidencia, anomalía, «No medido» u OT sin checklist. | D12 |
| 44 | Horas introducidas por el técnico (v1.2) frente a tiempo calculado (v5) | Calculado con pausas, no editable. | D12 |
| 45 | Solo el Gerente cancela (v1.2) frente a cancelación por estado (v5) | Tabla 6.3; el técnico cancela solo sus correctivas. | D12 |
| 46 | OT derivada al finalizar (v1.2) frente a «Crear OT correctiva» al momento (v5) | La correctiva se crea al momento; la próxima revisión, al finalizar. | D12 |
| 47 | Exención de control de fugas solo para anexo I (v1.2) | Exenciones completas del art. 5 verificadas. | D13 F1; IE-1 |
| 48 | Referencias al prototipo v4 / «futura v5» en el Maestro | Prototipo v10 como referencia. | D17 |
| 49 | La descripción del Proyecto en claude.ai decía «tras el prototipo v4» | Actualizada por la fundadora: ya dice v10. | Comprobado el 14/10/2026 |
| 51 | Definición del Aplicativo v1.0 (paridad total del gerente en móvil) frente a la decisión del 13/10 (ver lo mismo, uso secundario) y la propuesta del Maestro v1.3 | Consulta y decisiones en el móvil más alta de cliente; resto de altas y ajustes en la web. | D20 acotada (14/10) |
| 52 | «Falta la vista previa del Informe» (Maestro v1.3, Definición del Aplicativo v1.0) frente a la plantilla ya diseñada en el Manual v1.2/v1.3 | La plantilla del Manual v1.3 es la referencia; el equipo la implementa en E6. | Manual v1.3; sección 12.14 |
| 53 | Manual v1.3 (incidencia Alta «justificada con riesgo comunicado») frente a T6 («incidencias Altas resueltas») | La justificada cuenta como resuelta, con decisión registrada. | D28 (a confirmar con el experto) |
| 54 | Web como destino de los posts (Web v1.0) frente a «el perfil personal es el escaparate de los primeros 3–6 meses» (Marketing digital, Identidad verbal) y la campaña con CTA al privado | Web básica que respalda LinkedIn sin sustituirlo; plan de 1–2 días. | D31 |
| 55 | Lema de la campaña frente al título del hero de la web | El hero usa el lema de la campaña; desde el 15/10 es «El parte firmado antes de irte de la instalación» (#62). | D29; D46 |
| 56 | Duración de la demo: 15, 15–20 o 20 minutos según el documento | 15 minutos en todos los textos; huecos de 20 en la agenda. | D30 |
| 59 | Carga de refrigerante y control de fugas por equipo (Maestro v1.4) frente a multisplit con cada interior como equipo (experiencia de campo) | Circuito frigorífico con la carga; cada interior es un equipo. | D40; IE-7 |
| 60 | «Multidioma» fuera de alcance (Web v1.1) y segmento solo español frente a la petición de inglés de un cliente potencial | Español e inglés en la web y en la app. | D32–D36 |
| 57 | Entrevistas con empresas antes de implementar (Maestro v1.3, sección 15) frente a validación solo con el experto | Validación con el experto; piloto después del MVP. Riesgo registrado en la sección 14. | D18 (decisión de la fundadora) |
| 58 | Las instrucciones del Proyecto llamaban a Aeris «nombre provisional» | Comprobado el 14/10/2026: ya dicen «Aeris». La sección «Contexto» aún habla del «prototipo HTML v4»: la fundadora puede actualizarla. | Comprobado |
| 62 | Eslogan «cerrado» (D29, Ficha, Guía, prompts del Manual v1.3) frente a «firmado» (decisión del 15/10) | «El parte firmado antes de irte de la instalación». Los documentos de marca se corrigen (sección 8). | D46 |
| 64 | Segmento: Maestro 3–20 técnicos, Ficha «pymes y autónomos, mínimo 1», Plan de negocio «no servir a la vez a autónomos» | 3–20 técnicos; autónomos admitidos, no buscados. | D47 |
| 65 | Miguel: 30–50 años (Anexo B) frente a 35–45 (Ficha) | 30–50 años, con foco en 35–45. | Decisión de la fundadora (16/10) |
| 66 | «Impulsión» (D9) frente a «inyección» (Guía, Manual v1.3, instrucciones del Proyecto) | «Inyección» en todo. Cierra el punto «f» de D9 y la #33. | D49 |
| 67 | Pieza 1 del Manual v1.3 y muestras de la Guía con «Buscamos 5 empresas…» frente a D18 y la decisión del 13/10 (primer post sin piloto) | Sin piloto en los posts; llamada a empresa piloto solo en la web. | D50 |
| 68 | Plantilla del informe (Manual v1.3) con 2 decisiones por incidencia Alta frente a D28, con 3 | Manda el Maestro: tres decisiones (resuelta en la visita, correctiva creada o riesgo comunicado). Se corrige el Manual. | Jerarquía (M); D28 |
| 69 | Ficha, Guía y Plan prometen pasar los Excel del cliente frente a un MVP sin importación | Importación CSV de clientes, instalaciones y equipos en el MVP. | D48 |

## A.2 Abiertas

| **#** | **Tema** | **Estado** |
| --- | --- | --- |
| 9 / 37 / 63 | Precio: D11 sin cifras; Ficha 29 / 25 / 23 €/técnico; Plan de negocio 35–50 €/técnico; Plan de Acción 79–149 €/empresa | [PENDIENTE] D11 — la propuesta v0 de la Ficha queda como hipótesis (Anexo E). |
| 35 | Valor de la firma electrónica simple | [PENDIENTE] revisión de abogado. |
| 11 | Efectos legales de los warnings | [HIPÓTESIS] — revisión de abogado. |
| 28 | Validación normativa de frecuencias de control de fugas y periodicidad RITE | [PENDIENTE] verificación en fuentes primarias. |
| b, c de D9 | Presión en preventivo y punto de intensidad | Decidido; pendiente de contraste con el experto y en el piloto. El término «f» se cerró con D49. |
| 50 | Documentos históricos que citan el prototipo v4 (Maestro v1.1, Resumen de chats, Resumen de la entrevista técnica) | El Maestro v1.1 y el Resumen de chats están en el ZIP del histórico [D52]; prevalece este Maestro. Las menciones del resumen de la entrevista a «v4» describen lo revisado en esa sesión y son correctas. |
| 61 | Prototipo v10 frente a D37, D38, D40, D41, D43 y el selector de idioma | [PENDIENTE] — propuesta: diseñarlos en el desarrollo, sin v11. |

# Anexo B. Hipótesis por validar

| **Hipótesis** | **Origen** | **Cómo validarla** |
| --- | --- | --- |
| Buyer persona «Miguel» (instalador-mantenedor, 30–50 años con foco en 35–45, pyme de 3–20 técnicos; día a día, frenos y canales en la Ficha de negocio) | Cliente ideal; Ficha de negocio | Entrevistas y piloto |
| Los técnicos pierden hasta 2 horas diarias en papeleo | Identidad verbal | Medición base antes del piloto |
| Las pymes pierden hasta un 20 % de capacidad productiva | Identidad verbal | Sin fuente; no usar hasta tener datos |
| Ahorro de 5+ horas administrativas por semana y empresa | Plan de Acción v2 | Métrica del piloto (incoherente con la anterior) |
| Checklist completado en 3 minutos | Identidad / Marketing | Tiempo real medido en la beta y el piloto |
| Propuesta de precio v0: 29 / 25 / 23 €/técnico/mes por tramos (1–4, 5–9, 10–20), pago anual con 2 meses gratis, precio de fundador 12 meses para las 5 primeras empresas | Ficha de negocio | Disposición a pagar en el piloto (D11) |
| Piloto de 14–30 días con 50 % de descuento | Modelo de negocio / Identidad | Negociación con las primeras empresas |
| Proporción del segmento con equipos sujetos a control de fugas | Maestro v1.1 | Primeras empresas |
| Los warnings protegen frente a reclamaciones | Entrevista / Identidad | Consulta jurídica |
| Los técnicos adoptarán una PWA y el offline es crítico | Cliente ideal | Uso semanal por técnico en la beta y el piloto |
| Presión opcional en preventivo y punto de intensidad | D9 | Contraste con el experto y con técnicos del piloto |
| Precios de la competencia | Competencia / Legalidad | Verificación en webs oficiales en euros, con fecha |
| El flujo validado por un solo técnico encaja en otras empresas | D18 | Beta enseñada a empresas y piloto |
| Rasgos visuales «De taller» y «Nativa-HVAC» | Manual de marca v1.3 | Piloto |
| Hay suficientes empresas y técnicos angloparlantes en España para justificar el inglés | Petición de un cliente potencial (D33, D35) | Visitas y solicitudes de demo de la web en inglés; empresas del piloto |
| Umbrales de éxito del piloto: más de 100 equipos, al menos un 80 % de OT completas, 5 h/semana ahorradas por empresa | Plan de Acción | Piloto |
| Facility Managers («Laura») como segmento posterior, a más de 12 meses | Plan de negocio | Fuera del MVP; revisar tras el piloto |
| Canales secundarios: venta directa a 20–30 empresas locales, email con 20–30 leads, partners (distribuidores, formadores RITE, asociaciones) tras el piloto | Plan de negocio | Respuesta de los primeros contactos |

# Anexo C. Plantillas iniciales de checklist

Contenido decidido (D10), pendiente de revisión ítem a ítem por el experto de campo antes de E5. Plantillas fijas en el MVP; no editables por la empresa. Se implementan como datos versionados: este anexo es la v0 y la revisión del experto entra como v1 [D21]. Cada ítem lleva su texto y su ayuda en español e inglés [D33].

| **Plantilla** | **Equipos** | **Ítems** |
| --- | --- | --- |
| Expansión directa | Split de pared, cassette, conductos, multisplit/VRV | Filtros de aire · Bandeja de condensados · Desagüe por gravedad · Bomba de condensados (si existe) · Turbina/blower de la unidad interior · Limpieza de batería/evaporador (opcional, según contrato) |
| Fancoil | Fancoil (unidad terminal de agua) | Blower · Estado del serpentín · Válvulas y llaves de corte · Purgadores · Tuberías y aislamiento · Bandeja y drenaje de condensados |
| Chiller | Enfriadora / planta de agua | Bombas de circulación · Presiones de evaporación y condensación · Intercambiadores (placas o tubulares) · Cuadro eléctrico · Elementos de seguridad |
| Genérica | UTA, rooftop, otros | Inspección visual · Limpieza general · Funcionamiento · Fugas visibles · Campo libre |
| Común a todas | — | Estado de llegada · Arranque 5 puntos (señal de arranque, ventilación, evacuación, estabilidad, circuitos) · Mediciones según D9 |

# Anexo D. Investigación externa

Consultada el 01/10/2026 (IE-1 a IE-5) y el 06/10/2026 (verificación de IE-1 e IE-6). Ningún hallazgo es decisión salvo donde se indica la decisión que lo incorpora. Sin consultas nuevas en la v1.4; IE-7 a IE-10 se consultaron el 14/10/2026 para la v1.5. IE-11 e IE-12 recogen en la v1.6 datos de documentos del proyecto que no se habían registrado; no son consultas nuevas. El Manual de marca v1.3 registra aparte la referencia al art. 50 del Reglamento de IA (transparencia de imágenes generadas).

| **Ref.** | **Hallazgo** | **Fuente** | **Estado** |
| --- | --- | --- | --- |
| IE-1 | Control de fugas (Reg. UE 2024/573, art. 5): umbral de 5 tCO₂eq (anexo I) o 1 kg (anexo II); frecuencias de 12/6/3 meses que se duplican con sistema de detección; exención de herméticos etiquetados con menos de 10 tCO₂eq (anexo I), menos de 2 kg (anexo II) o menos de 3 kg en edificio residencial. | BOE (DOUE-L-2024-80236); EUR-Lex CELEX:32024R0573; FEDA | Incorporado (D7); verificado en art. 5 el 06/10/2026 (D13 F1) |
| IE-2 | Periodicidad RITE (IT 3.3 tras RD 178/2021): depende de potencia, uso y tipo de equipo; mensual por encima de 70 kW; hasta 2 años con supervisión remota en ≤70 kW. Instalaciones de 5–70 kW mantenidas por empresa mantenedora; contrato obligatorio por encima de 70 kW. | MITECO (nota aclaratoria RD 178/2021); Gobierno de Aragón; texto del RITE | Base de D4; verificar tabla 3.1 en BOE consolidado |
| IE-3 | Certificado de mantenimiento RITE: anual, exigible a instalaciones de más de 70 kW, con modelo autonómico. | Generalitat Valenciana; Gobierno de Aragón; Eurofins | Backlog (D7); consultar modelo de Asturias |
| IE-4 | Praxedo: planes desde 39 $/usuario/mes (39, 69, 99, 149 $), mínimo 5 usuarios; importes en USD. | praxedo.com/pricing | Retirada de cifras comerciales; precio en euros sin verificar |
| IE-5 | CertiGas (certigas.app): app española de libro de gases fluorados con cálculo automático de periodos de control. | certigas.app | Competidor no analizado; pendiente |
| IE-6 | Firma electrónica simple: admisible como prueba (art. 25.1 Reg. eIDAS) sin equivaler a la manuscrita; carga de la prueba en quien la aporta si se impugna (art. 3.2 Ley 6/2020 → art. 326.3 LEC). Consultada el 06/10/2026. | Reg. (UE) 910/2014; Ley 6/2020; LEC | Base de D13 F2; pendiente de abogado |
| IE-7 | La carga se determina por la estructura técnica, el circuito de refrigerante; los circuitos totalmente separados se evalúan cada uno por su carga. Guía del reglamento anterior (517/2014); la guía de AREA sobre el 2024/573 no lo aclara. | Comisión Europea, hoja informativa para técnicos y usuarios (climate.ec.europa.eu, 2016); AREA, guía F-gas 2024 | Base de D40; confirmar con la autoridad autonómica |
| IE-8 | RD 115/2017: certificados de manipulación de equipos con sistemas frigoríficos «de cualquier carga» y «de carga inferior a 3 kg» de gases fluorados; aparte, vehículos, extinción, disolventes y aparamenta eléctrica. | Material formativo de la Junta de Castilla-La Mancha (empleoyformacion.castillalamancha.es) | Base de la categoría en la credencial; verificar herméticos en el BOE |
| IE-9 | Marcas AERIS de Aeris Environmental Ltd. en EE. UU. (clases 37 y 40, limpieza y tratamiento de sistemas HVAC); app «Aeris Thermostat» de Nuve Home (termostato con alertas de mantenimiento). Sin comprobar España ni la UE. | USPTO 3264347 y 3645441 (vía gleanmark.com); appshunter.io | Base de D44 |
| IE-10 | La AEPD publica un modelo de cláusulas y una guía de directrices para contratos de encargo del tratamiento, y orientaciones para prestadores de servicios en la nube y para pymes. | aepd.es | Base de los borradores de D45 |
| IE-11 | Precios de la competencia consultados el 01/10/2026: Fixner desde 29 €/mes con 2 usuarios y unos 8 € por usuario adicional (fuentes secundarias); CertiGas 8,99 / 16,99 / 34,99 €/mes; Fracttal One con versión gratuita y planes bajo consulta; Praxedo en USD (IE-4). Mapa competitivo sin verificar: CityTroops, MaintainX, Infraspeak, Protecnus, Rosmiman/FAMA. | Ficha de negocio (fixner.com, softwaredoit.es, certigas.app, fracttal.com, g2.com, capterra.com); Plan de negocio | No usar en comunicación hasta reverificar en las webs oficiales |
| IE-12 | Verifactu (RD 1007/2023): obligación prevista desde el 1/1/2027 para sociedades y julio de 2027 para el resto. | Plan de Acción v2 (fuente secundaria: holded.com) | Sin verificar en el BOE; sin impacto en el MVP (facturación fuera) |

# Anexo E. Negocio y comercialización

Resumen del contenido de negocio vigente. El detalle vive en la *Ficha de negocio*; lo que no está aquí y estaba en el Plan de negocio o el Plan de Acción está en el ZIP del histórico [D52].

**Misión, visión y valores** [DECISIÓN D51]

- **Misión:** ayudar a empresas de climatización, pymes y autónomos del sector HVAC, a cerrar sus intervenciones de mantenimiento con toda la documentación y las evidencias en un solo lugar: menos papeleo, menos trabajo administrativo y todo listo para cualquier auditoría, de forma fácil, ágil y segura. *Versión corta:* que cada intervención termine con su parte firmado y documentado. Sin pasar partes a limpio.
- **Visión:** en cinco años, ser la herramienta con la que las pymes y los autónomos de climatización trabajan con orden: técnicos que firman el parte en la instalación, oficinas que encuentran cualquier historial en segundos y clientes que reciben un informe claro de cada visita.
- **Valores:** Sencillez (si no se puede usar con prisa, en una cubierta o en un sótano sin cobertura, no entra), Claridad, Trazabilidad y Transparencia (la responsabilidad técnica es del profesional habilitado; Aeris aporta el orden y las evidencias).
- Nota: la misión y la visión nombran a los autónomos como usuarios posibles; el segmento objetivo sigue siendo 3–20 técnicos [D47].

**Producto y oferta** [HIPÓTESIS]

- Un único producto: suscripción por técnico al mes; cuenta como técnico quien cierra partes en la app. Usuarios de oficina incluidos.
- Incluye puesta en marcha acompañada (carga de datos con la importación CSV [D48] y una sesión de formación) y soporte por email y WhatsApp en horario laboral.
- Propuesta de precio v0 y oferta de lanzamiento: Anexo B. D11 sigue abierta.
- Lo que Aeris no tiene: facturación, planificación de rutas y casos de éxito publicados.

**Competencia** [INVESTIGACIÓN EXTERNA IE-4, IE-5, IE-11]

- Posicionamiento: ningún competidor revisado combina un flujo hecho para climatización con un precio y una puesta en marcha pensados para pymes. Fixner y Praxedo son generalistas (la empresa construye el parte), CertiGas cubre solo los gases y Fracttal se orienta a empresas medianas y grandes.
- Diferencia de Aeris: hecho para climatización, la intervención completa de la orden al informe, funciona sin cobertura y nace del taller.

**Canales** [DECISIÓN 13/10/2026 para LinkedIn; el resto, HIPÓTESIS]

- Principal: LinkedIn desde el perfil personal de la fundadora, con la web básica de apoyo (sección 14).
- Secundarios, por orden: venta directa a empresas locales, email cuando haya base de contactos y partners tras el piloto (Anexo B).
- Dónde se informa Miguel: grupos de WhatsApp de instaladores, boca a boca, distribuidores de material, asociaciones, YouTube y Google. Palabras clave por intención en la Ficha; se evitan «GMAO», «CMMS» y «field service».

**Segmentos futuros** [FUERA DEL MVP]: Facility Managers («Laura»), multi-edificio y SLA, a más de 12 meses.

**Empresa y financiación** [HIPÓTESIS, sin impacto en el MVP]: forma jurídica (autónoma al inicio y sociedad limitada al escalar), financiación (ENISA, CDTI, ayudas a la digitalización, socio comercial o preventas) y visión a dos años quedan en el histórico como referencia, sin decisión.

Aeris · Documento Maestro v1.6
