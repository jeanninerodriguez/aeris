# Manual de Buenas Prácticas, Seguridad, Desarrollo y Optimización de Código

**Versión:** 1.0  
**Fecha:** 14 de octubre de 2026  
**Alcance:** Aplicaciones web y plataformas de comercio electrónico  
**Base normativa y técnica:** OWASP Top 10:2021, WCAG 2.2, GDPR, EditorConfig, Clean Code y Core Web Vitals.

---

## 1. Principios de Simplicidad y Eficiencia de Código

El código debe resolver el problema requerido con la menor complejidad posible, sin comprometer seguridad, legibilidad, rendimiento o mantenibilidad. La simplicidad reduce defectos, facilita auditorías de seguridad y disminuye el costo de evolución del software.

### Principios obligatorios

| Principio | Regla práctica | Antipatrón prohibido |
|---|---|---|
| **KISS** | Preferir la solución más simple que cumpla el requisito y los controles de seguridad. | Abstracciones, capas o patrones sin necesidad real. |
| **DRY** | Extraer conocimiento duplicado a una única fuente de verdad. | Copiar validaciones, reglas de negocio o consultas similares. |
| **YAGNI** | Implementar únicamente funcionalidad requerida por un requisito actual y aprobado. | Construir configuraciones, plugins o APIs “por si acaso”. |
| **SRP** | Cada módulo, clase o función debe tener una responsabilidad clara. | Funciones que validan, persisten, notifican y registran simultáneamente. |
| **Fail fast** | Validar entradas y estados inválidos al inicio del flujo. | Propagar datos inválidos hasta capas profundas. |

### Directrices de código minimalista

- Eliminar código muerto, variables sin uso, dependencias no utilizadas y comentarios de código deshabilitado.
- Evitar *boilerplate*: centralizar mapeos, conversiones y validaciones repetitivas.
- Escribir funciones pequeñas, con un único propósito y retorno predecible.
- Preferir funciones puras cuando sea posible: mismas entradas producen la misma salida sin efectos secundarios ocultos.
- Evitar anidamientos profundos; usar cláusulas de guarda, *early returns* y descomposición funcional.
- No optimizar prematuramente: primero medir, después optimizar el cuello de botella real.
- Usar nombres explícitos del dominio: `calcularTotalConImpuestos` es preferible a `procesar`, `handle` o `doWork`.

### Ejemplo

**Incorrecto:**

```javascript
function p(u, c, t) {
  if (u && c && t) {
    // validación, cálculo y persistencia mezclados
  }
}
```

**Correcto:**

```javascript
function calcularTotal(precioUnitario, cantidad, tasaImpuesto) {
  validarPrecio(precioUnitario);
  validarCantidad(cantidad);
  validarTasa(tasaImpuesto);

  return precioUnitario * cantidad * (1 + tasaImpuesto);
}
```

La segunda versión es más legible, testeable y reduce la superficie de errores al separar validación, cálculo y responsabilidad.

---

## 2. Estándares de Estilo y Sintaxis

El estilo debe ser consistente en todo el repositorio y aplicarse automáticamente mediante formateadores, linters y `.editorconfig`. EditorConfig permite estandarizar propiedades como indentación, fin de línea, codificación y longitud máxima de línea.

### Configuración base `.editorconfig`

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 2
max_line_length = 100

[*.py]
indent_size = 4

[Makefile]
indent_style = tab

[*.md]
trim_trailing_whitespace = false
```

### Reglas de formato

| Regla | Estándar obligatorio |
|---|---|
| Indentación | Espacios por defecto; tabulaciones solo donde el ecosistema lo exija, como `Makefile`. |
| Tamaño de indentación | 2 espacios para web/JS/TS/JSON/CSS; 4 espacios para Python salvo estándar del proyecto. |
| Fin de línea | `LF` obligatorio. |
| Codificación | UTF-8 sin BOM. |
| Longitud de línea | Máximo 100 caracteres. |
| Línea final | Todo archivo termina con salto de línea. |
| Espacios finales | Prohibidos. |

### Convenciones de nomenclatura

| Elemento | Convención | Ejemplo |
|---|---|---|
| Variables y funciones | `camelCase` | `calcularTotalCarrito` |
| Constantes | `SCREAMING_SNAKE_CASE` | `MAX_INTENTOS_LOGIN` |
| Clases, tipos e interfaces | `PascalCase` | `ServicioPagos` |
| Archivos de componentes | `PascalCase` | `BotonPago.tsx` |
| Módulos y utilidades | `camelCase` o `kebab-case`, según stack | `formatoMoneda.js` |
| Rutas URL | `kebab-case`, minúsculas | `/confirmacion-pedido` |
| Variables de entorno | `SCREAMING_SNAKE_CASE` | `DATABASE_URL` |
| Clases CSS | `kebab-case` | `.tarjeta-producto` |

### Comentarios y documentación

- Comentar el **por qué**, no el **qué**, cuando la decisión no sea evidente.
- Documentar contratos públicos: parámetros, retornos, errores esperados, efectos secundarios y restricciones de seguridad.
- Prohibidos comentarios redundantes que repitan lo que el código ya expresa.
- Prohibido dejar código comentado en ramas principales; el historial de Git conserva el código eliminado.
- Todo `TODO` debe incluir autor, fecha y ticket o issue asociado.

```typescript
// Se usa comparación constante para evitar filtrar qué campo es inválido.
const credencialesValidas = comparacionConstante(hashEnviado, hashAlmacenado);
```

---

## 3. Seguridad en el Desarrollo

La seguridad debe aplicarse por diseño, no añadirse al final del proyecto. OWASP Top 10:2021 identifica el control de acceso roto como la categoría de mayor riesgo, seguida por fallos criptográficos e inyección.

### Matriz de controles OWASP

| Riesgo OWASP | Control obligatorio |
|---|---|
| A01 – Broken Access Control | Autorización en servidor en cada endpoint; denegar por defecto; validar propiedad del recurso. |
| A02 – Cryptographic Failures | TLS obligatorio; cifrado de datos sensibles en reposo; hash adaptativo para contraseñas. |
| A03 – Injection | Consultas parametrizadas, validación de entrada y escape contextual. |
| A04 – Insecure Design | Modelado de amenazas, límites de confianza y validación de flujos de pago en servidor. |
| A05 – Security Misconfiguration | Configuración segura por defecto, cabeceras HTTP y desactivación de debug en producción. |
| A07 – Identification and Authentication Failures | MFA cuando aplique, límite de intentos, gestión segura de sesiones y recuperación robusta. |
| A08 – Software and Data Integrity Failures | Dependencias fijadas, verificación de integridad y CI/CD protegido. |
| A09 – Security Logging and Monitoring Failures | Registro de eventos de seguridad sin datos sensibles. |

### Prevención de inyección

**SQL Injection**

- Usar exclusivamente consultas parametrizadas, *prepared statements* o APIs seguras del ORM.
- Prohibida la concatenación de entradas de usuario en SQL, comandos del sistema, LDAP, XML, JSON, GraphQL o plantillas.
- Validar tipo, formato, longitud y rango en el límite de confianza.
- Aplicar mínimo privilegio a los usuarios de base de datos.

```typescript
// Correcto: consulta parametrizada
const pedido = await db.query(
  'SELECT id, total FROM pedidos WHERE id = $1 AND usuario_id = $2',
  [pedidoId, usuarioId]
);
```

```typescript
// Prohibido: concatenación de entrada
const pedido = await db.query(
  `SELECT id, total FROM pedidos WHERE id = '${pedidoId}'`
);
```

**XSS**

- Tratar toda entrada externa como no confiable.
- Usar escape contextual: HTML, atributos HTML, JavaScript, URL y CSS requieren mecanismos distintos.
- Preferir frameworks con escape automático.
- Desactivar `dangerouslySetInnerHTML`, `v-html` o equivalentes salvo contenido estrictamente validado.
- Implementar Content Security Policy restrictiva y evitar `unsafe-inline` cuando sea viable.

### Control de acceso y sesiones

- Autorizar en el servidor; nunca confiar en ocultar botones, rutas o campos en el cliente.
- Validar identidad, rol, permiso y propiedad del recurso en cada operación.
- Aplicar control de acceso a `POST`, `PUT`, `PATCH` y `DELETE`, no solo a lecturas.
- Usar identificadores opacos y evitar exponer IDs secuenciales cuando el modelo de negocio lo permita.

**Cookies de sesión obligatorias:**

| Atributo | Requisito |
|---|---|
| `Secure` | Obligatorio en producción; la cookie solo se envía por HTTPS. |
| `HttpOnly` | Obligatorio para cookies de sesión; impide acceso desde JavaScript. |
| `SameSite` | `Lax` como mínimo; `Strict` cuando el flujo lo permita. |
| `Domain` | Restringido al dominio necesario. |
| `Path` | Restringido a la ruta necesaria. |
| Expiración | Sesiones con expiración corta y renovación de identificador tras autenticación. |

### Cifrado y hashing

- TLS 1.3 obligatorio para tráfico externo; TLS 1.2 solo como compatibilidad controlada y temporal.
- Redirección obligatoria de HTTP a HTTPS y HSTS habilitado.
- AES-256 con modo autenticado y gestión centralizada de claves para cifrado en reposo de datos sensibles.
- Contraseñas: nunca en texto plano ni cifradas de forma reversible; usar Argon2id preferentemente, o bcrypt en sistemas heredados.
- Argon2id mínimo recomendado por OWASP: 19 MiB de memoria, 2 iteraciones y paralelismo 1.
- bcrypt solo para legado, con *work factor* mínimo de 10 y límite de contraseña de 72 bytes.
- No usar SHA-256, MD5 o SHA-1 solos para almacenar contraseñas.

---

## 4. Privacidad y Cumplimiento en E-commerce

El tratamiento de datos personales debe basarse en legalidad, minimización, transparencia, limitación de finalidad, seguridad y rendición de cuentas conforme al GDPR.

### Datos personales y sensibles

| Dato | Regla obligatoria |
|---|---|
| Contraseñas | Hash adaptativo; nunca texto plano ni cifrado reversible. |
| Tarjetas de crédito | No almacenar PAN completo, CVV/CVC ni datos sensibles de autenticación salvo obligación contractual y autorización expresa del esquema de pago. |
| Pasarelas de pago | Delegar tokenización y captura a proveedores certificados; el servidor no debe recibir datos de tarjeta que no necesite. |
| Direcciones y teléfonos | Recoger solo lo necesario para pedido, facturación, envío o obligación legal. |
| Documentos de identidad | Solicitar solo con base legal clara; cifrar en reposo y restringir acceso. |
| Registros de actividad | Seudonimizar o minimizar; definir retención y purga automática. |

### Principios GDPR aplicables

- **Minimización:** recopilar únicamente datos necesarios para la finalidad declarada.
- **Limitación de finalidad:** no reutilizar datos de compra para marketing sin base legal diferenciada.
- **Exactitud:** permitir corrección de datos personales.
- **Limitación del almacenamiento:** definir periodos de retención por tipo de dato.
- **Integridad y confidencialidad:** cifrado, control de acceso, registro y respuesta a incidentes.
- **Derechos del interesado:** acceso, rectificación, supresión, portabilidad, limitación y oposición cuando corresponda.

### Consentimiento de cookies y almacenamiento local

- Obtener consentimiento previo para cookies y almacenamiento local no esenciales.
- Las cookies estrictamente necesarias —sesión autenticada o contenido del carrito— deben documentarse con finalidad, duración y responsable.
- No cargar scripts de analítica, publicidad, *remarketing* o terceros antes del consentimiento.
- Ofrecer rechazo con la misma facilidad que la aceptación.
- Registrar consentimiento con fecha, versión de política, finalidad y estado.
- No almacenar datos personales, tokens ni información de pago en `localStorage`; usar `sessionStorage` solo para datos no sensibles y efímeros.

### Accesibilidad obligatoria

WCAG 2.2 se organiza en cuatro principios —perceptible, operable, comprensible y robusto— y define criterios de conformidad en niveles A, AA y AAA.

- Objetivo mínimo: **WCAG 2.2 nivel AA**.
- Textos alternativos para imágenes informativas.
- Contraste suficiente y estados visibles de foco.
- Formularios con etiquetas asociadas, mensajes de error comprensibles y validación accesible.
- Navegación completa por teclado, incluidos carrito, checkout y modales.
- Estructura semántica HTML: `header`, `nav`, `main`, `form`, `button` y `table`.
- No comunicar información exclusivamente mediante color.

---

## 5. Arquitectura, Rendimiento y Manejo de Errores

### Arquitectura recomendada

- Separar presentación, dominio y acceso a datos.
- Encapsular integraciones externas —pasarelas, correo, almacenamiento, búsqueda— detrás de adaptadores.
- Validar entrada en el borde y autorizar en la capa de aplicación.
- Usar colas para tareas no críticas: correos, facturas, exportaciones y sincronizaciones.
- Aplicar *idempotencia* en pagos, creación de pedidos y webhooks.
- Registrar correlación por solicitud mediante un `requestId`.

### Core Web Vitals

| Métrica | Significado | Umbral bueno |
|---|---|---|
| **LCP** | Tiempo hasta el render del elemento de contenido principal. | ≤ 2,5 segundos. |
| **INP** | Latencia de interacción hasta el siguiente pintado. | ≤ 200 ms. |
| **CLS** | Estabilidad visual durante la carga. | ≤ 0,1. |

### Optimizaciones obligatorias

- Priorizar y precargar el recurso LCP cuando aplique; asegurar que sea descubrible desde el HTML inicial.
- Comprimir y servir imágenes en formatos modernos, con dimensiones explícitas para evitar CLS.
- Diferir JavaScript no crítico y dividir paquetes por ruta.
- Cachear activos estáticos con versionado por huella.
- Usar CDN para imágenes, CSS, JS y contenido estático.
- Reducir dependencias de terceros y cargarlas de forma diferida.
- Evitar tareas largas en el hilo principal que degraden INP.
- Reservar espacio para banners, imágenes, embeds y fuentes para prevenir desplazamientos.

### Manejo defensivo de errores

- Nunca exponer al usuario final stack traces, consultas SQL, rutas internas, variables de entorno, claves, tokens o detalles de infraestructura.
- Retornar respuestas genéricas y accionables.
- Registrar el detalle técnico en logs internos con nivel, contexto y `requestId`.
- Clasificar errores: validación, autorización, no encontrado, conflicto, dependencia externa y error interno.
- Implementar timeouts, reintentos con *backoff* y *circuit breakers* para servicios externos.
- Validar y registrar webhooks de pago de forma idempotente.

**Respuesta segura:**

```json
{
  "error": {
    "code": "PAYMENT_PROCESSING_ERROR",
    "message": "No fue posible procesar el pago. Inténtalo nuevamente."
  }
}
```

**Log interno:**

```json
{
  "level": "error",
  "requestId": "b7f2c1",
  "event": "payment_gateway_timeout",
  "provider": "pasarela",
  "durationMs": 5020
}
```

---

## 6. Control de Versiones y Calidad Continua

### Ramas y commits

| Elemento | Convención |
|---|---|
| Rama principal | `main` |
| Desarrollo | `develop`, si se usa GitFlow |
| Funcionalidad | `feat/nombre-corto` |
| Corrección | `fix/nombre-corto` |
| Hotfix | `hotfix/nombre-corto` |
| Release | `release/version` |
| Refactor | `refactor/nombre-corto` |

### Conventional Commits obligatorio

```text
feat: añadir cálculo de impuestos por región
fix: prevenir acceso no autorizado a pedidos ajenos
chore: actualizar dependencias de desarrollo
refactor: extraer servicio de pricing
docs: documentar política de retención de datos
test: añadir pruebas de idempotencia en checkout
```

Tipos mínimos permitidos:

- `feat:` nueva funcionalidad.
- `fix:` corrección de defecto.
- `chore:` mantenimiento, dependencias o configuración.
- `refactor:` cambio interno sin alterar comportamiento.
- `docs:` documentación.
- `test:` pruebas.
- `perf:` mejora de rendimiento.
- `security:` mitigación o control de seguridad.

### Puerta de calidad en CI/CD

| Control | Requisito mínimo |
|---|---|
| Formato | Formateador obligatorio y verificación en CI. |
| Linter | Reglas de estilo, complejidad, código muerto y malas prácticas. |
| SAST | Análisis estático de seguridad obligatorio en cada pull request. |
| Dependencias | Análisis de vulnerabilidades y actualización controlada. |
| Secretos | Detección de credenciales, tokens y claves antes del push. |
| Pruebas unitarias | Obligatorias en lógica de pagos, permisos y precios. |
| Pruebas de integración | Obligatorias para autenticación, checkout, pagos y APIs públicas. |
| Revisión humana | Al menos un revisor para seguridad, pagos, acceso a datos o infraestructura. |
| Accesibilidad | Auditoría automatizada y revisión manual en flujos críticos. |
| Rendimiento | Presupuestos de LCP, INP y CLS en flujos clave. |

### Checklist de aceptación

- [ ] El código cumple KISS, DRY, YAGNI y SRP.
- [ ] `.editorconfig`, linter y formateador aplicados.
- [ ] No hay secretos, credenciales ni datos personales en el repositorio.
- [ ] Entradas validadas y consultas parametrizadas.
- [ ] Autorización verificada en servidor para cada recurso.
- [ ] Cookies de sesión con `Secure`, `HttpOnly` y `SameSite`.
- [ ] TLS habilitado y contraseñas con Argon2id o bcrypt.
- [ ] No se exponen trazas ni datos internos al usuario.
- [ ] Consentimiento de cookies y almacenamiento local gestionado.
- [ ] WCAG 2.2 AA verificado en pantallas nuevas o modificadas.
- [ ] Core Web Vitals dentro de umbrales objetivo.
- [ ] Commits siguen Conventional Commits y CI en verde.

---

## Referencias

1. OWASP Foundation. *OWASP Top 10:2021*. https://top10.owasp.org/2021/
2. OWASP Foundation. *A01:2021 – Broken Access Control*. https://top10.owasp.org/2021/A01_2021-Broken_Access_Control/
3. OWASP Foundation. *OWASP Developer Guide – Top Ten*. https://devguide.owasp.org/en/02-foundations/05-top-ten/
4. OWASP Cheat Sheet Series. *Password Storage Cheat Sheet*. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
5. OWASP Cheat Sheet Series. *Cryptographic Storage Cheat Sheet*. https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html
6. W3C Web Accessibility Initiative. *WCAG 2 Overview*. https://www.w3.org/WAI/standards-guidelines/wcag/
7. W3C Web Accessibility Initiative. *Understanding WCAG 2.2*. https://www.w3.org/WAI/WCAG22/Understanding/
8. W3C Web Accessibility Initiative. *Sumario de WCAG 2*. https://www.w3.org/WAI/standards-guidelines/wcag/es
9. EditorConfig. *EditorConfig File Format*. https://docs.editorconfig.org/en/master/editorconfig-format.html
10. EditorConfig. *EditorConfig Specification*. https://spec.editorconfig.org/
11. EditorConfig. *EditorConfig Properties*. https://github.com/editorconfig/editorconfig/wiki/editorconfig-properties
12. web.dev. *Web Vitals*. https://web.dev/articles/vitals
13. web.dev. *The most effective ways to improve Core Web Vitals*. https://web.dev/articles/top-cwv
