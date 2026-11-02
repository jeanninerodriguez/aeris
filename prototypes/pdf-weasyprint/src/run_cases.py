"""Prototipo 3: genera los casos de fotos y muestra la tabla de resultados."""

import json
import socket
import subprocess
import sys
import time
from pathlib import Path

import config
import data
from fetcher import LocalOnlyFetcher
from weasyprint.urls import FatalURLFetchingError


def check_fetcher() -> bool:
    """El url_fetcher debe rechazar red, data:, rutas ajenas y escapes con «..»."""
    fetcher = LocalOnlyFetcher(config.ROOT)
    blocked = [
        "http://example.com/x.png",
        "https://example.com/x.png",
        "ftp://example.com/x",
        "data:text/plain;base64,QQ==",
        "file:///etc/passwd",
        (config.ROOT / "fonts" / ".." / ".." / "etc" / "passwd").as_uri(),
        "file://example.com/etc/passwd",
    ]
    ok = True
    for url in blocked:
        try:
            fetcher.fetch(url)
            print(f"  FALLO: se permitió {url}")
            ok = False
        except FatalURLFetchingError:
            pass
    fetcher.fetch((config.ROOT / "assets" / "labels.es.json").as_uri())  # permitido
    print(f"url_fetcher: {len(blocked)} recursos externos rechazados, archivo local permitido"
          if ok else "url_fetcher: ERROR")
    return ok


def check_network() -> None:
    try:
        socket.create_connection(("1.1.1.1", 443), timeout=2).close()
        print("Red: HAY salida a Internet desde el contenedor (se esperaba --network none)")
    except OSError:
        print("Red: sin salida a Internet (correcto con --network none)")


def main() -> int:
    config.OUT_DIR.mkdir(parents=True, exist_ok=True)
    check_network()
    if not check_fetcher():
        return 1

    t0 = time.perf_counter()
    paths = data.ensure_photos(config.OUT_DIR, max(config.PHOTO_COUNTS), config.PHOTO_LONG_SIDE,
                               config.PHOTO_TARGET_KB)
    sizes = [p.stat().st_size / 1024 for p in paths]
    if sizes:
        print(f"Fotos de prueba: {len(paths)} en {time.perf_counter() - t0:.1f} s; "
              f"{min(sizes):.0f}–{max(sizes):.0f} KB (media {sum(sizes) / len(sizes):.0f} KB)")

    results = []
    for n in config.PHOTO_COUNTS:
        print(f"Caso {n} fotos…", flush=True)
        proc = subprocess.run([sys.executable, str(Path(__file__).parent / "generate.py"), str(n)],
                              capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            print(proc.stderr[-2000:])
            return proc.returncode
        results.append(json.loads(proc.stdout.strip().splitlines()[-1]))

    lines = [
        f"| Fotos | Páginas | PDF (KB) | 1.ª vez (s) | Repetida (s) | Maquetación (s) | Escritura (s) "
        f"| Memoria máx. (MB) | Fuentes embebidas |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for r in results:
        emb = sum(f["embedded"] for f in r["fonts"])
        lines.append(f"| {r['photos']} | {r['pages']} | {r['size_kb']} | {r['cold_s']} | {r['warm_s']} "
                     f"| {r['layout_s']} | {r['write_s']} | {r['maxrss_mb']} | {emb}/{len(r['fonts'])} |")
    table = "\n".join(lines)
    print("\n" + table)
    for r in results:
        print(f"  {r['photos']} fotos → fuentes: " + ", ".join(
            f"{f['name']}{'' if f['embedded'] else ' (NO embebida)'}" for f in r["fonts"]))
    target = next((r for r in results if r["photos"] == config.TARGET_TEST_PHOTOS), None)
    if target:
        verdict = "CUMPLE" if target["cold_s"] < config.TARGET_SECONDS else "NO CUMPLE"
        print(f"\nObjetivo {config.TARGET_TEST_PHOTOS} fotos < {config.TARGET_SECONDS:.0f} s "
              f"(1.ª vez, {target['cold_s']} s): {verdict}")
    (config.OUT_DIR / "results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    (config.OUT_DIR / "results.md").write_text(table + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
