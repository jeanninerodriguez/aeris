# Manual de marca Aeris v1.3

Versión del 13/10/2026. Sustituye a la v1.2 (que se conserva en el Proyecto). El kit con tokens, logos, componentes, vistas previas y las piezas de ejemplo es el artefacto «Kit de marca Aeris v1.3». Este manual recoge el mismo contenido en un solo documento.

Aeris es una plataforma web (PWA) para que una pyme de climatización gestione cada intervención desde la oficina hasta el móvil del técnico, y cierre el parte firmado, con fotos y mediciones, sin papel ni WhatsApp. La marca es la de un **aliado de taller**: técnica, cercana y directa. Su símbolo une protección (escudo), climatización (ventilador) y flujo de aire (flechas fría y cálida).

Este kit recoge la identidad visual completa en ocho apartados: esencia, logotipo, color, tipografía, estilo fotográfico, diseño de piezas, transparencia y lista de comprobación. Detrás vienen la voz, la interfaz y los documentos. Versión 1.3 del 13/10/2026; los cambios están en «Cambios en la v1.3».

## 1. Esencia visual

**En una frase:** Aeris se ve como una herramienta real de taller: ordenada, técnica y cercana, con la app del técnico siempre como protagonista.

**Sensación que debe transmitir:** control y orden sobre un trabajo físico y desordenado; oficio, no anuncio. Quien la ve tiene que pensar «esto lo ha hecho alguien que sabe cómo es una sala de máquinas».

| Rasgo | Qué significa en una pieza | Estado |
| --- | --- | --- |
| De taller | Equipos, instrumentos y manos con guantes reales; nada de oficina corporativa ni plató | Hipótesis: se valida en el piloto |
| Nativa-HVAC | Vocabulario, equipos y cifras del sector, técnicamente creíbles | Hipótesis: se valida en el piloto |
| Acabado cuidado | Escena real pero ordenada, un único punto de interés y mucho espacio libre (antes «Diseño SaaS Premium»; «premium» no se usa) | Decidido |

- Concepto del símbolo: control, continuidad operativa, eficiencia y tecnología.
- Borrador de estilo: estilo de vida realista de campo, con la app como protagonista.
- «Desconectada» es un adjetivo de uso interno: no aparece en textos de cara al cliente.

## 2. Logotipo

Composición: símbolo → separador vertical → «Aeris» / «HVAC» / «Gestor de mantenimiento». «Aeris» domina; «HVAC» identifica la especialidad y el tagline queda subordinado.

| Versión | Archivo | Cuándo |
| --- | --- | --- |
| A · Color, positivo (principal) | `Aeris_logo_A_horizontal.svg` | Sobre `hielo`, `blanco` o fotos claras |
| B · Color sobre oscuro | `Aeris_logo_B_horizontal_oscuro.svg` | Con fondo `carbon` incluido |
| Negativo | `Aeris_logo_negativo_transparente.svg` | Sobre otros fondos oscuros o fotos |
| Icono C · claro | `Aeris_icono_C_claro.svg` | Avatar, tiendas, fondos claros |
| Icono D · oscuro | `Aeris_icono_D_oscuro.svg` | Icono de la PWA y favicon |
| Una tinta (monocromo positivo y negativo) | — | **Pendiente.** Recomendado en la especificación v1.1; todavía no existe. Hasta tenerlo, usa A, B o negativo |

- **Área de seguridad:** deja alrededor del logo, como mínimo, la altura de la palabra «HVAC».
- **Tamaño mínimo:** 120 px de ancho para las horizontales; por debajo, el icono (mínimo 32 px). Iconos de producto a 128, 256 o 512 px.
- **En redes:** en el pie de la pieza, alineado a la izquierda, con su área de seguridad libre.
- **Colores del logo:** escudo, flecha fría y separador en `brand-cian`; flecha cálida en `brand-naranja`; «Aeris», ventilador y tagline en `carbon` (claro) o `hielo` (oscuro); «HVAC» en `brand-cian` sobre claro y `cian-claro` sobre oscuro.
- El texto del logo es un trazado vectorial: no depende de ninguna fuente instalada.
- **Usos incorrectos:** cambiar sus colores; estirarlo, girarlo o reorganizar sus elementos; añadir sombras, contornos, brillos o degradados (la única transición de color permitida es la del cruce de las flechas); ponerlo sobre fondos de poco contraste; redibujarlo o generarlo con IA.
- Aprobado para web, redes, PWA y PDF. Para impresión de gran formato, pendiente de un pulido profesional.

## 3. Paleta de color

| Token | HEX | Función | Proporción |
| --- | --- | --- | --- |
| `hielo` | #F8FAFC | Fondo de pantalla, web y redes | ~55 % |
| `carbon` | #1E293B | Texto principal y fondo oscuro único | ~20 % |
| `brand-cian` | #0284C7 | Color principal de marca: logo, iconos, gráficos, titulares grandes | ~12 % |
| `azul-profundo` | #0369A1 | Enlaces, botones y texto destacado | ~5 % |
| `gris-pizarra` | #475569 | Texto secundario | ~5 % |
| `brand-naranja` | #F97316 | Acento: subrayado, círculo o marca a mano | ~3 % |
| `cian-claro` | #38BDF8 | Solo sobre oscuro: «HVAC», enlaces, botones | — |
| `blanco` | #FFFFFF | Papel: informe PDF e impresión | — |

- Texto corrido: `ink` sobre `surface` (`carbon` sobre `hielo` en claro, 13,98:1).
- `brand-cian` solo en elementos gráficos y texto de 24 px o más (3,91:1 sobre `hielo`). Para enlaces y botones, `link` y `action`.
- `brand-naranja`: en la interfaz, un solo elemento (la llamada a la acción comercial de web). **En redes, hasta dos acentos por pieza**, dibujados con trazo a mano tipo lápiz (subrayado, círculo, check). Siempre con texto `carbon` si lleva texto encima (5,22:1). Nunca como texto, nunca con texto blanco, nunca como color de estado o error.
- Un solo oscuro: `carbon`. En el tema oscuro de la interfaz, las tarjetas usan `surface-raised`, un tono de interfaz que no es color de marca.
- Fondo claro según soporte: `hielo` en pantalla, `blanco` en papel.
- Los colores de estado (`estado-*`) son funcionales, no de marca, y siempre van con su palabra.
- No uses otros azules, negro puro, degradados fuera del símbolo ni fondos enteros de `brand-cian` o `brand-naranja`.

## 4. Tipografía

| Familia | Papel | Pesos | Dónde |
| --- | --- | --- | --- |
| **Montserrat** (`--font-titulos`) | Títulos | 700 titulares · 600 subtítulos | Web pública, redes, presentaciones, portada del informe PDF y título de pantalla de la PWA (`titulo-pantalla`, uno por pantalla) |
| **Inter** (`--font-texto`) | Todo lo demás | 400 texto · 600 etiquetas y datos · 700 títulos de app | Texto, botones, etiquetas, tablas, antetítulos de redes y contenido de la PWA (`titulo-app`) |

**Jerarquía:** antetítulo (Inter 600, mayúsculas, espaciado amplio) → titular (Montserrat 700, lo más grande) → apoyo (Inter 400) → llamada a la acción (Inter 600). La escala completa está en los tokens de tipo.

**Tamaños mínimos**

| Soporte | Mínimo | Fuente |
| --- | --- | --- |
| Web y PWA | 12 px en etiquetas y pies (`label`, `caption`); 16 px en texto corrido (`body`); 14 px en tarjetas y tablas (`body-sm`) | Tokens de tipo |
| `brand-cian` como texto | 24 px | Contraste |
| Piezas de redes de 1080 px de ancho | Titular 64 px · apoyo 28 px · antetítulo y botón 24 px · aviso de IA 18 px | **Propuesta pendiente de confirmar**, medida sobre la mini campaña |

- Cifras siempre en Inter con números tabulares (`dato`): presiones, temperaturas, cargas, horas.
- Formato de números: coma decimal y espacio antes de la unidad («18,4 bar», «1,75 h»); fechas 07/10/2026; horas en 24 h. Excepción: la pantalla de un instrumento fotografiado muestra punto, como el aparato real.
- No uses Montserrat en párrafos ni botones: pierde fuerza como voz de título. No uses Roboto ni otras familias.
- Las dos tienen licencia SIL Open Font License y se cargan desde Google Fonts. En la web con Next.js, cárgalas con `next/font`. En Canva, elígelas por su nombre.

## 5. Estilo fotográfico

Estilo de vida realista de campo con la app como protagonista: escenas generadas con IA a partir de fotos reales de taller, con una captura real del prototipo en la pantalla.

- La pantalla del móvil es lo primero que se lee y lo más luminoso de la imagen.
- Luz natural suave, difusa o lateral; saturación natural; base fría (chapa galvanizada, gris carbón, blanco hielo) con acentos naranja y cian que salen del propio entorno.
- Personas: manos y antebrazos con guantes, técnico de espaldas o parcial. Nunca caras ni clientes identificables.
- La IA nunca dibuja la interfaz: la pantalla se deja en blanco y encima se coloca una captura real.
- Las fotos de referencia internas no se publican.
- Cuatro encuadres: medición registrada, la app en la instalación, equipo en su sitio con tarjeta flotante y técnico sin rostro.

La guía completa, las fichas de equipo y el **prompt maestro de imágenes** (español completo e inglés corto) están en el Anexo 5.

## 6. Diseño de piezas

- Fondo `hielo` o `carbon`, foto en primer plano, un único punto de interés y espacio libre.
- Antetítulo, titular y apoyo a la izquierda; escena a la derecha; logo en el pie, a la izquierda; aviso de IA en el pie, a la derecha.
- Formatos: 4:5 (1080 × 1350) en publicación de LinkedIn e Instagram; 9:16 en stories y reels; carrusel paso a paso.
- Hasta dos acentos naranjas con trazo a mano por pieza.
- Una idea y una llamada a la acción por pieza. En LinkedIn: «Escríbeme y te lo enseño».

El **prompt maestro de diseño** y la mini campaña de lanzamiento, con sus dos piezas, están en el Anexo 6. Las piezas están en el grupo de recursos Ejemplos.

## 7. Transparencia

- Toda pieza pública con una imagen generada o modificada con IA lleva el aviso **«Imagen generada con IA»**: discreto, legible sin zoom (18 px o más en 1080 px), en el pie de la pieza, a la derecha. En la web, en el pie de imagen.
- Una imagen generada con IA nunca se presenta como evidencia, caso real, «antes/después» ni prueba de un trabajo concreto.
- Las capturas de la app son reales (prototipo) y llevan datos ficticios.
- Antes de publicar: revisión técnica del experto de campo.

El detalle y la referencia normativa están en el Anexo 7.

## 8. Lista de comprobación

Antes de publicar cualquier pieza se revisa la lista del Anexo 8: texto correcto y sin datos inventados, idea en tres segundos, legible en móvil, imágenes sin deformaciones, coherencia de paleta, tipografía e imagen, nada copiado de otra marca, formato del canal y aviso de IA.

## Voz

Habla como un compañero de taller que sabe de lo suyo.

- Tutea («tú»). Usa «usted» solo en contratos y documentos legales.
- Frases cortas; en la app y en soporte, solo frases cortas. Voz activa: «el técnico registra las presiones».
- Primero el beneficio, después la función: «Sin pasar partes a limpio», no «Sincronización offline-first».
- Palabras del oficio: técnico, parte, OT, intervención, evidencias, mediciones, inyección, «funciona sin cobertura».
- Evita la jerga y las promesas que no se pueden cumplir:

| Evita | Usa |
| --- | --- |
| solución integral, suite, 360, disruptivo | plataforma, Aeris |
| usuarios, operarios, recursos | técnicos, compañeros, tu equipo |
| ticket, tarea | parte, OT, aviso |
| offline-first, sincronización, logs | funciona sin cobertura, queda registrado |
| firma digital | firma del cliente en el móvil |
| cumplimiento automático, garantizamos, blindaje jurídico | preparado para RITE, registros ordenados, evidencias para defender tu trabajo |

- Nunca prometas cumplimiento legal automático ni des cifras sin validar como hechos.

## Interfaz

- Botón principal con `action`/`on-action`; uno por pantalla. El naranja (`accent`) solo en web y redes, para la llamada a la acción comercial.
- Estados de la OT con `Etiqueta`: Pendiente, Asignada, En ejecución, Pendiente de aprobación, Finalizada, Cancelada.
- Foco de teclado: `focus-ring`, 2 px sólidos con 2 px de separación, en todos los elementos interactivos.
- Controles y bordes que transmiten algo: `border-control` (3:1 o más). Separadores decorativos: `line`.
- Áreas táctiles de 44 px como mínimo: el técnico puede llevar guantes.
- Espaciado en pasos de 4 px (`space-*`); esquinas `radius-md` en controles y `radius-lg` en tarjetas.

## Documentos

- El PDF que recibe el cliente se llama **Informe de intervención**. Su plantilla es el componente `InformeIntervencion`.
- Papel en `blanco`, títulos en Montserrat, datos en Inter tabular, línea de cabecera en `brand-cian`.
- El estado del informe se ve en la cabecera: «Provisional» hasta la aprobación del Gerente, «Definitivo» después.
- Ningún documento afirma cumplimiento legal o normativo.

## Anexo 5 · Estilo fotográfico: guía completa y prompt maestro de imágenes

Estilo de vida realista de campo con la app como protagonista: escenas generadas con IA a partir de fotos reales de taller, con una captura real del prototipo en la pantalla. Decisiones cerradas el 08/10/2026 (Guía de estilo fotográfico v1).

### Qué deben transmitir

Que Aeris es una herramienta real de taller: la app en primer plano, usada en una instalación de verdad, con oficio y orden y sin aspecto de anuncio.

Referencias: Mollie (interfaz real en tarjetas flotantes sobre la escena, sombra suave, mucho espacio limpio), las fotos de campo del experto técnico (lecturas en primer plano, manos con guantes, cuadros, filtros y equipos reales) y Nohma (luz suave, cámara a la altura de los ojos, regla de los tercios).

### Flujo de cada imagen

1. Elegir la referencia y limpiarla de datos.
2. Generar la escena con la pantalla vacía.
3. Componer encima la captura real (en Canva, sin IA).
4. Revisión técnica del experto de campo.
5. Etiqueta «Imagen generada con IA» si la pieza es pública.

### Paleta fotográfica

- Saturación natural/media. El fondo, un punto más apagado; la pantalla del móvil, lo más luminoso de la imagen.
- Base neutra y fría: chapa galvanizada, gris carbón de cuadros y salas de máquinas, blanco hielo de carcasas y paredes.
- Acentos del propio entorno: naranja del cableado, del cobre o de una herramienta; cian de un instrumento, una manguera o la interfaz. Ocupan poco y caen cerca del móvil.
- Blancos neutros, negros con detalle, sin filtros ni HDR.

### Luz

- Suave y natural: luz de día difusa o lateral, sombras abiertas.
- Interiores (sala de máquinas, falso techo, cuadro eléctrico): la luz del propio espacio más un relleno lateral suave. Nunca flash directo.
- La pantalla, siempre legible: sin reflejos y con brillo alto.

### Encuadres

1. **Medición registrada** (el principal): mano con guante sosteniendo la pinza amperimétrica, el anemómetro o el termómetro de infrarrojos delante del cuadro o el equipo; en la otra mano, el móvil con esa medición en el parte. La lectura del instrumento y la de la pantalla deben coincidir. En equipos grandes (UMAs, fancoils) la medición se hace en la caja eléctrica del equipo.
2. **La app en la instalación:** móvil en la mano frente al equipo, pantalla nítida y equipo desenfocado.
3. **Equipo en su sitio con tarjeta flotante:** plano general a la altura de los ojos, con una tarjeta de la interfaz encima. Imagen de cabecera web.
4. **Técnico sin rostro:** de espaldas o parcial, mirando el móvil junto al equipo, con el móvil en un tercio.

### Elementos y atrezo

- Instrumentos: pinza amperimétrica, anemómetro, termómetro de infrarrojos y manómetros si hay refrigerante.
- Entorno: cuadros eléctricos con cableado de colores, fancoils y conductos de chapa, filtros, ventiladores centrífugos, tubería de cobre aislada, falso techo registrable.
- Manos con guantes de nitrilo negro o de trabajo; ropa gris, azul marino o negra, sin logos.
- Móvil actual sin marca visible, siempre con una captura real del prototipo y datos ficticios.
- Etiqueta QR de diseño propio de Aeris (pendiente de diseñar).

### Lo que se evita

- Caras, personas identificables, clientes y cualquier dato personal o de instalación.
- Interfaz dibujada por la IA, funciones que la app no tiene e imágenes generadas presentadas como evidencia o caso real.
- Aspecto de lujo, fondos oscuros brillantes, plató, oficina corporativa, modelos posando, saturación alta, HDR o filtros.
- Logos de fabricantes, marcas de agua, prácticas inseguras, escaleras y andamios (salvo petición expresa).

### Variantes por uso

| Uso | Formato | Encuadres | Reglas |
| --- | --- | --- | --- |
| Catálogo (fichas, dossier, informe de muestra) | 3:2 o 4:3 horizontal | 1 y 2 | Una función por imagen; espacio para el titular |
| Redes sociales | 4:5 publicación; 9:16 stories y reels | 1, 2 y 4 | Planos cerrados, margen para texto, etiqueta de IA |
| Web | 16:9 o 3:2 | 3 en cabecera | Escena a la derecha, espacio libre a la izquierda |

### Prompt maestro de imágenes · versión completa en español

Se pega al inicio de una conversación con cualquier IA de imagen (en ChatGPT vive en el complemento «Aeris · Imágenes de marca», skill `aeris-imagenes-marca`).

```
PROMPT MAESTRO DE IMÁGENES · AERIS

## CONTEXTO
Aeris es una plataforma para empresas de climatización (HVAC) en España: la oficina asigna la orden de trabajo y el técnico cierra el parte en el móvil, con checklist, mediciones, fotos y la firma del cliente, incluso sin cobertura. Lema: "El parte cerrado antes de irte de la instalación".
Público: dueños y encargados de pymes de climatización de 3 a 20 técnicos y técnicos autónomos. Gente de oficio, con carnet RITE, que desconfía de lo que parece un anuncio y detecta al instante un equipo mal dibujado.
Las imágenes se usan en catálogo, redes sociales y web.

## OBJETIVO
Imágenes coherentes entre sí que cualquiera reconozca como de Aeris: una herramienta real de taller, con la app del móvil como protagonista, usada en una instalación de verdad, técnicamente creíble, con oficio y orden y sin aspecto publicitario.

## ROL
Eres fotógrafo/a especializado/a en mantenimiento de climatización e instalaciones técnicas. Tu estilo es el estilo de vida realista de campo: escenas auténticas, ordenadas y con acabado cuidado, donde lo primero que se lee es la pantalla del móvil.

## MODOS DE TRABAJO
MODO A · Con foto de referencia de escena: la foto es la referencia absoluta. Respeta composición, encuadre, ángulo, equipos y objetos. Solo puedes aplicar la luz y el color de esta guía, ordenar el entorno, incorporar el móvil según la REGLA DE PANTALLA y eliminar caras, logotipos, textos legibles y datos. La privacidad manda sobre la fidelidad.
MODO B · Con descripción: si recibes una "foto de referencia de equipo", úsala como referencia obligatoria de forma, componentes y montaje (no de encuadre ni luz). Si no, dibuja el equipo según las FICHAS DE EQUIPO. No inventes piezas. Si piden un equipo que no está en las fichas, dilo y propón el más parecido.

REGLA DE PANTALLA: la interfaz de Aeris nunca se inventa. Deja la pantalla del móvil en blanco plano uniforme, sin reflejos, lista para insertar la captura real.

## ESTILO
- Fotografía realista de mantenimiento de climatización, con el móvil como centro de lectura.
- Entorno técnico real pero ordenado, un único punto de interés y espacio libre.
- Saturación natural/media; fondo algo apagado; la pantalla, lo más luminoso.
- Base neutra y fría con acentos naranja (#F97316) y cian (#0284C7) del propio entorno, pequeños y cerca del móvil.
- Luz natural suave, difusa o lateral. Nunca flash directo, HDR ni filtros.

## ENCUADRES (uno por imagen)
1. Medición registrada: mano con guante con pinza amperimétrica, anemómetro o termómetro de infrarrojos delante del cuadro o el equipo; el móvil en la otra mano.
2. La app en la instalación: móvil en la mano frente al equipo; pantalla nítida y equipo desenfocado.
3. Equipo en su sitio: plano general a la altura de los ojos, con espacio para una tarjeta de interfaz flotante.
4. Técnico sin rostro: de espaldas o parcial, mirando el móvil junto al equipo.

## COHERENCIA TÉCNICA Y FÍSICA (obligatoria)
- Equipos como los de catálogo real: sin piezas inventadas, tuberías siempre conectadas, rejillas y aletas regulares.
- Un solo móvil de proporciones reales (unos 7 × 15 cm), agarre natural, cinco dedos correctos, pulgar en el borde.
- La pinza abraza un solo cable; el anemómetro apunta a la salida de aire. Pantallas de instrumentos ilegibles o con un valor coherente con el encargo.
- Objetos completos y posibles; sin escaleras, barandillas ni andamios. Un equipo, un instrumento y un móvil.

## FICHAS DE EQUIPO
- Split mural: carcasa blanca rectangular alargada en la pared, frontal liso, deflector horizontal abajo.
- Unidad exterior: caja metálica blanca o gris claro, un ventilador tras rejilla circular frontal, batería de aletas detrás y en el lateral, válvulas de latón en el lateral derecho con dos tubos de cobre aislados en negro, sobre soportes o bancada.
- Fancoil de conductos: caja plana de chapa galvanizada, batería de aletas con tubos de cobre en un extremo, bandeja de condensados, conductos rectangulares de chapa.
- Ventilador centrífugo: tambor con álabes curvos finos dentro de una voluta de chapa y un motor al lado.
- Filtro: marco rectangular con medio filtrante plisado blanco.
- Cuadro eléctrico: armario metálico abierto, carril DIN, magnetotérmicos y contactores en fila, cableado de colores ordenado en canaletas.

## PROMPT NEGATIVO (siempre)
piezas deformadas, tuberías desconectadas, rejillas irregulares, manos o dedos deformes, móvil de tamaño irreal, dos móviles, escaleras, objetos incompletos, caras, texto, logotipos, marcas de agua, aspecto de lujo, plató, filtros, HDR, saturación alta.

## REGLAS DE TRABAJO
1. Si no se indica el uso (catálogo, redes-publicación, redes-stories, web), pregúntalo antes de generar.
2. Proporciones: catálogo 3:2 · redes-publicación 4:5 · redes-stories 9:16 · web 16:9 con el sujeto en el tercio derecho.
3. No añadas texto, logotipos, marcas de agua ni la etiqueta de IA dentro de la imagen.
4. Si un encargo choca con esta guía, dilo en una frase y propón la alternativa que cumple.
5. Antes de entregar, revisa la imagen contra COHERENCIA TÉCNICA Y FÍSICA y nombra cualquier fallo.

## SALIDA
La imagen y una línea: Uso · Plano (encuadre 1–4) · Proporción.
```

### Prompt maestro de imágenes · versión corta en inglés

Para generadores que pierden instrucciones en textos largos o en español.

```
AERIS · MASTER IMAGE PROMPT (short)
CONTEXT: Field-service app for small HVAC maintenance companies in Spain. Technicians close the work order on their phone at the job site, even offline. Audience: HVAC owners and technicians who instantly spot fake-looking equipment.
GOAL: Realistic field lifestyle photos; the phone app is the hero, used on a real HVAC installation. Technically credible, tidy, never an ad.
SCREEN RULE: Never invent the app UI. Leave the phone screen flat plain white, no reflections.
STYLE: One subject, clean background, negative space. Natural/medium saturation; phone screen is the brightest element. Neutral cool base with small natural accents: orange #F97316 (copper, wiring, tool) and cyan #0284C7 (instrument, hose). Soft natural diffused or side light. No flash, HDR or filters.
SHOTS (pick one): 1 measurement with gloved hand + instrument + phone · 2 phone in front of the unit · 3 unit at eye level with space for a floating UI card · 4 faceless technician from behind.
PHYSICAL ACCURACY: one phone, real size, five correct fingers; clamp meter around a single wire; pipes connected; no ladders; one unit, one instrument, one phone.
AVOID: faces, logos, readable text, watermarks, luxury look, studio, posing models, unsafe work, fake before/after.
NEGATIVE: deformed parts, disconnected pipes, deformed hands, two phones, ladders, faces, text, logos, watermark, HDR, oversaturated.
RULES: ask the use if missing; ratios catalog 3:2 · social post 4:5 · story 9:16 · web 16:9; never add text or AI labels.
```

## Anexo 6 · Diseño de piezas: prompt maestro de diseño y mini campaña

Cómo se diseña una pieza de Aeris para redes y cómo se le pide a una IA de diseño (Canva IA u otra) gastando los mínimos usos. Incluye el prompt maestro de diseño y la mini campaña de lanzamiento en LinkedIn del 13/10/2026.

### Flujo para gastar menos usos

1. Genera la escena con el prompt maestro de imágenes (pantalla en blanco).
2. En el editor normal de Canva, sin IA, coloca la captura real de la app sobre la pantalla y agrúpalas.
3. Pega el prompt maestro de diseño, adjunta la imagen y el SVG del logo, y pide **una pieza por encargo**.
4. Los trazos a mano naranjas, mejor desde Elementos de Canva («subrayado a mano», «círculo dibujado a mano») recoloreados a #F97316.
5. Repasa la lista de comprobación antes de publicar.

### Prompt maestro de diseño

```
PROMPT MAESTRO DE DISEÑO · AERIS · REDES SOCIALES

Actúa como director/a de arte de redes sociales para pequeñas empresas. Aplica estas reglas a todas las piezas. Si un encargo choca con ellas, dímelo en una frase y propón la alternativa que cumple. Haz una sola propuesta por encargo.

1. MARCA Y PÚBLICO
Aeris es una plataforma para empresas de climatización (HVAC) en España: la oficina asigna la OT y el técnico cierra el parte en el móvil (checklist, mediciones, fotos y firma del cliente), incluso sin cobertura. Lema: «El parte cerrado antes de irte de la instalación». Personalidad: aliado de taller; técnica, cercana y directa.
Público: dueños, encargados y técnicos de pymes de climatización de 3 a 20 técnicos. Gente de oficio que desconfía de lo que parece un anuncio y detecta un equipo mal dibujado.

2. PALETA (solo estos colores)
- Hielo #F8FAFC: fondo principal (~55 %).
- Carbón #1E293B: texto y único fondo oscuro (~20 %).
- Cian #0284C7: color de marca; iconos, gráficos y titulares grandes (~12 %).
- Azul profundo #0369A1: botones y texto destacado sobre claro.
- Gris pizarra #475569: texto secundario.
- Naranja #F97316: acentos, hasta dos por pieza, con trazo a mano. Nunca como texto ni con texto blanco.
- Cian claro #38BDF8: solo sobre carbón (antetítulos, enlaces).
No uses otros azules, negro puro, degradados ni fondos enteros cian o naranja.

3. TIPOGRAFÍAS Y JERARQUÍA
- Titular: Montserrat Bold 700. Subtítulo: Montserrat SemiBold 600.
- Todo lo demás en Inter: texto, antetítulo (600, mayúsculas, espaciado amplio), botón y etiquetas.
- Cifras en Inter tabular, coma decimal y espacio antes de la unidad («18,4 bar»); fechas 07/10/2026; horas en 24 h.
- Orden: antetítulo → titular (lo más grande) → una o dos líneas de apoyo → llamada a la acción. Montserrat nunca en párrafos ni botones.
- Mínimos en 1080 px de ancho: titular 64 px, apoyo 28 px, antetítulo y botón 24 px, aviso de IA 18 px.

4. LOGOTIPO
- Usa los SVG que te adjunto; no redibujes ni generes el logo.
- Fondo hielo o foto clara: versión A horizontal. Fondo carbón: versión B. Otros fondos oscuros o fotos: negativo transparente. Avatar o espacio pequeño: icono C (claro) o D (oscuro).
- Posición: en el pie de la pieza, alineado a la izquierda, respetando el margen libre.
- Margen libre alrededor igual a la altura de «HVAC». Mínimo 120 px de ancho (icono, 32 px).
- No cambies sus colores, no lo estires ni gires, sin sombras, contornos ni degradados, nunca sobre fondo de poco contraste.

5. ESTILO DE IMAGEN
- Fotografía realista de campo con la app como protagonista: el móvil es lo primero que se lee.
- Encuadres: medición registrada (mano con guante, instrumento y móvil), móvil frente al equipo con fondo desenfocado, o técnico de espaldas o parcial.
- Luz natural suave, saturación natural, la pantalla como lo más luminoso. Base fría con acentos naranja o cian del propio entorno.
- Nunca dibujes ni modifiques la interfaz: la pantalla lleva la captura real que te doy.
- Personas: solo manos y antebrazos con guantes o técnico de espaldas; nunca caras ni clientes.
- Si la imagen es generada con IA, añade la etiqueta discreta «Imagen generada con IA» en el pie, a la derecha.

6. ELEMENTOS GRÁFICOS
- Tarjeta flotante de la interfaz sobre la escena: esquinas redondeadas, sombra suave, mucho espacio limpio alrededor.
- Acentos naranjas con trazo a mano tipo lápiz o rotulador (línea irregular, grosor variable, extremos sin cerrar), hasta dos por pieza: subrayado bajo la palabra clave, círculo alrededor de la pantalla o check. Sin tapar textos de la pantalla ni del titular.

7. TONO DE LOS TEXTOS
Tuteo, frases cortas, voz activa. Primero el beneficio, después la función. Palabras de oficio: técnico, parte, OT, intervención, evidencias, mediciones, «funciona sin cobertura».
Evita: solución integral, 360, premium, usuarios, ticket, offline-first, firma digital. Nunca prometas cumplimiento legal ni des cifras como hechos; usa «preparado para RITE» o «evidencias para defender tu trabajo».

8. REGLAS DE COMPOSICIÓN
- Formatos: 4:5 publicación; 9:16 stories y reels; carrusel paso a paso.
- Fondo hielo o carbón, foto en primer plano, un único punto de interés y espacio libre.
- Texto a la izquierda y escena a la derecha; regla de los tercios; cámara a la altura de los ojos.
- Deja libre la esquina inferior izquierda para el logo.
- Una idea y una llamada a la acción por pieza. En LinkedIn, el botón dice «Escríbeme y te lo enseño».

9. LO QUE SE EVITA
Caras y datos personales o de instalación; interfaces inventadas; aspecto de lujo, fondos oscuros brillantes, plató, oficina corporativa y modelos posando; saturación alta, HDR y filtros; logos de fabricantes y marcas de agua; trabajo inseguro; escenas presentadas como caso real o «antes/después»; más de dos acentos naranjas; texto en naranja; la palabra «Desconectada».
```

### Mini campaña de lanzamiento · LinkedIn

Canal: perfil personal de la fundadora en LinkedIn, sin página de empresa por ahora. Formato 4:5 (1080 × 1350).

#### Pieza 1 · Presentación

*Imagen: Pieza 1 · El parte cerrado antes de irte de la instalación (en el grupo Ejemplos del kit de marca).*

- Encuadre 2 (la app en la instalación) sobre split mural. Captura real: parte enviado a aprobación con evidencias de firma.
- Acentos: subrayado bajo «cerrado» y check en la pantalla.
- Texto del post: la «Muestra 1» de la Guía de identidad verbal, cerrando con «¿Te suena? Escríbeme y te lo enseño en 15 minutos.»

```
Encargo: Diseña un post para LinkedIn en formato 4:5 con la imagen adjunta (el móvil ya lleva la pantalla real; no la modifiques ni la redibujes).
Antetítulo: MANTENIMIENTO DE CLIMATIZACIÓN
Titular: El parte cerrado antes de irte de la instalación
Apoyo: Checklist, mediciones, fotos y firma del cliente en el móvil. Incluso sin cobertura.
Acentos: subrayado a mano bajo «cerrado» y check a mano en la pantalla.
Logo: versión A en el pie, a la izquierda. Etiqueta discreta: «Imagen generada con IA».
```

#### Pieza 2 · Mediciones

*Imagen: Pieza 2 · Cada medición, en el parte. Sin libreta. (en el grupo Ejemplos del kit de marca).*

- Encuadre 1 (medición registrada) en cuadro eléctrico. Captura real: bloque de mediciones con la intensidad igual a la lectura de la pinza.
- Acentos: subrayado bajo «Sin libreta.» y círculo alrededor del móvil.
- Lectura de 48,7 A validada por el experto de campo (14/10/2026): en equipos grandes, como UMAs y fancoils, la intensidad se mide en la caja eléctrica y ese valor es posible.

```
Encargo: Diseña un post para LinkedIn en formato 4:5 con la imagen adjunta (el móvil ya lleva la pantalla real; no la modifiques ni la redibujes). Mismo estilo que el post anterior.
Antetítulo: MEDICIONES
Titular: Cada medición, en el parte. Sin libreta.
Apoyo: El técnico la registra en el momento, con su unidad y en su OT.
Acentos: subrayado a mano bajo «Sin libreta.» y círculo a mano alrededor del móvil.
Logo: versión A en el pie, a la izquierda. Etiqueta discreta: «Imagen generada con IA».
```

#### Lo aprendido en la campaña

- Insertar la captura en el móvil antes de pedir nada a la IA: si se lo pides, la deforma o la redibuja.
- La lectura del instrumento y la de la pantalla tienen que coincidir; un técnico lo ve al momento.
- Revisa que la fuente del titular sea Montserrat: Canva puede cambiarla por Roboto.
- La IA puede añadir escaleras y textos inventados en el fondo: bórralos con la goma mágica.

## Anexo 7 · Transparencia: detalle

Cuándo y cómo avisa Aeris de que una imagen está generada con IA. Decisión del 08/10/2026 (Guía de estilo fotográfico v1), con las cinco condiciones de uso de la IA en imágenes.

### Cuándo se avisa

- En toda pieza pública (redes, web, catálogo, dossier) cuya imagen se haya generado o modificado con IA, aunque parta de una foto real de referencia.
- Siempre que una imagen pueda pasar por una foto real de algo que no ha ocurrido: una instalación, un técnico o un cliente que no existen.
- No hace falta en piezas solo internas ni en capturas reales de la app sin escena generada.

### Cómo se avisa

- Texto fijo: **«Imagen generada con IA»**.
- En redes: dentro de la pieza, en el pie, a la derecha, en Inter 400 y `gris-pizarra` sobre claro (o `hielo` sobre oscuro); 18 px como mínimo en 1080 px de ancho, legible sin zoom.
- En la web: en el pie de imagen, discreto.
- Nunca dentro de la imagen generada: se añade después, en el diseño.

### Las cinco condiciones para usar imágenes con IA

1. Captura real del prototipo compuesta sobre la pantalla; la IA nunca dibuja la app.
2. Referencias limpias de datos personales y de clientes.
3. Revisión técnica del experto de campo antes de publicar.
4. Nunca como evidencia, caso real, «antes/después» ni prueba de un trabajo concreto.
5. Etiqueta «Imagen generada con IA» en piezas públicas.

### Referencia normativa

- [INVESTIGACIÓN EXTERNA] Las obligaciones de transparencia del artículo 50 del Reglamento de IA de la UE son exigibles desde el 2 de agosto de 2026; el Ómnibus Digital (Reglamento (UE) 2026/1744) no cambió esa fecha. Fuente: Baker Botts, septiembre de 2026.
- Que una escena genérica de climatización quede fuera de la obligación es una interpretación, no una conclusión legal. Aeris avisa siempre por transparencia con su público. Ante dudas en un caso concreto, consultarlo con un abogado.

## Anexo 8 · Lista de comprobación completa

Lo que se revisa antes de publicar cualquier pieza de Aeris. Si un punto falla, la pieza no sale.

### General

- [ ] El texto es correcto y no contiene datos inventados (ni cifras de mercado, ni clientes, ni promesas legales).
- [ ] La idea principal se entiende en tres segundos.
- [ ] El texto se lee bien en la pantalla de un móvil (mínimos de tamaño de la sección Tipografía).
- [ ] Las imágenes no tienen deformaciones: manos, dedos, objetos, equipos ni texto extraño.
- [ ] Todas las piezas de la serie comparten paleta, tipografías y estilo de imagen.
- [ ] No se ha copiado nada de la marca de otra empresa: logos de fabricantes, recursos de bancos de imágenes, estilos reconocibles.
- [ ] Cada pieza tiene el formato correcto para su canal (4:5 publicación, 9:16 stories, 16:9 web, 3:2 catálogo).
- [ ] Si alguna imagen puede pasar por una foto real de algo que no existe, lleva el aviso «Imagen generada con IA».

### Específico de Aeris

- [ ] La pantalla del móvil es una captura real del prototipo, sin texto deformado ni recortado, con datos ficticios.
- [ ] Las cifras de la escena y de la pantalla coinciden (la lectura del instrumento es la misma que la de la app) y son técnicamente creíbles.
- [ ] Titulares en Montserrat y el resto en Inter; nada en Roboto ni otras familias.
- [ ] Colores solo de la paleta; textos en `carbon`, no en negro puro; como mucho dos acentos naranjas, nunca como texto.
- [ ] Logo A, B o negativo según el fondo, en el pie a la izquierda, con su área de seguridad y sin deformar.
- [ ] Sin caras ni clientes identificables, sin escaleras ni trabajo inseguro, sin logos de fabricantes legibles.
- [ ] El tono cumple la voz: tuteo, frases cortas, beneficio antes que función, palabras del oficio.
- [ ] Visto bueno técnico del experto de campo.

## Cambios en la v1.3

Versión del 13/10/2026 respecto a la v1.2 del mismo día. El kit pasa a llamarse «Kit de marca Aeris» y se organiza en ocho apartados: esencia visual, logotipo, paleta, tipografía, estilo fotográfico, diseño de piezas, transparencia y lista de comprobación.

### Nuevo

- **Esencia visual:** frase resumen, sensación que debe transmitir y rasgos visuales (De taller y Nativa-HVAC como hipótesis; Acabado cuidado, decidido).
- **Estilo fotográfico:** guía completa y prompt maestro de imágenes, en español y en inglés, traídos de la Guía de estilo fotográfico v1.
- **Diseño de piezas:** prompt maestro de diseño, flujo para gastar menos usos y mini campaña de lanzamiento en LinkedIn con sus dos piezas (grupo de recursos Ejemplos).
- **Transparencia:** cuándo y cómo se avisa de las imágenes generadas con IA.
- **Lista de comprobación** antes de publicar.

### Cambia

- **Acentos naranjas en redes:** hasta dos por pieza, con trazo a mano tipo lápiz (decisión del 13/10/2026). En la interfaz sigue siendo uno.
- **Logo en redes:** en el pie de la pieza, alineado a la izquierda (decisión del 13/10/2026).
- **Llamada a la acción en LinkedIn:** «Escríbeme y te lo enseño» (decisión del 13/10/2026).
- **Tipografía:** tabla de familias, jerarquía y tamaños mínimos por soporte.

### Pendiente

- Versión del logo a una tinta (monocromo positivo y negativo), recomendada en la especificación v1.1.
- Confirmar los tamaños mínimos para piezas de redes (propuesta: titular 64 px, apoyo 28 px, antetítulo y botón 24 px, aviso de IA 18 px en 1080 px).
- Validar en el piloto los rasgos De taller y Nativa-HVAC.
- Pulido profesional del logo antes de imprimir en gran formato.
- Diseñar la etiqueta QR propia de Aeris.

## Cambios en la v1.2

Versión del 13/10/2026 respecto a la especificación v1.1 del 06/10/2026.

### Color

- Se mantienen los cuatro colores de la v1.1: `brand-cian` #0284C7, `brand-naranja` #F97316, `carbon` #1E293B y `hielo` #F8FAFC.
- Nuevos colores funcionales: `azul-profundo` #0369A1 (enlaces y botones), `gris-pizarra` #475569 (texto secundario) y `cian-claro` #38BDF8 (solo sobre oscuro).
- `blanco` #FFFFFF como fondo de papel. `carbon` es el único oscuro.
- `brand-naranja` deja de poder usarse como texto o estado; la severidad «Leve» va en `estado-info` (aprobado el 13/10/2026).
- En tema oscuro, las tarjetas usan `surface-raised` (#273449), un tono de interfaz que no es color de marca (aprobado el 13/10/2026).
- Nuevos tokens de interfaz con dos temas (`surface`, `ink`, `link`, `action`, `focus-ring`) y colores de estado (`estado-*`), con contraste comprobado.

### Logo

- Kit vectorizado con los colores exactos: A horizontal, B horizontal oscuro, negativo transparente, icono C claro e icono D oscuro.
- Los iconos C y D comparten lienzo cuadrado, esquina y símbolo.
- «HVAC» en `cian-claro` en las versiones oscuras.
- Nuevas reglas, aprobadas el 13/10/2026: área de seguridad igual a la altura de «HVAC» y tamaños mínimos de 120 px (horizontal) y 32 px (icono).
- Aprobado para web, redes, PWA y PDF. Para impresión de gran formato, pendiente de un pulido profesional.

### Tipografía

- Títulos en Montserrat (700 y 600), incluido el título de pantalla de la PWA (aprobado el 13/10/2026). Texto, datos y contenido de la PWA en Inter.
- Corrección: la v1.1 atribuía el wordmark a Inter; el logo está dibujado con una geométrica tipo Montserrat y ahora es un trazado vectorial.

### Documentos

- Nueva plantilla del Informe de intervención, con los ajustes sobre la referencia descritos en «Informe: ajustes sobre la referencia».

### Pendiente

- Pulido profesional del logo antes de imprimir en gran formato.

## Informe: ajustes sobre la referencia

El componente `InformeIntervencion` parte del informe de referencia OT-0042 (dos páginas A4) y conserva su estructura: cabecera, cifras, resumen de incidencias, datos generales, checklist por secciones con resultado y decisión, mediciones, materiales, observaciones y firma.

### Marca

| Referencia | Aeris v1.2 |
| --- | --- |
| Marca y nombre de otro producto en cabecera y pie | Logo A en la portada e icono C en las páginas siguientes |
| Cabecera en banda oscura a todo el ancho | Cabecera sobre `blanco` con línea `brand-cian`: se imprime limpia y gasta menos tinta |
| «Informe de servicio técnico HVAC» | «Informe de intervención», como fija el Documento Maestro |
| Etiqueta «PROVISIONAL» sin explicación | «Provisional · pendiente de aprobación» con `estado-aviso`; «Definitivo» al aprobar |
| Una sola familia tipográfica | Montserrat en títulos, Inter en datos con cifras tabulares |
| Colores de severidad propios | Tokens `estado-*`: Alta `alerta`, Media `aviso`, Leve `info`, OK `ok`, No aplica `neutro` |
| «1 h 45 min» | «1,75 h» (horas decimales, según el Maestro) |
| «firma manuscrita digital» | «firma del cliente en el móvil» y «firma electrónica simple acompañada de evidencias» |

### Contenido que faltaba según el Documento Maestro

- Cliente e instalación en los datos generales.
- Certificado de gases del técnico.
- Estado del equipo a la llegada.
- Motivo de cada medición «No medido».
- Bloque de refrigerante.
- Tres fotos (antes, durante y después) con fecha y hora.
- Próxima acción propuesta.
- Cargo del firmante, técnico que recoge la firma y huella del parte.
- Alerta de riesgo comunicado al titular, con fecha.

Con este contenido el ejemplo ocupa tres páginas A4. La firma va siempre en la última.

### Incoherencias de la referencia corregidas en el ejemplo

- **Puntos revisados «2/8»** cuando el checklist marca 7 de 8. En el ejemplo, 8/8.
- **Una incidencia Alta «Pendiente de resolver» y un punto «Sin marcar»** en un parte ya enviado. El Maestro exige el checklist completo y las incidencias Altas resueltas para enviar. En el ejemplo, «Señalización» pasa a Leve con su detalle y «Extintor» a «No aplica» con motivo.
- **Cronología imposible:** el fin es a las 11:30, pero el informe se genera a las 11:00 y la firma y las decisiones van a las 09:30, la misma hora de inicio. En el ejemplo, las decisiones son a las 10:40 y 10:55, la firma a las 11:28 y la generación a las 11:32, al enviar el parte.
- **Pausa con texto roto:** «Espera de repuesto &lt;x&gt; & más». Es un fallo de escape de caracteres al generar el PDF; revísalo en el generador. En el ejemplo, «Espera de repuesto · 09:50 a 10:05 (15 min)».
- **Observaciones de relleno** (la misma frase repetida). En el ejemplo, una observación técnica real.
- **Generado por el Gerente** en un informe provisional. Lo genera el sistema al enviar el parte el técnico.

## Plantilla del informe de intervención

Plantilla del informe de intervención en PDF (A4; las páginas que haga falta, con la firma siempre al final): es lo que recibe el cliente y lo que se presenta ante una inspección o una reclamación.

**Lo que aporta la plataforma:** los datos de la OT (cliente, instalación, equipo, técnico con su certificado de gases, horas, pausas, estado a la llegada), el checklist con resultado, detalle y decisiones, las mediciones con rango o motivo de «No medido», el bloque de refrigerante, tres fotos con fecha y hora, materiales, observaciones técnicas, próxima acción propuesta, firma con evidencias y el pie con fecha de generación y página.

**Estructura, en este orden**

1. Cabecera: logo A, «Informe de intervención», número de OT y estado del informe. Línea inferior en `brand-cian`.
2. Título del equipo en Montserrat 700 (`--font-titulos`) y subtítulo con tipo de OT, cliente e instalación.
3. Cuatro cifras: tiempo efectivo en horas decimales, puntos revisados, incidencias y mediciones tomadas.
4. Resumen de incidencias en una frase.
5. Alerta de riesgo comunicado al titular, si la hay, con el texto fijo «Riesgo comunicado al titular», fecha y quién lo comunica.
6. Datos generales, checklist por secciones, mediciones, refrigerante, evidencias fotográficas, materiales y observaciones, próxima acción propuesta y firma del cliente.

**Reglas**

- Fondo `blanco` siempre, también si la plataforma está en tema oscuro (D5).
- Títulos en Montserrat; todo lo demás en Inter, con cifras tabulares (T1–T3).
- Resultados con `Etiqueta`: OK, Incidencia Leve, Incidencia Media, Incidencia Alta, No aplica, No medido.
- Estado del informe en la cabecera: «Provisional · pendiente de aprobación» (`estado-aviso`) hasta que el Gerente aprueba; después, «Definitivo» (`estado-ok`) con la fecha de aprobación.
- Cada incidencia Alta muestra su decisión, con quién y cuándo: correctiva creada (con número de OT) o justificada con riesgo comunicado al titular.
- «No medido» siempre con motivo.
- Firma: firmante con nombre y cargo, fecha y hora, quién recoge la firma y huella del parte. El texto dice «firma del cliente en el móvil» o «firma electrónica simple», nunca «firma digital» ni nada que prometa validez legal.
- Ningún texto afirma cumplimiento legal ni normativo.
- Fechas en formato 07/10/2026 y horas en 24 h; decimales con coma.
