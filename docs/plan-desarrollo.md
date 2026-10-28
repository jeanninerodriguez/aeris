# Aeris · Plan de desarrollo del MVP

Versión 1.3 · 27/10/2026 · Fuente: Definición del Aplicativo (MVP) v1.4, secciones 13–15, y
Documento Maestro v1.6. Si este plan contradice a esas fuentes, mandan ellas. Las versiones
anteriores se conservan como copia.

## 1. Supuestos

- **Inicio de E0: jueves 22/10/2026** [DECISIÓN 21/10/2026].
- **Capacidad:** la fundadora dedica 10–15 h/semana (se calcula con 12,5 h), de lunes a viernes,
  unas 2,5 h al día. Los subagentes escriben el código; ella dirige, revisa, decide, prueba en
  dispositivos y coordina las pruebas de campo con el técnico experto.
- **Plan de Claude: Pro.** El límite de uso se comparte entre el chat y Claude Code y se reinicia
  por sesiones; no hay una cifra fija de «créditos diarios» que se pueda convertir en horas. Por eso
  el calendario se calcula con las horas de la fundadora, y el plan es una restricción a medir en E0.
- **Esfuerzo de referencia:** el plan original (21 semanas a 25 h/semana, unas 525 h de una persona
  programando) más la ampliación del inglés y las OT multiequipo (unas 2,5 semanas) y la importación
  CSV (unos 4 días). Total, unas 600 h de trabajo de desarrollo tradicional.
- **Factor de los agentes** [HIPÓTESIS]: cuántas veces menos horas tuyas necesita una etapa al
  delegar el código. Más alto en etapas de código de negocio (E1–E3, ×2,3 en el escenario base) y
  más bajo donde manda la prueba en dispositivos reales o en campo (E0 y E4, ×1,5). Se mide en E0.
- Festivos nacionales: 8/12, 25/12, 1/1, 6/1, Jueves y Viernes Santo (25–26/3/2027) y 1/5. Sin
  pausa de Navidad [DECISIÓN 21/10/2026].
- Colchón del 15 % antes de la semana de campo.
- Ninguna etapa se cierra si no se cumplen sus criterios de cierre.

## 2. Calendario

### 2.1 Escenario base (el que se sigue)

| Etapa | Horas tuyas | Fechas | Resultado | Agentes principales |
|---|---|---|---|---|
| E0 · Fundaciones y prototipos de riesgo | ~33 h | 22/10 – 9/11/2026 | Repositorio, CI, entornos, esqueleto desplegado; riesgos técnicos probados | db-security, backend-dev, frontend-dev |
| E1 · Multiempresa, auth y usuarios | ~27 h | 10/11 – 24/11 | Login, roles, aislamiento entre empresas | db-security, backend-dev |
| E2 · Clientes, instalaciones y equipos | ~22 h | 25/11 – 7/12 | Inventario con cálculos de gases y QR | backend-dev, frontend-dev |
| E3 · OT y máquina de estados (oficina) | ~27 h | 9/12 – 23/12 | Ciclo de la OT en el panel | backend-dev, frontend-dev |
| E4 · PWA del técnico y motor offline | ~50 h | 24/12/2026 – 25/1/2027 | Mis OT, QR, llegada e inicio sin cobertura | frontend-dev, backend-dev |
| E5 · Ejecución en campo | ~50 h | 26/1 – 22/2/2027 | Checklist, mediciones, refrigerante, fotos, tiempo | frontend-dev, backend-dev |
| E6 · Firma, aprobación, informe y próxima acción | ~44 h | 23/2 – 18/3 | Ciclo completo hasta el PDF y el email | backend-dev, frontend-dev, db-security |
| E7 · Dashboard, historial y endurecimiento | ~25 h | 19/3 – 5/4 | Alertas, consulta, copias y seguridad | db-security, frontend-dev |
| E8 · Preparación de la beta (CSV, datos demo, guía) | ~12 h | 6/4 – 12/4 | Importador CSV y beta lista | backend-dev, frontend-dev |
| Colchón (15 %) | — | 13/4 – 6/5 | Se consume si alguna etapa se retrasa | — |
| E8 · Semana de campo | — | 7/5 – 13/5/2027 | Uso real por el técnico experto | todos |

Total: unas 290 h tuyas en 7 meses. **Beta de campo hacia el 7/5/2027**; si el colchón no se usa,
puede adelantarse a mediados de abril.

La columna «Agentes principales» es una recomendación de reparto, no una decisión.

### 2.2 Horquilla

| Escenario | Factor de los agentes | Horas tuyas | Semana de campo |
|---|---|---|---|
| Optimista | ×1,8 a ×2,8 | ~240 h | 1–7/4/2027 |
| Base | ×1,5 a ×2,3 | ~290 h | 7–13/5/2027 |
| Prudente | ×1,2 a ×1,8 | ~365 h | 23–29/6/2027 |

### 2.3 Cómo se ajusta

- **Al cerrar E0 (9/11):** se comparan las horas reales con las ~33 h previstas y se elige el
  escenario que se sigue. Se anota también cuántos días de la semana se alcanzó el límite del plan.
- **Plan Pro:** si el límite corta el trabajo más de 2 días por semana durante dos semanas seguidas,
  el plan, no tus horas, es el cuello de botella: valorar subir de plan o reducir el contexto de las
  tareas antes que alargar el calendario.
- **Tu disponibilidad:** si pasas de 12,5 h a 20 h/semana (por ejemplo, al terminar tu curso en
  noviembre), las etapas siguientes se acortan en proporción.
- Al cerrar cada etapa se recalculan las fechas de las siguientes.

## 3. Detalle por etapa

### E0 · Fundaciones y prototipos de riesgo

- **Back:** diagrama entidad-relación a partir de la sección 7 de la Definición; migración inicial
  con Alembic; RLS; estructura por módulos; endpoint de salud; Docker Compose local (PostgreSQL y
  Garage v2.5.0 como almacenamiento de objetos; ADR 0005, D71).
- **Front:** proyecto Next.js con Tailwind y `packages/tokens`; layout base; generación del cliente
  desde el OpenAPI; next-intl con catálogos es / en desde el primer commit (D32).
- **Prototipos desechables (2–3 días):**
  1. PWA instalada en iPhone y Android que guarda una OT y fotos en Dexie en modo avión y
     sincroniza al volver la red.
  2. Compresión y subida de fotos con URL firmada.
  3. PDF con WeasyPrint.
- **Decisiones de E0:** hosting, base de datos gestionada, almacenamiento y email transaccional,
  todos en la UE, con una prueba de envío del PDF por email.
- **Pruebas:** CI con lint, tipos y tests en verde; esqueleto desplegado en staging
  (Next → API → PostgreSQL → archivos → PDF → email).
- **Cierre:** los tres prototipos funcionan en dispositivos reales; ADR escritos (RLS,
  sincronización, PDF, auth); sección «Comandos» de `CLAUDE.md` completada.

### E1 · Multiempresa, autenticación y usuarios

- **Back:** alta interna de empresa; login, refresco, invitación (72 h) y recuperación (1 h); roles
  acumulables; credenciales (certificado de gases con categoría y carné RITE); ajuste de aprobación
  automática; auditoría operativa.
- **Front:** login claro con logo A; «Personas» / «People» con «Invitar a una persona»; ajustes de
  empresa; guardas de ruta por rol; versión responsive del gerente.
- **Pruebas:** aislamiento (un usuario de la empresa A no ve nada de la B, por API ni por SQL con
  RLS); matriz de permisos por rol como test parametrizado; caducidad de enlaces.
- **Cierre:** tests de aislamiento y permisos en verde; revisión de seguridad básica (db-security).
- **Requisito previo:** verificar el matiz de los sistemas herméticos en el certificado de menos de
  3 kg (RD 115/2017). Hasta entonces se aplica solo el límite de 3 kg.

### E2 · Clientes, instalaciones y equipos

- **Back:** clientes (Empresa / Particular), instalaciones (uso del edificio, notas de acceso),
  destinatarios del informe, circuitos frigoríficos con cargas, equipos, tCO₂eq, frecuencias de
  control de fugas y exenciones, libro de gas, token y generación del QR.
- **Front:** listados (tarjetas en móvil), fichas, formularios con React Hook Form y Zod; impresión
  de etiquetas QR (D38).
- **Pruebas:** cálculo de tCO₂eq, frecuencias y exenciones con casos frontera
  (4,99 / 5 / 50 / 500 tCO₂eq; 1 y 10 kg anexo II; herméticos < 10 tCO₂eq, < 2 kg,
  < 3 kg residencial).
- **Cierre:** el técnico experto revisa los cálculos con equipos reales; un QR impreso se escanea
  correctamente.
- **Requisito previo:** diseño gráfico de la etiqueta QR.

### E3 · OT y máquina de estados (oficina)

- **Back:** módulo `work_orders` con T1–T12; bloqueo por certificado; cancelación según la tabla
  6.3; auditoría con `delta_payload`; OT con varios equipos (`wo_equipment`) desde el principio.
- **Front:** listado por estado, detalle, Nueva OT (Preventivo / Correctivo / Instalación) con uno o
  varios equipos de la instalación, asignar, reasignar, cancelar.
- **Pruebas:** tests guiados por tabla de todas las transiciones × roles, incluidas las prohibidas;
  test de concurrencia (reasignar mientras el técnico inicia).
- **Cierre:** 100 % de las transiciones cubierto por tests.

### E4 · PWA del técnico y motor offline

- **Back:** `sync/pull` (con índice ligero del inventario, D26) y `sync/push` idempotentes; rechazo
  de operaciones sobre OT que ya no son del técnico; doble marca de tiempo.
- **Front:** Service Worker, Dexie y cola local; «Mis OT de hoy» con QR; «Antes de ir» con «Cómo
  llegar» y «Llamar»; identificación por QR o manual + nº de serie; inspección de llegada; «Iniciar
  intervención» (T5); correctiva en sitio (T2); indicador de operaciones pendientes;
  `navigator.storage.persist()` en iOS.
- **Pruebas:** E2E con Playwright en modo offline; batería manual en un Android y un iPhone reales
  (modo avión, cierre forzado, cobertura intermitente, reinicio).
- **Cierre:** cero pérdida de datos, incluida una prueba en sótano o garaje con el técnico experto.

### E5 · Ejecución en campo

- **Back:** plantillas v1 cargadas; respuestas del checklist; arranque; mediciones con «No medido» y
  «⚠ Anómala»; refrigerante y control de fugas que escriben en el libro de gas; fotos; materiales;
  pausas y cálculo del tiempo; incidencias con decisión (D28).
- **Front:** todos los pasos del flujo móvil según el prototipo v10; validaciones de T6 en cliente.
- **Pruebas:** obligatoriedad (observaciones, presión del split, 3 fotos o excepción); subida de
  fotos con red lenta; «prueba de furgoneta»: el técnico experto ejecuta 3 OT (split, fancoil y una
  correctiva con refrigerante) cronometradas.
- **Cierre:** las 3 OT se completan sin ayuda; el feedback se separa en bloqueante y backlog.
- **Requisitos previos:** plantillas v1 revisadas por el técnico experto; guía de tono y vocabulario
  en inglés.

### E6 · Firma, aprobación, informe y próxima acción

- **Back:** firma con instantánea y hash; T6–T11; subsanación por bloques; modificaciones posteriores
  a la firma; PDF provisional y definitivo; envío por email; próxima acción y OT derivadas;
  pregunta del aviso de riesgo al aprobar (D42); «Fotos no disponibles» (D43).
- **Front:** firma a pantalla completa; aprobación y subsanación del gerente (web y móvil); vista
  previa del PDF; compartir solo con OT Finalizada.
- **Pruebas:** integridad (alterar el parte tras firmar invalida el hash); PDF con casos extremos
  (40 fotos, observaciones largas, OT sin checklist, «No realizada»); recepción del email en Gmail y
  Outlook; informe de 20 fotos en menos de 30 s.
- **Cierre:** ciclo completo creación → aprobación → PDF → email → próxima revisión, online y
  offline. La fundadora valida el PDF frente a la plantilla del Manual de marca v1.3.

### E7 · Dashboard, historial y endurecimiento

- **Back:** alertas (certificados a 30 días, controles de fugas, garantías); historial en solo
  lectura; partes propios del técnico; notas post-cierre; warnings de criticidad; copias de
  seguridad; exportación y borrado de una empresa; límites de peticiones.
- **Front:** dashboard (alertas primero en móvil), historial, revisión de accesibilidad WCAG 2.2 AA.
- **Pruebas:** suite E2E de regresión completa; restauración de una copia en staging; auditoría de
  dependencias.
- **Cierre:** regresión en verde y restauración probada.

### E8 · Beta de campo

- Datos de demostración realistas; importador CSV de clientes, instalaciones y equipos (D48); guía
  de inicio de una página.
- El técnico experto (y, si es posible, un segundo técnico) usa la app durante una semana en
  intervenciones reales o simuladas.
- **Cierre:** cero errores críticos abiertos; métricas instrumentadas (tiempo de cierre de OT,
  % de OT con checklist + fotos + firma); revisión RGPD hecha por un profesional antes de usar datos
  reales de terceros.

## 4. Estrategia de pruebas

| Nivel | Herramientas | Qué cubre |
|---|---|---|
| Unitarias back | pytest | Cálculos de gases, máquina de estados, obligatoriedad, hash de la firma |
| Integración back | pytest + httpx + PostgreSQL real (testcontainers) + factory_boy | Endpoints, permisos, RLS, sincronización idempotente |
| Unitarias front | Vitest + Testing Library + MSW | Componentes, formularios y Zod, cola offline |
| E2E | Playwright (Chromium y WebKit) con modo offline | Flujos completos de gerente y técnico |
| Dispositivo real | Android de gama media + iPhone | PWA instalada, cámara, QR, offline, firma, lectura a pleno sol |
| Campo | Técnico experto | «Prueba de furgoneta» en E5, E6 y E8 |

Mínimos: 100 % de transiciones y cálculos de gases; 80 % en módulos de dominio del backend.

**Una etapa está cerrada cuando:** todas sus historias cumplen la definición de terminado de
`CLAUDE.md`, se cumplen sus criterios de cierre, no quedan errores bloqueantes, se ha hecho una demo
de 20 minutos a la fundadora y al técnico experto, y hay una versión etiquetada en git.

## 5. Pendientes con fecha límite

| Pendiente | Antes de | Responsable |
|---|---|---|
| Hosting, base de datos, almacenamiento y email transaccional (UE) | Cierre de E0 (9/11) | Fundadora + equipo |
| Matiz de herméticos en el certificado de menos de 3 kg (RD 115/2017) | E1 | Fundadora |
| Diseño gráfico de la etiqueta QR (contenido y tamaños decididos en D38) | E2 | Fundadora / Claude |
| Revisión de plantillas de checklist v1 con el técnico experto | E5 | Técnico experto + fundadora |
| Guía de tono y vocabulario en inglés | E5 | Fundadora |
| Implementar la plantilla del Informe de intervención (Manual v1.3) | E6 | Equipo + fundadora |
| Borradores del paquete legal (D45) con los modelos de la AEPD | E6–E7 | Claude + fundadora |
| Revisión RGPD (fotos, firma, contactos del cliente final) | E8 | Profesional externo |
| Contrato de encargo del tratamiento y condiciones del servicio | E8 | Fundadora + profesional |
| Búsqueda de la marca «Aeris» (TMview, clases 9, 37 y 42) | Comprar dominio o publicar con el logo | Fundadora |
| Valor legal de la firma simple y de los warnings | Uso comercial | Abogado |
| Tabla IT 3.3 del RITE y control de fugas por circuito | Uso comercial | Fundadora |

## 6. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Validación funcional con un solo técnico (D18) | Alto | Plantillas como datos; ajustes de empresa donde haya dudas; manuales de fabricante; enseñar la beta a empresas en cuanto exista |
| iOS borra IndexedDB o limita la PWA | Alto | Prototipo en E0; `storage.persist()`; sincronización frecuente; pendientes visibles |
| El offline alarga los plazos | Medio | Atacarlo en E0 y E4; offline limitado a las OT del técnico |
| PDF lento con muchas fotos | Medio | Prototipo en E0; miniaturas; generación en segundo plano |
| Ampliación de alcance | Medio | Sección 3 de `CLAUDE.md` como contrato; todo lo nuevo pasa por la fundadora |
| Inglés y OT multiequipo alargan el plan | Medio | Catálogos desde E0; traducción en paralelo a E5; multiequipo en E3; ninguna ampliación más antes de la beta |

## 7. Discrepancias y decisiones abiertas detectadas al preparar este plan

1. **Calendario:** resuelto en la v1.1 con la capacidad real de la fundadora (sección 2). La
   Definición v1.4 sigue con las fechas antiguas: corregir en su próxima versión.
2. **Estado de E0:** resuelto. Empieza el 22/10/2026.
3. **«Impulsión» frente a «inyección»:** la sección 11 de la Definición v1.4 aún pide revisarlo con
   el experto, pero D49 lo cerró: «Inyección» en todo. Corregir en la próxima versión.
4. **Idioma de los identificadores:** resuelto. Inglés en el código (`CLAUDE.md`, sección 11).
5. **Estilo en Python:** resuelto. PEP 8 (`CLAUDE.md`, sección 11).
