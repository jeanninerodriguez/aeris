# E0 · Compatibilidad de Python 3.14

Comprobación hecha el 26/10/2026 en un entorno virtual temporal fuera del repositorio, con
Python 3.14.4 (Linux, x86_64), instalando la última versión publicada de cada librería.

| Librería | Versión probada | Prueba realizada | Veredicto |
|---|---|---|---|
| FastAPI | 0.162.0 (Starlette 1.10.0) | Importa, crea la app y genera el OpenAPI | Compatible |
| SQLAlchemy 2 | 2.1.6 | Importa, motor SQLite en memoria, `select 1` | Compatible |
| psycopg 3 | 3.3.6 (`psycopg-binary`) | Importa; implementación binaria cargada (`binary`) | Compatible |
| Pydantic v2 | 2.14.1 (pydantic-core 2.50.1) | Importa y valida un modelo en un endpoint | Compatible |
| Alembic | 1.20.1 | Importa | Compatible |
| WeasyPrint | 70.0 | Genera un PDF válido (`%PDF-1.7`) desde HTML | Compatible |

Todas se instalaron con ruedas, sin compilar nada.

## Veredicto

Ninguna librería falla: **se fija Python 3.14** en `.python-version`.

## Notas

- **WeasyPrint** necesita librerías del sistema (Pango, y con ellas Cairo/HarfBuzz/fontconfig). En
  esta máquina ya estaban y el PDF se generó. En la imagen Docker de la API habrá que instalarlas
  (T04/T11) y en CI también. No se ha instalado nada del sistema.
- **No verificado:** `starlette.testclient` (usado por los tests de FastAPI) pidió un paquete
  `httpx2` en lugar de `httpx`. No se instaló porque no está en el stack aprobado y su origen
  no está confirmado. Hay que aclararlo en T04 al montar los tests (fijar versiones de Starlette y
  FastAPI compatibles con `httpx`, que sí está en el stack), no es un problema de 3.14.
- **SQLAlchemy** salió en la 2.1.x, no 2.0.x. Conviene fijar el rango exacto en T04.
- Las versiones se fijarán con `uv` en T04 (aún no instalado en esta máquina). No se probaron
  `testcontainers`, `factory_boy` ni `pytest`: quedan para T04/T05.
