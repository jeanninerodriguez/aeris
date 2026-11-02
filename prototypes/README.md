# prototypes

**Carpeta desechable.** Aquí viven los prototipos técnicos de E0 (sincronización, PDF, etc.) para
despejar riesgos. No es código de producto: no se reutiliza sin revisión.

Al cerrar E0 (T18) esta carpeta se etiqueta en Git y se borra. Solo datos ficticios.

## Prototipos

- [`pwa-offline`](pwa-offline/README.md): PWA offline con Dexie y cola de operaciones idempotente
  (T13), y compresión y subida de fotos con URL firmada a Garage (T12).
- [`pdf-weasyprint`](pdf-weasyprint/README.md): Informe de intervención en PDF con WeasyPrint y 0, 12,
  20 y 40 fotos, en contenedor Docker sin red (T11). Mide tiempo, tamaño, memoria y fuentes embebidas.
