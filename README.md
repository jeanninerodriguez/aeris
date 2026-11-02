# Aeris

SaaS multiempresa para pymes de mantenimiento HVAC en España (3–20 técnicos): una intervención
completa, desde la oficina hasta el móvil del técnico, con su Informe de intervención en PDF. Dos
caras sobre la misma base de código: PWA móvil del técnico (funciona sin cobertura) y panel web del
gerente.

Estado: etapa E0 (fundaciones y prototipos de riesgo). El plan está en
[`docs/plan-desarrollo.md`](docs/plan-desarrollo.md). **Solo datos ficticios o propios** hasta la
revisión RGPD.

## Estructura

| Ruta | Contenido |
|---|---|
| [`apps/api`](apps/api/README.md) | API en FastAPI (Python, uv) |
| [`apps/web`](apps/web/README.md) | PWA del técnico y panel del gerente (Next.js) |
| [`apps/site`](apps/site/README.md) | Web comercial (proyecto aparte; solo la carpeta reservada) |
| [`packages/tokens`](packages/tokens/README.md) | Colores y tipografías del Manual de marca |
| [`packages/api-client`](packages/api-client/README.md) | Cliente generado desde el OpenAPI (no se edita a mano) |
| [`infra`](infra/README.md) | Docker Compose local: PostgreSQL y Garage (S3) |
| [`prototypes`](prototypes/README.md) | Prototipos desechables de E0; se borran al cerrarla |
| [`docs`](docs) | Plan, decisiones de arquitectura (`docs/adr`) y documentos de referencia |

## Primeros pasos

Requisitos: Node 24 con pnpm, Python 3.14 con uv y Docker. Desde la raíz:

```bash
cp -n .env.example .env                                      # valores ficticios; .env no se sube a Git
docker compose --env-file .env -f infra/docker-compose.yml up -d
infra/scripts/init-storage.sh                                # bucket y CORS de Garage (primera vez)
pnpm install
```

Después, API y web según su README. Los comandos de uso diario están en la sección 6 de
[`CLAUDE.md`](CLAUDE.md), que también recoge las reglas de arquitectura y de trabajo del proyecto.
