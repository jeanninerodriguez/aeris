# ADR 0005 · Almacenamiento S3 local de desarrollo

- **Estado:** aceptada
- **Fecha:** 2026-10-26

## Contexto

CLAUDE.md prevé MinIO en local para el almacenamiento compatible con S3 (fotos con URL firmada y
PDF). El 26/10/2026 la imagen oficial de MinIO no se puede descargar: `minio/minio` en Docker Hub
responde «pull access denied» y `quay.io/minio/minio` devuelve `no such manifest` o `401` incluso
con tags antiguos `RELEASE.*`. No se usan imágenes de terceros sin procedencia clara.

## Decisión

- En desarrollo local se usa **Garage** (Deuxfleurs, licencia AGPL) con la imagen oficial
  `dxflrs/garage`, tag fijo `v2.5.0` (nunca `latest`).
- Es **solo para desarrollo local**. El almacenamiento de producción y staging se elige en T15
  (hosting, región UE) y se registrará en el ADR 0006.
- El código de la aplicación habla S3 estándar con URLs firmadas SigV4; no depende de Garage.
- Un script idempotente (`infra/scripts/init-storage.sh`) crea el layout, el bucket privado
  `aeris-dev`, una clave de desarrollo y la configuración CORS.

## Alternativas descartadas

- MinIO oficial: imagen no descargable el 26/10/2026.
- MinIO compilado desde el código fuente: más mantenimiento (imagen propia) sin ventaja clara.
- SeaweedFS: configuración más compleja (master, volume, filer) y menor cobertura de S3.
- Forks o imágenes reempaquetadas de MinIO: procedencia y licencia sin revisar.

## Consecuencias

- Verificado con Garage v2.5.0: subida y descarga con URL firmada (PUT y GET), rechazo de URL
  caducada, de ruta alterada y de secreto erróneo, y CORS desde `http://localhost:3000`.
- Garage no tiene consola web (hay API de administración en `127.0.0.1:3903` y CLI).
- Diferencia a tener en cuenta: Garage compara las cabeceras de CORS **sin ignorar mayúsculas**;
  las reglas se escriben en minúsculas (`content-type`), que es como las envía el navegador.
- Los comportamientos pueden diferir del almacenamiento de producción: T12 y T16 deben repetir la
  prueba de URL firmada y CORS contra el elegido en T15.
- Hay que actualizar las menciones a MinIO de CLAUDE.md (decisión de la fundadora).
