# Aeris · Definición del Aplicativo (MVP) v1.4

Oct 13, 2026 · @Jeannine

Versión 1.4 · 16/10/2026. Los cambios están en las secciones 17 (v1.1),
18 (v1.2), 19 (v1.3) y 20 (v1.4). Las versiones anteriores se conservan
en el proyecto como *Aeris-Definicion_aplicativo_MVP-v1.2* y *-v1.3*.

## 1. Resumen, objetivo y decisiones

El MVP de Aeris es una aplicación web multiempresa con dos caras sobre
la misma base de código: una PWA móvil para que el técnico ejecute y
cierre la intervención, también sin cobertura, y un panel web para que
el gerente planifique, apruebe y consulte. El resultado de cada
intervención es un parte cerrado, firmado, con evidencias, trazable y
con un Informe de intervención en PDF.

**Segmento:** empresas de mantenimiento HVAC de 3–20 técnicos en España.
Base inicial en Oviedo (Asturias).

**Flujo vertical:** cliente → instalación → equipo → OT → inspección de
llegada → checklist por tipología → arranque → mediciones y fotos →
refrigerante (si aplica) → firma → aprobación → informe PDF → próxima
acción.

**Fuente funcional de referencia:** Documento Maestro v1.6 (Anexo 1).
Este documento lo resume para el equipo y añade lo técnico. Si hay
conflicto, manda el Maestro y se avisa a la fundadora.

**Decisiones de esta versión (13/10/2026)**

| \#  | Tema                       | Decisión                                                                                                                                                                                                                                                                                                                                                                   | Estado                                                                |
|-----|----------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------|
| D18 | Validación                 | El desarrollo avanza con la experiencia de campo del técnico experto del proyecto como única validación funcional. El piloto con empresas queda para después del MVP.                                                                                                                                                                                                      | \[DECISIÓN\]                                                          |
| D19 | Login                      | Correo + contraseña. El administrador invita a los usuarios por email. Recuperación de contraseña por email. Sesión larga renovable en la PWA.                                                                                                                                                                                                                             | \[DECISIÓN\] (confirmada el 14/10)                                    |
| D20 | Móvil del gerente          | En el móvil el gerente consulta todo y decide: aprobar, subsanar, reprogramar, asignar y cancelar OT, y da de alta clientes. El resto de altas (equipos, usuarios) y los ajustes se hacen en la web; esas pantallas son responsive, pero no se optimizan ni se prueban como flujo móvil. El técnico sigue siendo el usuario prioritario del móvil (acotada el 14/10/2026). | \[DECISIÓN\]                                                          |
| D21 | Plantillas de checklist    | Se implementan como datos versionados, no como código. El desarrollo arranca con el Anexo C del Maestro como v0 y la revisión del experto se carga como v1 sin tocar código. Cada ítem lleva su texto y su ayuda en español e inglés.                                                                                                                                      | \[DECISIÓN\] (confirmada el 14/10)                                    |
| D22 | Tipo de cliente            | Campo Empresa / Particular, Empresa por defecto. Solo cambia los campos de identificación y la cabecera del informe. NIF opcional para particulares; la ficha guarda también el idioma del informe (D34). «Notas de acceso» en la instalación.                                                                                                                             | \[DECISIÓN\] (confirmada el 14/10)                                    |
| D23 | Nombre                     | Aeris es el nombre definitivo.                                                                                                                                                                                                                                                                                                                                             | \[DECISIÓN\]                                                          |
| D24 | Logo                       | Se usan los SVG actuales. Solo uso digital en esta fase.                                                                                                                                                                                                                                                                                                                   | \[DECISIÓN\]                                                          |
| D25 | Modelo de datos            | Se completan los campos que exigen T6 y el informe: observaciones técnicas, próxima acción, excepción de fotos, motivos de cancelación y subsanación, decisión de cada incidencia Alta e historial del warning de criticidad (sección 7).                                                                                                                                  | \[DECISIÓN\]                                                          |
| D26 | QR sin cobertura           | La PWA guarda un índice ligero de todo el inventario de la empresa para resolver cualquier QR sin cobertura (sección 8).                                                                                                                                                                                                                                                   | \[DECISIÓN\]                                                          |
| D27 | Integridad de las fotos    | La instantánea firmada incluye el SHA-256 de cada foto, calculado en el móvil antes de subirla (sección 10).                                                                                                                                                                                                                                                               | \[DECISIÓN\]                                                          |
| D28 | Incidencias Altas          | Una incidencia Alta justificada con «riesgo comunicado al titular» cuenta como resuelta para enviar el parte, con la decisión registrada.                                                                                                                                                                                                                                  | \[DECISIÓN\] (confirmada con el experto el 14/10; motivo obligatorio) |
| D32 | Idiomas                    | App preparada para varios idiomas desde E0: textos en catálogos, idioma por usuario y plantillas con texto por idioma.                                                                                                                                                                                                                                                     | \[DECISIÓN\]                                                          |
| D33 | Inglés en el MVP           | Interfaz, plantillas, informe y emails en español e inglés, a petición de un cliente potencial.                                                                                                                                                                                                                                                                            | \[DECISIÓN\]                                                          |
| D34 | Idioma del informe         | Se elige en la ficha del cliente; español por defecto.                                                                                                                                                                                                                                                                                                                     | \[DECISIÓN\]                                                          |
| D36 | Formato en inglés          | Británico: punto decimal y fechas 07/10/2026. Unidades métricas en los dos idiomas.                                                                                                                                                                                                                                                                                        | \[DECISIÓN\]                                                          |
| D37 | Menú de personas           | «Personas» / «People», con el botón «Invitar a una persona».                                                                                                                                                                                                                                                                                                               | \[DECISIÓN\]                                                          |
| D38 | Etiqueta QR                | Código opaco, código corto legible y marca de la mantenedora. 100 × 60 mm para la exterior y 50 × 30 mm para la interior; se pega en la exterior salvo si es inaccesible.                                                                                                                                                                                                  | \[DECISIÓN\]                                                          |
| D39 | Avisos del equipo          | Visibles para todo técnico; de la última incidencia, solo fecha, severidad, descripción breve y si sigue abierta.                                                                                                                                                                                                                                                          | \[DECISIÓN\]                                                          |
| D40 | Circuito frigorífico       | Nueva entidad con la carga, las tCO₂eq, el control de fugas, el libro de gas y el QR de la exterior. Cada unidad interior es un equipo.                                                                                                                                                                                                                                    | \[DECISIÓN\]                                                          |
| D41 | OT con varios equipos      | Una OT puede incluir varios equipos de la misma instalación, con una sola firma y un solo informe.                                                                                                                                                                                                                                                                         | \[DECISIÓN\]                                                          |
| D42 | Aviso de riesgo al aprobar | Si se aprueba una incidencia Alta en «riesgo comunicado», la app pregunta al gerente si activa el aviso de riesgo del equipo.                                                                                                                                                                                                                                              | \[DECISIÓN\]                                                          |
| D43 | Fotos sin subir            | La OT no pasa a Finalizada hasta subirlas, salvo «Fotos no disponibles» con motivo, marcado por el gerente.                                                                                                                                                                                                                                                                | \[DECISIÓN\]                                                          |
| D45 | Paquete legal              | Una sola revisión profesional antes de E8; la beta usa datos ficticios o propios.                                                                                                                                                                                                                                                                                          | \[DECISIÓN\]                                                          |

## 2. Alcance del MVP

El MVP cubre una intervención completa y nada más: OT + móvil +
checklist + evidencias + firma + informe. No es una GMAO completa.
Cualquier funcionalidad fuera de esta lista necesita la aprobación de la
fundadora.

| Dentro del MVP                                                                        | Fuera del MVP (backlog o descartado)                                    |
|---------------------------------------------------------------------------------------|-------------------------------------------------------------------------|
| Empresas, usuarios y tres roles (Administrador, Gerente, Técnico)                     | Facturación (incl. Verifactu), nóminas, ERP                             |
| Clientes con instalaciones y destinatarios del informe                                | Portal o vista del cliente final                                        |
| Equipos con tipología, cargas de refrigerante, QR y libro de gas                      | Inventario y control de stock                                           |
| OT Preventiva / Correctiva / Instalación con máquina de estados T1–T12                | Generación automática de preventivos por cron                           |
| PWA del técnico con trabajo offline                                                   | Aplicaciones nativas iOS/Android                                        |
| Checklist por tipología (4 plantillas fijas), arranque de 5 puntos, mediciones        | Plantillas editables por la empresa; plantillas UTA/rooftop específicas |
| Refrigerante, control de fugas y certificado del técnico                              | Trazabilidad de bombonas                                                |
| Fotos (mínimo 3), materiales sin stock, tiempo con pausas                             | Rangos de referencia y anomalías automáticas                            |
| Firma del cliente (electrónica simple) con instantánea sellada                        | Firma electrónica avanzada o cualificada                                |
| Aprobación, subsanación, «No realizada», cancelación, próxima acción                  | Reasignación de una OT en ejecución                                     |
| Informe de intervención PDF y envío por email                                         | Certificado anual de mantenimiento RITE (\>70 kW)                       |
| Dashboard de alertas, historial y auditoría                                           | Calendario visual, centro de notificaciones, analítica de rentabilidad  |
| —                                                                                     | IA, IoT/BACnet/Modbus, rutas optimizadas, marketplace e integraciones   |
| Alta interna de empresa (onboarding por Aeris) e importador CSV de clientes y equipos | Registro autoservicio y prueba gratuita                                 |
| Español e inglés: interfaz, plantillas, informe y emails                              | Otros idiomas                                                           |
| OT con varios equipos de una instalación; circuitos frigoríficos                      | OT con equipos de varias instalaciones                                  |

## 3. Roles, permisos y uso en móvil y web

Hay tres roles y un usuario puede acumular Gerente y Técnico. Los
permisos se comprueban siempre en el backend; el frontend solo oculta lo
que no se puede usar.

| Acción                                                              | Admin                       | Gerente                                        | Técnico                            |
|---------------------------------------------------------------------|-----------------------------|------------------------------------------------|------------------------------------|
| Gestionar empresa, usuarios y ajustes (incl. aprobación automática) | Sí                          | No                                             | No                                 |
| Corregir el certificado de un usuario (auditado)                    | Sí                          | No                                             | No                                 |
| Crear, editar clientes, instalaciones y equipos                     | Sí                          | Sí                                             | No (solo consulta de lo necesario) |
| Crear OT, asignar, reasignar (antes de En ejecución), reprogramar   | Sí                          | Sí                                             | No                                 |
| Aprobar, rechazar (subsanación)                                     | Sí                          | Sí, salvo OT propias sin aprobación automática | No                                 |
| Cancelar OT                                                         | Según tabla 6.3 del Maestro | Según tabla 6.3                                | Solo correctivas creadas por él    |
| Ver OT asignadas y ejecutarlas en móvil (offline)                   | Si también es técnico       | Si también es técnico                          | Sí                                 |
| Crear correctiva en sitio                                           | Si también es técnico       | Si también es técnico                          | Sí                                 |
| Marcar «No realizada»                                               | —                           | —                                              | Sí, en Asignada o En ejecución     |
| Ver partes anteriores de un equipo                                  | Todos                       | Todos                                          | Solo los suyos                     |
| Compartir el PDF del informe                                        | Sí                          | Sí                                             | Solo de OT Finalizadas             |
| Notas post-cierre y warnings de criticidad                          | Sí                          | Sí                                             | No                                 |

El ayudante no tiene credenciales. El cliente final no accede a la app
en el MVP.

El menú de gestión de personas se llama «Personas» / «People» (D37), con
el botón «Invitar a una persona» / «Invite someone».

**Móvil y web (D20)**

- **Técnico:** el móvil es su herramienta principal. Navegación inferior
  con «Mis OT de hoy», escáner QR y ficha de equipo. Todo el flujo de
  campo se diseña primero para móvil: botones de 44 px, una columna,
  legible a pleno sol.

- **Gerente:** en el móvil consulta todo y decide (aprobar, subsanar,
  reprogramar, asignar y cancelar OT) y da de alta clientes. Las demás
  altas y los ajustes se hacen en la web; sus pantallas son responsive,
  pero no se optimizan como flujo móvil. Reglas responsive obligatorias:

  1.  Las tablas pasan a tarjetas apiladas con 3–4 datos clave y el
      estado visible; el detalle se abre al tocar.

  2.  Los formularios largos pasan a una columna, divididos en secciones
      plegables y con el botón de guardar fijo abajo.

  3.  Las acciones principales de cada pantalla (aprobar, asignar,
      reprogramar) van en una barra inferior fija o en un botón
      flotante; las secundarias, en un menú «Más».

  4.  Los filtros se abren en una hoja inferior, no en una barra
      lateral.

  5.  En el dashboard, primero las alertas y las OT pendientes de
      aprobación; después los indicadores.

- Puntos de corte: 360 px (móvil), 768 px (tableta) y 1024 px
  (escritorio).

## 4. Máquina de estados de la OT

La OT tiene 6 estados y 12 transiciones. Solo el módulo work_orders del
backend puede cambiar el estado, y cada cambio queda en auditoría. No
existen los estados «En camino» ni «Pausada».

*[Diagrama de la máquina de estados disponible en el .docx original; las transiciones se detallan en la tabla siguiente.]*

Máquina de estados de la OT · 6 estados, transiciones T1–T12

| \#  | Origen → destino                           | Quién                         | Validaciones principales                                                                                              |
|-----|--------------------------------------------|-------------------------------|-----------------------------------------------------------------------------------------------------------------------|
| T1  | — → Pendiente                              | Gerente / sistema / técnico   | Creación manual, OT de continuación, próxima revisión o «Crear OT correctiva»                                         |
| T2  | — → Asignada                               | Técnico                       | Correctiva en sitio sobre un equipo del inventario, autoasignada; UUID del dispositivo; offline                       |
| T3  | Pendiente → Asignada                       | Gerente                       | Técnico y fecha; bloqueo sin certificado si hay refrigerante                                                          |
| T4  | Asignada → Asignada                        | Gerente                       | Reasignar o cambiar fecha, con la misma validación                                                                    |
| T5  | Asignada → En ejecución                    | Técnico asignado              | Sigue asignada a él; equipo verificado; llegada registrada; hora de inicio                                            |
| T6  | En ejecución → Pdte. aprobación            | Técnico asignado              | Checklist, mediciones, fotos, observaciones, incidencias altas resueltas, firma y próxima acción; informe provisional |
| T7  | Asignada / En ejecución → Pdte. aprobación | Técnico asignado              | «No realizada» con motivo; sin checklist ni firma                                                                     |
| T8  | En ejecución → Finalizada                  | Gerente + Técnico             | Aprobación automática activa; validaciones de T6                                                                      |
| T9  | Pdte. aprobación → Finalizada              | Gerente distinto del ejecutor | Confirma la próxima revisión; informe definitivo y email                                                              |
| T10 | Pdte. aprobación → En ejecución            | Gerente                       | Subsanación con motivo y bloques desbloqueados                                                                        |
| T11 | Pdte. aprobación → Asignada                | Gerente                       | Reprogramar una «No realizada»                                                                                        |
| T12 | → Cancelada                                | Según tabla 6.3               | Motivo obligatorio; no se reabre                                                                                      |

Una OT puede incluir varios equipos de la misma instalación (D41). Las
transiciones son siempre de la OT completa: no hay estados por equipo.

## 5. Reglas funcionales clave

Estas son las reglas que más cuesta cambiar después. El detalle completo
está en las secciones 7 y 12 del Maestro; aquí se indica dónde vive cada
una en el sistema.

| Módulo                | Regla                                                                                                                                                                                                                                                                                                                                                              | Dónde se aplica                  |
|-----------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------|
| Equipos               | Por circuito frigorífico (D40): carga total = carga de placa + carga adicional (con motivo). tCO₂eq = carga total (kg) × PCA / 1000.                                                                                                                                                                                                                               | Backend (cálculo y validación)   |
| Equipos               | Frecuencia de control de fugas por circuito según tCO₂eq (anexo I) o kg (anexo II) y sistema de detección. Exenciones del art. 5 (herméticos \< 10 tCO₂eq, \< 2 kg anexo II, \< 3 kg residencial). Se muestra como orientativo.                                                                                                                                    | Backend, módulo compliance       |
| Equipos               | Periodicidad = plan de la empresa por equipo (6 meses por defecto). Nunca se presenta como plazo legal RITE.                                                                                                                                                                                                                                                       | Backend + textos                 |
| Certificado           | Bloqueo de asignación si la OT es «con manipulación de refrigerante» y el técnico no tiene certificado de gases vigente, o si solo tiene el de carga inferior a 3 kg y el circuito tiene 3 kg o más. Aviso a 30 días de caducidad. Nº de certificado no editable en la OT.                                                                                         | Backend (T3, T4, T5)             |
| OT                    | Identificación del equipo por QR o selección manual + nº de serie antes de «Iniciar intervención».                                                                                                                                                                                                                                                                 | Front + backend (T5)             |
| OT                    | Llegada: multiselección; «Normal» excluye el resto; «Otro» exige texto.                                                                                                                                                                                                                                                                                            | Front + Zod/Pydantic             |
| Checklist             | Plantilla según tipología del equipo; arranque de 5 puntos obligatorio antes de mediciones.                                                                                                                                                                                                                                                                        | Datos (plantillas) + front       |
| Mediciones            | Obligatoriedad por plantilla; toda obligatoria admite «No medido» + motivo; «⚠ Anómala» obliga a observaciones. Presión del split: opcional en preventivo, obligatoria si hay incidencia en el arranque y siempre en correctiva.                                                                                                                                   | Backend (T6) + front             |
| Evidencias            | Mínimo 3 fotos por OT o excepción «No se permite fotografiar» con motivo (auditada). La OT no pasa a Finalizada con fotos sin subir, salvo «Fotos no disponibles» con motivo, marcado por el gerente (D43). Materiales: descripción, cantidad y unidad, sin stock.                                                                                                 | Backend (T6)                     |
| Tiempo                | Se calcula desde «Iniciar intervención» descontando pausas. No editable. Se guarda en minutos y se muestra en horas decimales. No existe estado Pausada.                                                                                                                                                                                                           | Backend                          |
| Observaciones         | Opcionales salvo incidencia, medición anómala, «No medido» u OT sin checklist.                                                                                                                                                                                                                                                                                     | Backend (T6)                     |
| Firma                 | Nombre y cargo del firmante + trazo + hora. Instantánea del parte, con el SHA-256 de cada foto, sellada con SHA-256 (D27). Texto: «conformidad con la intervención», nunca «firma digital».                                                                                                                                                                        | Backend + front                  |
| Aprobación            | La aprueba un Gerente distinto del ejecutor, salvo aprobación automática (ajuste de empresa + usuario Gerente + Técnico).                                                                                                                                                                                                                                          | Backend (T8, T9)                 |
| Subsanación           | Motivo obligatorio; el Gerente elige los bloques que se desbloquean (Fotos, Mediciones, Observaciones, Materiales). Se conservan datos y firma. Los cambios en datos firmados generan «Modificaciones posteriores a la firma».                                                                                                                                     | Backend (T10)                    |
| Próxima acción        | Programar próxima revisión · Crear OT correctiva (se crea al momento en Pendiente) · Cerrar sin acción (solo sin incidencias abiertas). La revisión se crea al pasar a Finalizada.                                                                                                                                                                                 | Backend                          |
| Partes                | El técnico solo ve sus propios partes anteriores; los avisos del equipo (riesgo comunicado, notas de acceso, última incidencia) los ve cualquier técnico; de la última incidencia, solo fecha, severidad, descripción breve y si sigue abierta (D39).                                                                                                              | Backend (filtros de consulta)    |
| Auditoría             | Toda modificación de una OT queda registrada: tenant_id, user_id, timestamp_utc, entity_id, action_type, delta_payload.                                                                                                                                                                                                                                            | Backend, tabla de solo inserción |
| Incidencias           | Una incidencia Alta se cierra con una decisión: resuelta en la visita, correctiva creada (con su OT) o justificada con «riesgo comunicado al titular». Las tres cuentan como resueltas para T6; sin decisión no se envía el parte, y «riesgo comunicado» exige motivo (D28). Al aprobar, la app pregunta al gerente si activa el aviso de riesgo del equipo (D42). | Backend (T6) + front             |
| QR                    | Un QR que no está en las OT del técnico abre la ficha del equipo y ofrece crear una correctiva, también sin cobertura, gracias al índice local del inventario (D26).                                                                                                                                                                                               | Front (Dexie) + sync/pull        |
| OT con varios equipos | Todos los equipos de una OT son de la misma instalación. Cada equipo tiene su llegada, checklist, arranque, mediciones e incidencias; la OT tiene un tiempo, materiales, observaciones generales, una firma y un informe. T6 exige las validaciones de cada equipo (D41).                                                                                          | Backend (work_orders) + front    |
| Idiomas               | La interfaz usa el idioma del usuario; el informe y su email, el del cliente. En inglés, formato británico. Lo que escriben el técnico y el cliente no se traduce (D32–D36).                                                                                                                                                                                       | Front + backend (reports, email) |

## 6. Arquitectura y stack

Un monolito modular: un frontend Next.js (PWA + panel), una API FastAPI
y una base PostgreSQL, sin microservicios ni Kubernetes. Todos los
servicios se alojan en región UE.

| Capa                      | Tecnología                                                                                                   | Notas                                                           |
|---------------------------|--------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------|
| Frontend                  | Next.js (App Router) + React + TypeScript + Tailwind                                                         | Una sola app para técnico y gerente; rutas por rol              |
| Formularios               | React Hook Form + Zod                                                                                        | Esquemas Zod generados desde el OpenAPI                         |
| Datos en cliente          | TanStack Query                                                                                               | Caché y reintentos; la cola offline va aparte                   |
| Offline                   | Service Worker (Workbox o Serwist) + IndexedDB con Dexie                                                     | Cola de operaciones propia; Safari/iOS no tiene Background Sync |
| Backend                   | Python + FastAPI + Pydantic v2                                                                               | SQLAlchemy 2 + Alembic para migraciones                         |
| Base de datos             | PostgreSQL gestionado (región UE)                                                                            | tenant_id en tablas de negocio + Row-Level Security             |
| Archivos                  | Almacenamiento de objetos compatible S3 (p. ej. Cloudflare R2 o S3 en UE)                                    | URLs firmadas de subida y descarga                              |
| PDF                       | WeasyPrint + plantillas Jinja2                                                                               | Generación en segundo plano                                     |
| Trabajos en segundo plano | Tabla de trabajos en PostgreSQL o BackgroundTasks de FastAPI                                                 | Redis solo cuando el volumen lo justifique                      |
| Email                     | Proveedor transaccional con servidores en la UE                                                              | Invitaciones, recuperación de contraseña, envío del informe     |
| CI/CD                     | GitHub Actions                                                                                               | Lint, tipos, tests y despliegue a staging en cada merge         |
| Idiomas                   | next-intl (catálogos es / en) en el frontend; plantillas Jinja2 y emails con textos por idioma en el backend | Ningún texto fijo fuera de los catálogos (D32)                  |

**Contrato de tipos.** Los modelos Pydantic son la fuente de verdad.
FastAPI publica el OpenAPI y de él se generan los tipos TypeScript, los
esquemas Zod y los hooks de TanStack Query (p. ej. con orval). Ningún
tipo de la API se escribe a mano en el frontend.

**Estructura del repositorio (monorepo)**

aeris/  
apps/  
web/ \# Next.js: PWA del técnico + panel del gerente  
api/ \# FastAPI: dominio, API, PDF, trabajos  
site/ \# Web comercial (proyecto aparte)  
packages/  
tokens/ \# Colores y tipografías del manual de marca  
api-client/ \# Código generado desde el OpenAPI  
infra/ \# Docker Compose local, scripts de despliegue  
docs/adr/ \# Decisiones de arquitectura (una página cada una)

**Organización del backend por módulos de dominio:** tenants, users,
customers, equipment, compliance, work_orders (máquina de estados),
checklists, evidence, signatures, reports, sync, audit. La lógica de
transiciones vive solo en work_orders, nunca repartida por los
endpoints.

**Entornos:** local (Docker Compose con PostgreSQL y MinIO), staging y
producción.

## 7. Modelo de datos

Este es el modelo lógico de partida; el equipo lo cierra en la etapa 0
como diagrama entidad-relación y migración inicial. Todas las tablas de
negocio llevan id (UUID), tenant_id, created_at y updated_at. Los
registros que pueden nacer offline usan UUID generados en el
dispositivo.

| Entidad                            | Campos clave                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Notas                                                                                                                                             |
|------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------|
| tenant (empresa)                   | nombre, CIF, logo, ajustes (aprobación automática)                                                                                                                                                                                                                                                                                                                                                                                                                | Raíz del aislamiento                                                                                                                              |
| user                               | nombre, email, hash de contraseña, activo, roles\[\], idioma (es / en), unidad de presión (bar / PSI)                                                                                                                                                                                                                                                                                                                                                             | Roles: admin, gerente, tecnico (acumulables)                                                                                                      |
| credential                         | user_id, tipo (gases / RITE), número, categoría (gases: cualquier carga / carga inferior a 3 kg), caducidad                                                                                                                                                                                                                                                                                                                                                       | Solo el admin corrige; auditado                                                                                                                   |
| customer                           | tipo (empresa / particular), razón social o nombre, CIF/NIF (opcional en particulares), contacto, idioma del informe (es / en)                                                                                                                                                                                                                                                                                                                                    | D22                                                                                                                                               |
| installation                       | customer_id, dirección, uso del edificio, contacto, notas de acceso, contrato (texto opcional)                                                                                                                                                                                                                                                                                                                                                                    | El uso del edificio activa la exención de \< 3 kg residencial                                                                                     |
| report_recipient                   | customer_id, nombre, email                                                                                                                                                                                                                                                                                                                                                                                                                                        | Destinatarios automáticos del informe                                                                                                             |
| equipment                          | installation_id, circuit_id (opcional: un fancoil no tiene), tipología, marca, modelo, nº de serie, ubicación, garantía, periodicidad (meses), qr_token (si lleva etiqueta propia), etiqueta QR en (exterior / interior / otro)                                                                                                                                                                                                                                   | Se revisa y se cobra por equipo (cada unidad interior es un equipo)                                                                               |
| refrigerant_circuit                | installation_id, unidad exterior (marca, modelo, nº de serie, ubicación), refrigerante, PCA, carga de placa, carga adicional + motivo, carga total, hermético, detección de fugas, anexo (I / II), qr_token                                                                                                                                                                                                                                                       | D40. tCO₂eq y frecuencia de control de fugas calculadas por circuito. Un split 1×1 es un circuito con un equipo; un chiller es su propio circuito |
| equipment_warning                  | equipment_id, activo, texto, activado_por, activado_en, desactivado_por, desactivado_en                                                                                                                                                                                                                                                                                                                                                                           | Historial del warning de criticidad; el informe muestra «riesgo comunicado al titular» con fecha                                                  |
| gas_log_entry                      | circuit_id, work_order_id, fecha, operación, kg añadidos, kg recuperados, resultado, técnico, nº de certificado                                                                                                                                                                                                                                                                                                                                                   | Libro de gas por circuito                                                                                                                         |
| checklist_template / template_item | código, tipología, versión, activa / texto y ayuda en es y en, tipo de respuesta, obligatorio, orden                                                                                                                                                                                                                                                                                                                                                              | Versionadas (D21); la OT guarda la versión usada                                                                                                  |
| work_order                         | installation_id, tipo, estado, técnico asignado, fecha prevista, con manipulación de refrigerante, con o sin checklist, criticidad, motivo, ot_origen_id, creada por, marcas de tiempo (creación, asignación, inicio, envío, cierre), resultado, observaciones técnicas, próxima acción propuesta (tipo y fecha), excepción de fotos + motivo, fotos no disponibles + motivo, no_realizada_motivo, motivo de cancelación + estado anterior, bloques desbloqueados | Estado gobernado solo por la máquina de estados                                                                                                   |
| wo_equipment                       | work_order_id, equipment_id, orden, plantilla (código + versión), resultado, próxima revisión                                                                                                                                                                                                                                                                                                                                                                     | Equipos incluidos en la OT (D41). Llegada, checklist, arranque, mediciones e incidencias cuelgan de esta fila                                     |
| wo_arrival                         | wo_equipment_id, opciones\[\], texto «otro», equipo verificado (qr / manual)                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                                   |
| wo_checklist_answer                | wo_equipment_id, template_item_id, respuesta, comentario                                                                                                                                                                                                                                                                                                                                                                                                          |                                                                                                                                                   |
| wo_startup_check                   | wo_equipment_id, 5 puntos con OK / incidencia                                                                                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                   |
| wo_measurement                     | wo_equipment_id, tipo, valor, unidad, punto de medida, no medido + motivo, anómala                                                                                                                                                                                                                                                                                                                                                                                |                                                                                                                                                   |
| wo_refrigerant                     | work_order_id, circuit_id, kg añadidos, kg recuperados, ubicación de la fuga, estanqueidad superada                                                                                                                                                                                                                                                                                                                                                               | Genera entradas del libro de gas                                                                                                                  |
| wo_incident                        | wo_equipment_id, descripción, severidad (alta / media / leve), decisión (resuelta en la visita / correctiva creada / riesgo comunicado al titular), OT correctiva vinculada, decidida por y cuándo (D28)                                                                                                                                                                                                                                                          |                                                                                                                                                   |
| wo_photo                           | work_order_id, wo_equipment_id (opcional), clave del objeto, SHA-256 del archivo (calculado en el móvil), tamaño, hora de captura, subida (sí/no)                                                                                                                                                                                                                                                                                                                 |                                                                                                                                                   |
| wo_material                        | work_order_id, descripción, cantidad, unidad                                                                                                                                                                                                                                                                                                                                                                                                                      |                                                                                                                                                   |
| wo_pause                           | work_order_id, inicio, fin                                                                                                                                                                                                                                                                                                                                                                                                                                        | Para calcular el tiempo                                                                                                                           |
| wo_signature                       | work_order_id, firmante, cargo, imagen, firmado_en, snapshot (JSON), hash SHA-256                                                                                                                                                                                                                                                                                                                                                                                 | Solo inserción                                                                                                                                    |
| wo_post_sign_change                | work_order_id, campo, valor anterior, valor nuevo, autor, fecha, motivo                                                                                                                                                                                                                                                                                                                                                                                           |                                                                                                                                                   |
| wo_note                            | work_order_id, autor, texto, fecha                                                                                                                                                                                                                                                                                                                                                                                                                                | Notas post-cierre                                                                                                                                 |
| wo_review                          | work_order_id, tipo (aprobación / subsanación), autor, motivo, bloques desbloqueados, fecha                                                                                                                                                                                                                                                                                                                                                                       | Decisiones del Gerente sobre el parte                                                                                                             |
| report                             | work_order_id, tipo (provisional / definitivo), clave del PDF, generado_en, enviado_a                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                                   |
| audit_log                          | tenant_id, user_id, timestamp_utc, entity, entity_id, action_type, delta_payload (JSON)                                                                                                                                                                                                                                                                                                                                                                           | Solo inserción, sin UPDATE ni DELETE                                                                                                              |
| sync_operation                     | op_id (UUID), user_id, dispositivo, recibida_en, resultado                                                                                                                                                                                                                                                                                                                                                                                                        | Idempotencia de la sincronización                                                                                                                 |

## 8. API y sincronización offline

La API es REST bajo /api/v1. El panel del gerente trabaja online contra
ella. La PWA del técnico trabaja contra su copia local en IndexedDB y
sincroniza mediante dos endpoints idempotentes.

**Grupos de endpoints**

| Grupo                 | Ejemplos                                                                                                            |
|-----------------------|---------------------------------------------------------------------------------------------------------------------|
| Auth                  | POST /auth/login, /auth/refresh, /auth/logout, /auth/invite/accept, /auth/password/forgot, /auth/password/reset     |
| Empresa y usuarios    | GET/PATCH /tenant, GET/POST /users, PATCH /users/{id}, POST /users/{id}/credentials                                 |
| Clientes              | GET/POST /customers, /customers/{id}/installations, /customers/{id}/recipients                                      |
| Equipos               | GET/POST /equipment, GET /equipment/{id}, /equipment/{id}/gas-log, /equipment/{id}/qr, GET /equipment/by-qr/{token} |
| OT                    | GET/POST /work-orders, GET /work-orders/{id}, POST /work-orders/{id}/transitions/{accion}                           |
| Evidencias            | POST /uploads/sign (URL firmada), POST /work-orders/{id}/photos (registro tras subir)                               |
| Informes              | GET /work-orders/{id}/report (URL firmada del PDF)                                                                  |
| Dashboard e historial | GET /dashboard/alerts, GET /history                                                                                 |
| Sincronización        | GET /sync/pull, POST /sync/push                                                                                     |

Las transiciones se piden por acción (assign, start, submit, not-done,
approve, request-fix, reschedule, cancel) y el backend decide si son
válidas. Nunca se hace PATCH estado.

**Diseño de la sincronización**

1.  **Bajada (pull):** el dispositivo envía un cursor y recibe sus OT
    asignadas (Asignada y En ejecución), con sus equipos, circuitos,
    instalación, avisos, plantilla de checklist y sus propios partes
    anteriores. Además baja un índice ligero de todo el inventario de la
    empresa (id, qr_token, nº de serie, tipología, ubicación e
    instalación), para que un QR que no está en sus OT abra la ficha y
    permita crear una correctiva sin cobertura (D26). Si el QR es de un
    circuito con varias unidades, el técnico elige la unidad. Respuesta
    incremental desde el cursor.

2.  **Subida (push):** el dispositivo envía una cola ordenada de
    operaciones {op_id, entidad, acción, payload, device_ts}. El
    servidor las aplica en orden y responde el resultado de cada una. Un
    op_id repetido devuelve el mismo resultado sin aplicarlo de nuevo.

3.  **Fotos:** se comprimen en el dispositivo (lado largo ~1600 px,
    JPEG), se calcula su SHA-256, se guardan como blob en IndexedDB y se
    suben aparte con URL firmada cuando hay red. La OT puede enviarse
    aunque haya fotos pendientes de subir, pero no pasa a Finalizada
    hasta que estén todas.

4.  **Conflictos:** solo el técnico asignado edita los datos de campo de
    una OT, así que no se fusionan cambios concurrentes. Si al
    sincronizar la OT ya no está asignada a ese técnico (cancelada o
    reasignada), el servidor rechaza la operación con un código claro y
    guarda los datos recibidos como histórico de la OT cancelada (D6).
    El dispositivo avisa al técnico.

5.  **Marcas de tiempo:** se guardan la hora del dispositivo (device_ts)
    y la hora de recepción en el servidor.

6.  **iOS:** al instalar la PWA se pide navigator.storage.persist(). La
    sincronización se lanza al abrir la app, al recuperar la conexión y
    con un botón «Sincronizar ahora». La interfaz muestra siempre el
    número de operaciones pendientes.

7.  **Mensajes al técnico:** según la identidad verbal, p. ej. «Sin
    conexión. Los datos se guardan en el móvil y se envían al recuperar
    la señal».

## 9. Autenticación y multiempresa

El login es correo + contraseña (D19): es lo más sencillo de construir y
de explicar, y funciona en móviles compartidos y sin cobertura una vez
iniciada la sesión. Se descartan para el MVP el enlace mágico (falla sin
cobertura y depende del correo en el móvil), el código de empresa y el
inicio con Google/Microsoft.

**Flujo de acceso**

1.  El alta de la empresa y su primer Administrador la hace Aeris
    (script o pantalla interna) durante el onboarding. No hay registro
    autoservicio.

2.  El Administrador invita a cada usuario con su email; el usuario
    recibe un enlace de un solo uso (caduca en 72 h) para fijar su
    contraseña.

3.  Recuperación de contraseña por email con enlace de un solo uso
    (caduca en 1 h).

4.  Un email pertenece a una sola empresa en el MVP.

**Implementación**

| Aspecto               | Requisito                                                                                                                                                                                                                |
|-----------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Contraseñas           | Hash Argon2id; mínimo 10 caracteres; bloqueo temporal tras 5 intentos fallidos                                                                                                                                           |
| Sesión                | Token de acceso corto (15 min) y token de refresco rotativo, ambos en cookies httpOnly, Secure, SameSite=Lax                                                                                                             |
| PWA                   | Refresco válido 30 días con uso: el técnico no tiene que volver a entrar cada día. Sin red, la app abre con los datos locales; al sincronizar, si la sesión ha caducado, pide la contraseña y conserva la cola pendiente |
| Cierre de sesión      | Revoca el refresco y borra los datos locales del dispositivo, avisando antes si hay operaciones sin sincronizar                                                                                                          |
| Desactivar un usuario | El Administrador lo desactiva y sus sesiones se revocan; no se borra para no romper la auditoría                                                                                                                         |
| CSRF                  | Token CSRF de doble envío en peticiones que modifican datos                                                                                                                                                              |

**Multiempresa**

- Todas las tablas de negocio llevan tenant_id y una política de
  Row-Level Security que filtra por current_setting('app.tenant_id').

- La API fija SET LOCAL app.tenant_id al inicio de cada transacción con
  el valor del token, nunca con un dato enviado por el cliente.

- La aplicación se conecta con un rol de base de datos sin privilegio
  para saltarse RLS; las migraciones usan otro rol.

- Las rutas de los archivos llevan el prefijo del tenant
  ({tenant_id}/...) y las URL firmadas caducan en minutos.

## 10. Firma, integridad e informe PDF

La firma es una firma electrónica simple: su valor como prueba depende
de poder demostrar que el parte no cambió después de firmarlo. Por eso
cada firma guarda una instantánea sellada del parte.

**Firma**

1.  El técnico revisa el resumen y el cliente firma en un lienzo a
    pantalla completa (trazo guardado como PNG), con nombre y cargo.

2.  El dispositivo construye la instantánea: JSON canónico (claves
    ordenadas, UTF-8) con todos los datos de campo, la clave y el
    SHA-256 de cada foto y la hora de firma (D27). Así, sustituir una
    foto después de firmar rompe la huella.

3.  Se calcula el SHA-256 de la instantánea. El servidor lo recalcula al
    recibirla y rechaza la firma si no coincide.

4.  wo_signature es de solo inserción. Tras una subsanación no se pide
    firma nueva; los cambios en datos firmados se registran en
    wo_post_sign_change.

**Informe de intervención (PDF)**

| Aspecto        | Requisito                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
|----------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Generación     | WeasyPrint con plantilla HTML Jinja2, en segundo plano                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Provisional    | Se genera al pasar a Pendiente de aprobación, con el estado en la cabecera («Provisional · pendiente de aprobación») y marca de agua. No se puede compartir                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Definitivo     | Se genera al pasar a Finalizada y se envía por email a los destinatarios del cliente (enlace firmado o adjunto)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Contenido      | Logo y datos de la empresa · estado del informe en la cabecera · cliente e instalación · equipos, con una sección por equipo (llegada, checklist, arranque, mediciones e incidencias) · técnico y nº de certificado · cuatro cifras de resumen (tiempo efectivo, puntos revisados, incidencias y mediciones) · resumen de incidencias · llegada · checklist · arranque · mediciones (anómalas destacadas, «No medido» con motivo) · refrigerante · incidencias Altas con su decisión (D28) · fotos con fecha y hora («Fotos no disponibles» con motivo, si aplica) · materiales · tiempo y pausas · observaciones · resultado · próxima acción · warning «riesgo comunicado al titular» con fecha, si aplica · bloque «Evidencias de firma» (firmante y cargo, hora, técnico, huella abreviada) · «Modificaciones posteriores a la firma», si las hay |
| Tono           | Formal y técnico. Prohibido afirmar cumplimiento legal o hablar de «firma digital»                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Marca          | Fondo blanco, Carbón para el texto y línea de cabecera en azul principal, según la «Plantilla del informe de intervención» del Manual de marca v1.3 y el componente InformeIntervencion del Kit de marca v1.3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Almacenamiento | PDF en el almacenamiento de objetos; descarga por URL firmada                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Rendimiento    | Un informe con 20 fotos se genera en menos de 30 s                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Idioma         | El del cliente, español o inglés (D34); en inglés, formato británico (D36). Lo que escriben el técnico y el cliente no se traduce                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

La plantilla del informe ya existe: Manual de marca v1.3 (sección
«Plantilla del informe de intervención», ejemplo de 3 páginas A4) y Kit
de marca v1.3 (componente InformeIntervencion). El equipo la implementa
en WeasyPrint en la etapa 6 y la fundadora valida el resultado.

## 11. Plantillas de checklist

Las plantillas son datos, no código (D21). El desarrollo empieza ya con
el Anexo C del Maestro como versión 0, y la revisión del técnico experto
entra como versión 1 cargando un archivo, sin tocar la aplicación. Así
la revisión deja de bloquear el desarrollo.

**Formato de cada ítem** (archivo de semilla versionado en el
repositorio, apps/api/seeds/checklists/\<plantilla\>.v\<n\>.json)

| Campo                     | Valores                                                                    | Ejemplo                          |
|---------------------------|----------------------------------------------------------------------------|----------------------------------|
| code                      | identificador estable                                                      | dx_filtros                       |
| label                     | texto que ve el técnico, en español e inglés                               | Filtros de aire                  |
| help                      | ayuda breve (opcional), en español e inglés                                | Limpiar o sustituir según estado |
| response_type             | ok_incidencia_na · ok_incidencia · numero · texto                          | ok_incidencia_na                 |
| required                  | sí / no                                                                    | sí                               |
| applies_when              | condición opcional (p. ej. «tiene bomba de condensados», «según contrato») | bomba_condensados = true         |
| incident_severity_default | alta / media / leve                                                        | media                            |
| order                     | entero                                                                     | 10                               |

Plantillas v0: Expansión directa, Fancoil, Chiller y Genérica, más los
bloques comunes (llegada, arranque de 5 puntos y mediciones según
plantilla). Cada OT guarda el código y la versión de la plantilla con la
que se ejecutó, para que un cambio posterior no altere los partes ya
cerrados.

**Proceso de revisión con el experto de campo** (no bloquea las etapas
0–4; debe estar cerrado antes de la etapa 5)

1.  Se le entrega una hoja de revisión con una fila por ítem y las
    columnas: plantilla · ítem · mantener / cambiar / quitar · texto
    propuesto · obligatorio · tipo de respuesta · ¿qué falta? ·
    comentario.

2.  Se revisa en dos sesiones de 1 hora (expansión directa y fancoil;
    chiller y genérica), con el prototipo v10 abierto para ver cada ítem
    en contexto.

3.  Se revisan también los puntos de D9: presión opcional en preventivo
    de split, punto de medida de la intensidad y término «impulsión»
    frente a «inyección».

4.  La fundadora vuelca la hoja al formato JSON (o lo hace el equipo) y
    se publica la versión 1.

5.  Prueba: el técnico experto ejecuta en la app una OT de cada
    plantilla y confirma que el orden y los textos encajan con el
    trabajo real.

6.  Los textos en inglés los traduce el equipo, los revisa alguien con
    inglés técnico de HVAC y el técnico experto confirma que cada
    término corresponde al trabajo real.

## 12. Requisitos no funcionales

| Ámbito                   | Requisito                                                                                                                                                                                             |
|--------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Dispositivos del técnico | Android 10+ con Chrome e iPhone con iOS 16.4+ y Safari (PWA instalada). Probado en un Android de gama media real                                                                                      |
| Navegadores del panel    | Últimas 2 versiones de Chrome, Edge, Safari y Firefox                                                                                                                                                 |
| Rendimiento móvil        | Abrir «Mis OT de hoy» desde la PWA instalada en \< 2 s sin red; cada paso del checklist responde en \< 100 ms                                                                                         |
| Rendimiento API          | p95 \< 500 ms en lecturas habituales con 20 técnicos y 5.000 equipos por empresa                                                                                                                      |
| Fotos                    | Comprimidas en el dispositivo; objetivo ~300 KB por foto                                                                                                                                              |
| Offline                  | Cero pérdida de datos ante modo avión, cierre forzado de la app y reinicio del móvil                                                                                                                  |
| Accesibilidad            | WCAG 2.2 AA en el panel; objetivos táctiles de 44 px y foco visible de 2 px; legible a pleno sol (contraste alto)                                                                                     |
| Marca                    | Tokens del Manual de marca v1.3 (Kit de marca v1.3): Montserrat en títulos, Inter en texto; sin naranja en la app; tema claro y oscuro; colores de estado según el manual                             |
| Microcopy                | Español de España, tuteo, frases cortas, sin jerga informática (guía de identidad verbal)                                                                                                             |
| Seguridad                | HTTPS en todo; cabeceras de seguridad (CSP, HSTS); límites de peticiones en auth; dependencias auditadas en CI; secretos fuera del repositorio                                                        |
| Datos y RGPD             | Servidores en la UE; minimización (las fotos no deben mostrar personas); copia de seguridad diaria con retención de 30 días y restauración probada; exportación y borrado de los datos de una empresa |
| Auditoría                | Tabla de solo inserción; la app no tiene permisos de UPDATE ni DELETE sobre ella                                                                                                                      |
| Observabilidad           | Registro estructurado con request_id y tenant_id; captura de errores en front y back (p. ej. Sentry, región UE)                                                                                       |
| Fechas                   | Se guardan en UTC; se muestran en Europe/Madrid                                                                                                                                                       |
| Unidades                 | Presión en bar o PSI (ajuste de usuario), temperatura en °C, tensión en V, intensidad en A, refrigerante en kg                                                                                        |
| Idiomas                  | Español e inglés en interfaz, plantillas, informe y emails; idioma por usuario; ningún texto fijo fuera de los catálogos; inglés en formato británico y unidades métricas                             |

## 13. Plan por etapas

El MVP se construye en 9 etapas, unas 21 semanas de trabajo para una
persona a unas 25 h/semana, con la beta lista hacia mediados de abril de
2027 en el plan original. Con el inglés (D33) y las OT con varios
equipos (D41), el plan crece unas 2–3 semanas: beta hacia finales de
abril o principios de mayo de 2027 (sección 18). Con dos personas (una
de front y otra de back) varias etapas se solapan y el plazo se acorta.
Ninguna etapa se cierra si no se cumplen sus criterios.

| Etapa                                            | Semanas | Fechas orientativas            | Resultado                                                                   |
|--------------------------------------------------|---------|--------------------------------|-----------------------------------------------------------------------------|
| E0 · Fundaciones y prototipos de riesgo          | 2       | 19/10 – 30/10/2026             | Repositorio, CI, entornos y esqueleto desplegado; riesgos técnicos probados |
| E1 · Multiempresa, auth y usuarios               | 2       | 2/11 – 13/11                   | Login, roles, aislamiento entre empresas                                    |
| E2 · Clientes, instalaciones y equipos           | 2       | 16/11 – 27/11                  | Inventario con cálculos de gases y QR                                       |
| E3 · OT y máquina de estados (oficina)           | 2       | 30/11 – 11/12                  | Ciclo de la OT en el panel                                                  |
| Colchón y Navidad                                | ~3      | 14/12 – 8/1/2027               | Arreglos y margen                                                           |
| E4 · PWA del técnico y motor offline             | 3       | 11/1 – 29/1                    | Mis OT, QR, llegada e inicio sin cobertura                                  |
| E5 · Ejecución en campo                          | 3       | 1/2 – 19/2                     | Checklist, mediciones, refrigerante, fotos, tiempo                          |
| E6 · Firma, aprobación, informe y próxima acción | 3       | 22/2 – 12/3                    | Ciclo completo hasta el PDF y el email                                      |
| E7 · Dashboard, historial y endurecimiento       | 2       | 15/3 – 26/3                    | Alertas, consulta, copias y seguridad                                       |
| E8 · Beta de campo                               | 2       | 5/4 – 16/4 (tras Semana Santa) | Uso real por el técnico experto                                             |

### E0 · Fundaciones y prototipos de riesgo

- **Back:** diagrama entidad-relación a partir de la sección 7;
  migración inicial con Alembic; RLS; estructura por módulos; endpoint
  de salud; Docker Compose local.

- **Front:** proyecto Next.js con Tailwind y packages/tokens; layout
  base; generación del cliente desde el OpenAPI; next-intl con catálogos
  es / en desde el primer commit (D32).

- **Prototipos (desechables, 2–3 días):** (1) PWA instalada en iPhone y
  Android que guarda una OT y fotos en Dexie en modo avión y sincroniza
  al volver la red; (2) compresión y subida de fotos con URL
  firmada; (3) PDF con WeasyPrint.

- **Pruebas:** CI con lint, comprobación de tipos y tests en verde;
  esqueleto desplegado en staging (Next → API → PostgreSQL → archivos →
  PDF → email).

- **Cierre:** los tres prototipos funcionan en dispositivos reales; ADR
  escritos (RLS, sincronización, PDF, auth).

### E1 · Multiempresa, autenticación y usuarios

- **Back:** alta interna de empresa; login, refresco, invitación y
  recuperación (sección 9); roles acumulables; credenciales (certificado
  de gases y carné RITE); ajuste de aprobación automática; auditoría
  operativa.

- **Front:** login claro con logo A; pantallas Usuarios / Nuevo usuario;
  ajustes de empresa; guardas de ruta por rol; versión responsive del
  gerente.

- **Pruebas:** test de aislamiento (un usuario de la empresa A no ve
  nada de la B, por API ni por SQL con RLS); matriz de permisos por rol
  como test parametrizado; caducidad de enlaces de invitación y
  recuperación.

- **Cierre:** tests de aislamiento y permisos en verde; revisión de
  seguridad básica.

### E2 · Clientes, instalaciones y equipos

- **Back:** clientes (Empresa / Particular), instalaciones,
  destinatarios del informe, circuitos frigoríficos con cargas, equipos,
  tCO₂eq, frecuencias de control de fugas y exenciones, libro de gas,
  token y generación del QR.

- **Front:** listados (tarjetas en móvil), fichas, formularios con React
  Hook Form y Zod; impresión de etiquetas QR con el diseño propio de
  Aeris (pendiente, sección 15).

- **Pruebas:** tests unitarios del cálculo de tCO₂eq, frecuencias y
  exenciones con casos frontera (4,99 / 5 / 50 / 500 tCO₂eq; 1 y 10 kg
  anexo II; herméticos \< 10 tCO₂eq, \< 2 kg, \< 3 kg residencial).

- **Cierre:** el técnico experto revisa los cálculos con equipos reales;
  un QR impreso se escanea correctamente.

### E3 · OT y máquina de estados (oficina)

- **Back:** módulo work_orders con T1–T12; bloqueo por certificado;
  cancelación según la tabla 6.3; auditoría con delta_payload.

- **Front:** listado por estado, detalle, Nueva OT (Preventivo /
  Correctivo / Instalación) con uno o varios equipos de la instalación,
  asignar, reasignar, cancelar.

- **Pruebas:** tests guiados por tabla de todas las transiciones ×
  roles, incluidas las prohibidas; test de concurrencia (reasignar
  mientras el técnico inicia).

- **Cierre:** el 100 % de las transiciones cubierto por tests.

### E4 · PWA del técnico y motor offline

- **Back:** sync/pull y sync/push idempotentes; rechazo de operaciones
  sobre OT que ya no son del técnico; doble marca de tiempo.

- **Front:** Service Worker, Dexie y cola local; «Mis OT de hoy» con QR;
  «Antes de ir» con «Cómo llegar» y «Llamar»; identificación por QR o
  manual + nº de serie; inspección de llegada; «Iniciar intervención»
  (T5); correctiva en sitio (T2); indicador de pendientes.

- **Pruebas:** E2E con Playwright en modo offline; batería manual en un
  Android y un iPhone reales (modo avión, cierre forzado, cobertura
  intermitente, reinicio).

- **Cierre:** cero pérdida de datos en la batería, incluida una prueba
  en sótano o garaje con el técnico experto.

### E5 · Ejecución en campo

- **Back:** plantillas v1 cargadas; respuestas del checklist; arranque;
  mediciones con «No medido» y «Anómala»; refrigerante y control de
  fugas que escriben en el libro de gas; fotos; materiales; pausas y
  cálculo del tiempo; incidencias.

- **Front:** todos los pasos del flujo móvil según el prototipo v10;
  validaciones de T6 en el cliente.

- **Pruebas:** tests de obligatoriedad (observaciones, presión del
  split, 3 fotos o excepción); subida de fotos con red lenta; «prueba de
  furgoneta»: el técnico experto ejecuta 3 OT (split, fancoil y una
  correctiva con refrigerante) y se cronometran.

- **Cierre:** las 3 OT se completan sin ayuda; el feedback se separa en
  bloqueante (se arregla ya) y backlog.

### E6 · Firma, aprobación, informe y próxima acción

- **Back:** firma con instantánea y hash; T6–T11; subsanación por
  bloques; modificaciones posteriores a la firma; PDF provisional y
  definitivo; envío por email; próxima acción y OT derivadas.

- **Front:** firma a pantalla completa; aprobación y subsanación del
  gerente (web y móvil); vista previa del PDF; compartir solo con OT
  Finalizada.

- **Pruebas:** test de integridad (alterar el parte tras firmar invalida
  el hash); PDF con casos extremos (40 fotos, observaciones largas, OT
  sin checklist, «No realizada»); recepción del email en Gmail y
  Outlook.

- **Cierre:** ciclo completo creación → aprobación → PDF → email →
  próxima revisión, hecho online y offline.

### E7 · Dashboard, historial y endurecimiento

- **Back:** alertas (certificados a 30 días, controles de fugas,
  garantías); historial en solo lectura; partes propios del técnico;
  notas post-cierre; warnings de criticidad; copias de seguridad;
  exportación y borrado de una empresa; límites de peticiones.

- **Front:** dashboard (alertas primero en móvil), historial, revisión
  de accesibilidad.

- **Pruebas:** suite E2E de regresión completa; restauración de una
  copia en staging; auditoría de dependencias.

- **Cierre:** regresión en verde y restauración probada.

### E8 · Beta de campo

- Datos de demostración realistas; importador CSV de clientes y equipos;
  guía de inicio de una página.

- El técnico experto (y, si es posible, un segundo técnico) usa la app
  durante una semana en intervenciones reales o simuladas.

- **Cierre:** cero errores críticos abiertos; métricas instrumentadas
  (tiempo de cierre de OT, % de OT con checklist + fotos + firma);
  revisión RGPD hecha por un profesional antes de usar datos reales de
  terceros.

## 14. Estrategia de pruebas y definición de terminado

Las pruebas automáticas protegen las reglas de negocio y las pruebas en
dispositivo real protegen el uso en campo. Las dos son obligatorias.

| Nivel            | Herramientas                                                    | Qué cubre                                                                         |
|------------------|-----------------------------------------------------------------|-----------------------------------------------------------------------------------|
| Unitarias back   | pytest                                                          | Cálculos de gases, máquina de estados, reglas de obligatoriedad, hash de la firma |
| Integración back | pytest + httpx + PostgreSQL real (testcontainers) + factory_boy | Endpoints, permisos, RLS, sincronización idempotente                              |
| Unitarias front  | Vitest + Testing Library + MSW                                  | Componentes, formularios y validaciones Zod, cola offline                         |
| E2E              | Playwright (Chromium y WebKit), con modo offline                | Flujos completos de gerente y técnico                                             |
| Dispositivo real | Android de gama media + iPhone                                  | PWA instalada, cámara, QR, offline, firma, lectura a pleno sol                    |
| Campo            | Técnico experto                                                 | «Prueba de furgoneta» en E5, E6 y E8                                              |

**Mínimos de cobertura:** 100 % de las transiciones de la máquina de
estados y de los cálculos de gases; 80 % en los módulos de dominio del
backend.

**Una historia está terminada cuando:**

- [ ] Cumple sus criterios de aceptación y coincide con el prototipo v10
  (o la diferencia está aprobada).

- [ ] Tiene tests automáticos y el CI está en verde.

- [ ] Funciona en móvil (360 px) y en escritorio.

- [ ] Respeta permisos y aislamiento entre empresas (probado en
  backend).

- [ ] Registra en auditoría lo que modifique de una OT.

- [ ] Los textos siguen la identidad verbal y no prometen cumplimiento
  legal.

- [ ] Está desplegada en staging y revisada.

**Una etapa está cerrada cuando:** todas sus historias están terminadas,
sus criterios de cierre (sección 13) se cumplen, no quedan errores
bloqueantes, se ha hecho una demo de 20 minutos a la fundadora y al
técnico experto, y hay una versión etiquetada en git.

## 15. Pendientes y riesgos

Ningún pendiente bloquea el arranque de la etapa 0. Cada uno tiene la
etapa en la que debe estar cerrado.

| Pendiente                                                                                                                                      | Necesario antes de                                  | Responsable                 |
|------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------|-----------------------------|
| Revisión de plantillas v1 con el técnico experto (sección 11)                                                                                  | E5                                                  | Técnico experto + fundadora |
| Implementar la plantilla del Informe de intervención (ya diseñada en el Manual v1.3)                                                           | E6                                                  | Equipo + fundadora          |
| Proveedores concretos (hosting, base de datos, email, almacenamiento), todos en la UE                                                          | E0                                                  | Equipo                      |
| Revisión RGPD (fotos, firma, contactos del cliente final)                                                                                      | E8                                                  | Profesional externo         |
| Valor legal de la firma simple y de los warnings                                                                                               | Uso comercial                                       | Abogado                     |
| Verificaciones normativas (tabla IT 3.3 del RITE, clasificación de certificados de gases)                                                      | Uso comercial                                       | Fundadora                   |
| Diseño gráfico de la etiqueta QR (contenido y tamaños decididos en D38)                                                                        | E2                                                  | Fundadora                   |
| Contrato de encargo del tratamiento (art. 28 RGPD) y condiciones del servicio                                                                  | E8, antes de datos reales de terceros               | Fundadora + profesional     |
| Búsqueda de la marca «Aeris» en OEPM/EUIPO (clases 9 y 42)                                                                                     | Antes de comprar dominio o publicar más con el logo | Fundadora                   |
| Matiz de los sistemas herméticos en el certificado de carga inferior a 3 kg (RD 115/2017); hasta confirmarlo, se aplica solo el límite de 3 kg | E1                                                  | Fundadora                   |
| Guía de tono y vocabulario en inglés, revisada por alguien con inglés técnico de HVAC                                                          | E5                                                  | Fundadora                   |
| Confirmar que el control de fugas se evalúa por circuito (autoridad autonómica o norma consolidada)                                            | Uso comercial                                       | Fundadora                   |
| Borradores del paquete legal (D45) a partir de los modelos de la AEPD                                                                          | E6–E7                                               | Claude + fundadora          |

**Riesgos**

| Riesgo                                                                                                | Impacto | Mitigación                                                                                                                                                             |
|-------------------------------------------------------------------------------------------------------|---------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| La validación funcional se basa en un solo técnico (D18): el flujo puede no encajar en otras empresas | Alto    | Plantillas como datos (cambiables sin código); ajustes de empresa donde haya dudas; contrastar con manuales de fabricante; enseñar la beta a empresas en cuanto exista |
| iOS borra datos de IndexedDB o limita la PWA                                                          | Alto    | Prototipo en E0; storage.persist(); sincronización frecuente; aviso de pendientes visible                                                                              |
| El offline alarga los plazos                                                                          | Medio   | Atacarlo pronto (E0 y E4); alcance offline limitado a las OT del técnico                                                                                               |
| Generación de PDF lenta con muchas fotos                                                              | Medio   | Prototipo en E0; miniaturas para el informe; generación en segundo plano                                                                                               |
| Ampliación de alcance                                                                                 | Medio   | Sección 2 como contrato; todo lo nuevo pasa por la fundadora                                                                                                           |
| El inglés y las OT con varios equipos alargan el plan                                                 | Medio   | Catálogos de idioma desde E0; traducción en paralelo a E5; OT multiequipo diseñada en E3 desde el principio; ninguna ampliación más antes de la beta                   |

## 16. Anexos a entregar

Con este documento y los anexos 1 a 6 el equipo puede arrancar la etapa
0. El anexo 7 se entrega antes de la etapa 5.

| \#  | Anexo                                          | Archivo en el proyecto                                                                                                                                   | Para qué                                                                                                           |
|-----|------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------|
| 1   | Documento Maestro v1.6                         | Documento_Maestro_Aeris_v1_6.md                                                                                                                          | Fuente funcional completa: estados T1–T12, tabla de cancelación, reglas de gases, mediciones, plantillas (Anexo C) |
| 2   | Prototipo v10                                  | Aeris_prototipo_pantallas_v10.html                                                                                                                       | Referencia de pantallas, flujo móvil y web del gerente                                                             |
| 3   | Resumen de la entrevista técnica               | Resumen y Puntos Claves de la Entrevista Técnica — Especificación Aeris.docx                                                                             | Contexto de campo; si contradice al Maestro, manda el Maestro                                                      |
| 4   | Manual de marca Aeris v1.3 y Kit de marca v1.3 | Manual_de_marca_Aeris_v1.3.md y artefacto «Kit de marca Aeris v1.3»                                                                                      | Tokens de color, tipografías, estados y plantilla del informe                                                      |
| 5   | Logos en SVG                                   | Aeris_logo_A_horizontal.svg, Aeris_logo_B_horizontal_oscuro.svg, Aeris_logo_negativo_transparente.svg, Aeris_icono_C_claro.svg, Aeris_icono_D_oscuro.svg | Login, cabecera, icono de la PWA, informe PDF                                                                      |
| 6   | Guía de identidad verbal                       | Aeris - Guía de Identidad Verbal.docx (o Resumen de Identidad Verbal.pdf)                                                                                | Microcopy de la PWA y tono del informe                                                                             |
| 7   | Plantillas de checklist v1                     | Hoja de revisión del técnico experto (sección 11)                                                                                                        | Semilla de plantillas para la etapa 5                                                                              |

**No entregar:** el Maestro v1.1, v1.2 y v1.3, el Manual de marca v1.2,
el prototipo v9, el Plan de negocio y demás documentos con el nombre
antiguo «Climatiza» (contienen cifras y supuestos superados), y la
carpeta «Fotos referencia» salvo como contexto interno: nunca se usan en
la app, en demos ni en comunicación.

## 17. Cambios en la v1.1 (14/10/2026)

Decisiones de la fundadora del 14/10/2026, tras revisar la v1.0 contra
el Documento Maestro y el Manual de marca v1.3.

- **D20 acotada:** en el móvil el gerente consulta todo y decide
  (aprobar, subsanar, reprogramar, asignar y cancelar OT) y da de alta
  clientes. Las demás altas y los ajustes, en la web.

- **D25 · Modelo de datos:** work_order gana observaciones técnicas,
  próxima acción, excepción de fotos y motivo de cancelación con estado
  anterior; wo_incident guarda la decisión de cada incidencia Alta;
  nuevas tablas equipment_warning y wo_review; user guarda la unidad de
  presión.

- **D26 · QR sin cobertura:** sync/pull baja un índice ligero del
  inventario de la empresa.

- **D27 · Integridad de las fotos:** SHA-256 de cada foto en la
  instantánea firmada.

- **D28 · Incidencias Altas:** la justificada con «riesgo comunicado al
  titular» cuenta como resuelta, con decisión registrada (a confirmar
  con el experto de campo).

- **Informe:** la plantilla ya existe en el Manual v1.3; se amplía la
  lista de contenido y el estado va en la cabecera.

- **Alcance:** el alta interna de empresa y el importador CSV entran
  explícitamente en el MVP.

- **Pendientes nuevos:** etiqueta QR (E2), confirmación de D28 (E5),
  contrato de encargo del tratamiento y condiciones del servicio (E8) y
  búsqueda de marca.

- **Referencias:** Documento Maestro v1.4, Manual de marca v1.3 y Kit de
  marca v1.3.

## 18. Cambios en la v1.2 (14/10/2026)

Decisiones de la fundadora del 14/10/2026 en la ronda de pendientes, con
respuestas de campo del técnico experto.

- **Confirmadas:** D19 (correo y contraseña), D21 (plantillas como
  datos, con textos en español e inglés), D22 (Empresa / Particular con
  NIF opcional, idioma del informe y «Notas de acceso») y D28 (motivo
  obligatorio en «riesgo comunicado»).

- **D32–D36 · Idiomas:** app preparada para varios idiomas desde E0;
  inglés completo en el MVP a petición de un cliente potencial; idioma
  del informe por cliente; en inglés, formato británico y unidades
  métricas. La web también sale en los dos idiomas (D35, en la
  Definición de la Web).

- **D37:** menú «Personas» / «People».

- **D38 · Etiqueta QR:** código opaco, código corto legible y marca de
  la mantenedora; 100 × 60 mm para la exterior y 50 × 30 mm para la
  interior; campo «Etiqueta QR en» en el equipo.

- **D39:** avisos del equipo visibles para todo técnico, con la última
  incidencia limitada.

- **D40 · Circuito frigorífico:** nueva tabla refrigerant_circuit con la
  carga, las tCO₂eq, el control de fugas, el libro de gas y el QR de la
  exterior; cada unidad interior es un equipo, porque así se revisa y se
  cobra.

- **D41 · OT con varios equipos:** nueva tabla wo_equipment; llegada,
  checklist, arranque, mediciones e incidencias pasan a colgar de cada
  equipo de la OT; una firma y un informe por OT.

- **D42:** al aprobar una incidencia Alta en «riesgo comunicado», la app
  pregunta si activar el aviso del equipo.

- **D43:** «Fotos no disponibles» con motivo para desbloquear la
  aprobación.

- **D45:** paquete legal único antes de E8.

- **Certificado de gases:** la credencial guarda la categoría (cualquier
  carga / carga inferior a 3 kg) y la asignación se bloquea si el
  circuito supera lo que permite.

- **Plan:** unas 2–3 semanas más; beta hacia finales de abril o
  principios de mayo de 2027.

- **Pendientes cerrados:** login, plantillas, tipo de cliente, nombre
  del menú, avisos visibles, fotos sin subir y confirmación de D28.

## 19. Cambios en la v1.3 (16/10/2026)

- **Fuente funcional:** la cita pasa del Documento Maestro v1.5 al v1.6
  (sección 1 y anexo 1). Solo cambia la referencia; el contenido técnico
  de este documento no se ha revisado contra las decisiones nuevas del
  Maestro v1.6 (D46–D52).

- **Buenas prácticas de código:** el *Manual de buenas prácticas,
  seguridad, desarrollo y optimización de código v1.0*
  (`claude/Aeris-Manual_buenas_practicas_codigo-v1.0.md`) sirve de guía
  general. Solo aplica a lo que Aeris tiene o hace; las partes que no
  correspondan al MVP (por ejemplo, pagos y checkout) no se toman como
  requisito.

## 20. Cambios en la v1.4 (16/10/2026)

- **Accesibilidad:** el panel del gerente pasa de WCAG 2.1 AA a **WCAG 2.2
  AA**, el mismo nivel que la web comercial (Definición de la Web v1.5) y
  que el Manual de buenas prácticas de código. Se mantienen los objetivos
  táctiles de 44 px, el foco visible de 2 px y el contraste alto para uso
  a pleno sol.
