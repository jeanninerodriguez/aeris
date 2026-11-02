"""Un caso: genera el PDF `repeats` veces en este proceso y emite una línea JSON con las medidas.

Uso: python src/generate.py <fotos>. Se lanza en un proceso aparte por caso, para que la memoria
máxima de uno no contamine la del siguiente.
"""

import json
import resource
import sys

import config
import render


def main() -> None:
    n = int(sys.argv[1])
    pdf_path = config.OUT_DIR / f"informe-{n:02d}-fotos.pdf"
    runs = [render.build_pdf(n, pdf_path) for _ in range(config.REPEATS)]
    fonts = render.embedded_fonts(pdf_path)
    warm = [r["total_s"] for r in runs[1:]] or [runs[0]["total_s"]]
    result = {
        "photos": n,
        "pages": runs[-1]["pages"],
        "size_kb": round(runs[-1]["size_bytes"] / 1024),
        "cold_s": round(runs[0]["total_s"], 2),
        "warm_s": round(min(warm), 2),
        "layout_s": round(runs[-1]["layout_s"], 2),
        "write_s": round(runs[-1]["write_s"], 2),
        "jinja_s": round(runs[-1]["jinja_s"], 3),
        "maxrss_mb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024),
        "fonts": [{"name": name, "embedded": emb} for name, emb in fonts],
    }
    print(json.dumps(result))


if __name__ == "__main__":
    main()
