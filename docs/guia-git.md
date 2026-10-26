# Aeris · Guía de Git

Versión 1.0 · 21/10/2026. De menos a más: la parte 1 se hace una vez; la 2 y la 3, cada día; la 4
desde E1; la 5 al cerrar cada etapa; la 6 al cerrar E0.

## 1. Preparar Git (una sola vez)

En una terminal abierta en la carpeta `aeris/`:

| Comando | Qué hace |
|---|---|
| `git --version` | Comprueba que Git está instalado (si no, git-scm.com). |
| `git config --global user.name "Jeannine Rodríguez"` | Quién firma cada cambio. `--global`: vale para todos tus proyectos. |
| `git config --global user.email "jeannine.rodriguez@gmail.com"` | Email de quien firma. |
| `git config --global init.defaultBranch main` | La rama principal se llama `main`. |
| `git config --global core.autocrlf input` | Solo en Windows: guarda los fines de línea en formato Linux (LF), como pide el `.editorconfig`. |
| `git init` | Convierte la carpeta en repositorio. Crea `.git`, donde vive el historial. No la toques. |

Antes del primer commit, crea `.gitignore` en la raíz:

```
.env
.env.*
node_modules/
.next/
__pycache__/
.venv/
*.pyc
.DS_Store
```

Lo que aparece ahí nunca se guarda en Git. Lo clave es `.env`: contraseñas y claves jamás entran en
el historial.

```bash
git status
git add .
git commit -m "chore: configuración inicial del proyecto"
```

- `git status`: qué ha cambiado y qué está preparado. Úsalo siempre antes de cualquier otro comando.
- `git add .`: prepara todos los cambios.
- `git commit -m "..."`: guarda una «foto» del proyecto con un mensaje.

## 2. Cada día: el ciclo básico

Al terminar cada tarea de un agente:

| Comando | Qué hace |
|---|---|
| `git status` | Qué ha tocado el agente. |
| `git diff` | Cambios línea a línea (rojo, quitado; verde, añadido). Sal con `q`. Mira si tocó archivos inesperados. |
| `git add .` | Prepara los cambios. |
| `git commit -m "feat: ..."` | Guarda la foto. |
| `git log --oneline` | Historial resumido: un commit por línea, con su código. |

Prefijos del mensaje (Conventional Commits): `feat:` funcionalidad nueva · `fix:` corrección ·
`docs:` documentación · `test:` pruebas · `chore:` configuración o mantenimiento · `refactor:`
cambio interno · `security:` seguridad.

Regla: un commit por cada tarea que funcione. Mejor muchos pequeños que uno enorme.

## 3. Deshacer

| Situación | Comando | Qué hace |
|---|---|---|
| Un archivo estropeado, sin commit | `git restore ruta/del/archivo` | Lo deja como en el último commit. |
| Descartar todo desde el último commit | `git restore .` | Vuelve los archivos modificados al último commit (no borra archivos nuevos). |
| Anular un commit ya hecho | `git revert <código>` | Crea un commit que lo deshace, sin borrar historial. El código sale de `git log --oneline`. |

## 4. Ramas (desde E1)

Una rama es una línea de trabajo aparte: experimentas sin tocar `main`, que siempre debe funcionar.

| Comando | Qué hace |
|---|---|
| `git switch -c feat/login` | Crea la rama y te mueve a ella. |
| `git branch` | Lista las ramas; `*` marca en la que estás. |
| `git switch main` y `git merge feat/login` | Vuelves a `main` e incorporas la rama cuando funciona. |
| `git branch -d feat/login` | Borra la rama ya incorporada. |
| `git switch main` y `git branch -D feat/login` | Descarta una rama que salió mal, sin incorporarla. |

## 5. Etiquetas (al cerrar cada etapa)

| Comando | Qué hace |
|---|---|
| `git tag e0-cerrada` | Marca el commit actual como cierre de E0. |
| `git tag` | Lista las etiquetas. |

## 6. GitHub (al cerrar E0, 9/11)

| Comando | Qué hace |
|---|---|
| `git remote add origin https://github.com/TU_USUARIO/aeris.git` | Conecta el repositorio local con GitHub. |
| `git push -u origin main` | Sube `main` y recuerda la conexión. |
| `git push --tags` | Sube las etiquetas. |
| `git push` | Desde entonces, después de cada commit. |

## 7. Reglas de seguridad

1. `git status` antes de todo. Si no sabes en qué estado estás, no ejecutes nada más.
2. Nunca guardes claves en un commit. Si se cuela un `.env`, para antes de subir nada a GitHub.
3. Desconfía de cualquier comando con `--force` o `reset --hard`: pueden borrar trabajo sin vuelta
   atrás. Si un agente propone uno, consúltalo antes.
