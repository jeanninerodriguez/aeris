"""Datos ficticios del informe y generación de imágenes de prueba (nada real)."""

import hashlib
import io
import os
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

# Texto con caracteres especiales a propósito: debe salir escapado, nunca interpretarse como HTML.
CUSTOMER = {
    "name": "Clima & Frío <Oviedo> S.L. (ficticia)",
    "tax_id": "B00000000",
    "contact": "Persona Ficticia · 600 000 000",
}
INSTALLATION = {"address": "Calle Inventada 1, 33000 Oviedo (dirección ficticia)"}
EQUIPMENT = {
    "model": "Marca Ficticia XR-400",
    "serial": "SN-0000-FICT",
    "gas": "R-32 · 2,4 kg · circuito 1",
}
HEADER = {
    "wo_number": "OT-2026-0001",
    "date": "02/11/2026",
    "technician": "Técnico Ficticio",
    "signed_by": "Persona Ficticia",
    "signed_at": "02/11/2026 11:42 (Europe/Madrid)",
}
# Texto ficticio: no es el hash de ningún parte real.
PART_HASH = hashlib.sha256(b"parte-ficticio-del-prototipo-pdf").hexdigest()

MEASUREMENTS = [
    ("Presión de aspiración", "9,8", "bar", "9,0 – 11,0", "ok"),
    ("Presión de descarga", "24,1", "bar", "22,0 – 26,0", "ok"),
    ("Temperatura de impulsión", "13,2", "°C", "12 – 15", "ok"),
    ("Temperatura de retorno", "25,6", "°C", "22 – 27", "ok"),
    ("Sobrecalentamiento", "11,5", "K", "5 – 8", "alert"),
    ("Subenfriamiento", "4,1", "K", "4 – 8", "ok"),
    ("Tensión de alimentación", "231", "V", "207 – 253", "ok"),
    ("Intensidad compresor", "7,9", "A", "≤ 8,5", "ok"),
    ("Intensidad ventilador interior", "0,6", "A", "≤ 0,8", "ok"),
    ("Intensidad ventilador exterior", "1,4", "A", "≤ 1,2", "warn"),
    ("Temperatura aire exterior", "18,0", "°C", "—", "na"),
    ("Salto térmico impulsión/retorno", "12,4", "°C", "10 – 14", "ok"),
    ("Caudal de condensados", "Normal", "—", "—", "ok"),
    ("Carga de refrigerante adicional", "0,0", "kg", "—", "na"),
]

CHECKLIST = {
    "Unidad interior": [
        ("Limpieza de filtros", "ok"), ("Estado de la batería evaporadora", "ok"),
        ("Bandeja y desagüe de condensados", "ok"), ("Ventilador y rodamientos", "ok"),
        ("Sondas de temperatura", "ok"), ("Fijaciones y vibraciones", "ok"),
        ("Aislamiento de tuberías", "warn"),
    ],
    "Unidad exterior": [
        ("Limpieza de la batería condensadora", "ok"), ("Estado del ventilador", "ok"),
        ("Fijaciones y antivibradores", "ok"), ("Conexiones eléctricas apretadas", "ok"),
        ("Estado del compresor (ruido/vibración)", "ok"), ("Protección contra corrosión", "warn"),
        ("Válvulas de servicio", "ok"),
    ],
    "Circuito frigorífico": [
        ("Control visual de fugas", "ok"), ("Detector de fugas utilizado", "ok"),
        ("Presiones de trabajo", "ok"), ("Sobrecalentamiento y subenfriamiento", "alert"),
        ("Carga de refrigerante", "na"), ("Registro en el libro de gas", "ok"),
    ],
    "Seguridad y cierre": [
        ("Protecciones eléctricas", "ok"), ("Toma de tierra", "ok"),
        ("Funcionamiento del mando", "ok"), ("Arranque y parada correctos", "ok"),
        ("Zona de trabajo recogida", "ok"),
    ],
}

_PARAGRAPHS = [
    "Se accede a la instalación a las 10:05 y se comprueba el estado general de los equipos. La "
    "unidad exterior está en una cubierta ventilada, con espacio de servicio suficiente y sin "
    "obstáculos junto a la batería. Se observa una ligera acumulación de polvo en las aletas, que "
    "se limpia con cepillo y agua a baja presión, sin doblar ninguna aleta. El técnico anota "
    "que el entorno es limpio y que no hay señales de intervenciones recientes de terceros.",
    "Durante el arranque se registran las presiones y temperaturas de trabajo. El "
    "sobrecalentamiento queda por encima del rango de referencia, lo que puede indicar una "
    "ligera falta de carga o una restricción en el circuito; se comunica al responsable y se "
    "propone una revisión específica en la próxima visita. No se manipula refrigerante en esta "
    "intervención, por lo que no se modifica el libro de gas del circuito.",
    "En la unidad interior se sustituyen dos tramos de aislamiento deteriorado en la línea de "
    "aspiración y se limpia la bandeja de condensados, comprobando que el desagüe evacúa con "
    "normalidad. Los filtros se lavan y se vuelven a colocar secos. El ventilador gira sin "
    "holguras y sin ruidos anómalos, y la sonda de retorno marca valores coherentes con la sala.",
    "Se detecta corrosión superficial en el soporte metálico de la unidad exterior. No compromete "
    "la sujeción en este momento, pero se recomienda tratarla y pintarla antes del invierno. El "
    "cliente queda informado del riesgo y de la conveniencia de programar la actuación; se deja "
    "constancia de la fecha y de la persona a la que se comunica la recomendación.",
    "La intensidad del ventilador exterior supera ligeramente la referencia del fabricante. Se "
    "revisan las conexiones, se aprietan los bornes y se comprueba el condensador de marcha, sin "
    "encontrar anomalías visibles. Se recomienda vigilar este valor en la siguiente revisión "
    "preventiva y, si persiste, valorar la sustitución del motor del ventilador.",
    "Al terminar se retiran los residuos y se limpia la zona de trabajo. El equipo queda en marcha "
    "y funcionando con normalidad. Se explica al cliente el resultado de la revisión, las dos "
    "observaciones pendientes y el plan de visitas, y se recoge su conformidad con la "
    "intervención. Texto de prueba: <script>alert('no debe ejecutarse')</script> & \"comillas\".",
]


def observations(paragraph_count: int = 14) -> list[str]:
    """Observaciones largas (≈2 páginas): los párrafos base se repiten con numeración."""
    return [f"{i + 1}. {_PARAGRAPHS[i % len(_PARAGRAPHS)]}" for i in range(paragraph_count)]


def make_signature_png(path: Path) -> None:
    """Firma ficticia: un garabato con transparencia (PNG)."""
    rng = random.Random(7)
    img = Image.new("RGBA", (600, 200), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    x, y, pts = 20, 120, []
    while x < 580:
        x += rng.randint(8, 22)
        y = max(30, min(170, y + rng.randint(-45, 45)))
        pts.append((x, y))
    draw.line([(20, 120), *pts], fill=(30, 41, 59, 255), width=4, joint="curve")
    img.save(path, "PNG", optimize=True)


def make_photo(path: Path, index: int, long_side: int, target_kb: int) -> int:
    """Foto sintética (manchas suaves + figuras + grano) ajustada a ~target_kb. Devuelve los bytes."""
    rng = random.Random(1000 + index)
    portrait = index % 5 == 4
    w, h = (long_side * 3 // 4, long_side) if portrait else (long_side, long_side * 3 // 4)
    low = Image.frombytes("RGB", (24, 18), bytes(rng.randrange(40, 215) for _ in range(24 * 18 * 3)))
    img = low.resize((w, h), Image.Resampling.BICUBIC)
    draw = ImageDraw.Draw(img)
    for _ in range(14):
        x0, y0 = rng.randrange(0, w - 80), rng.randrange(0, h - 80)
        x1, y1 = x0 + rng.randrange(60, w // 3), y0 + rng.randrange(60, h // 3)
        color = tuple(rng.randrange(20, 235) for _ in range(3))
        (draw.ellipse if rng.random() < 0.5 else draw.rectangle)([x0, y0, x1, y1], fill=color)
    img = img.filter(ImageFilter.GaussianBlur(3))
    grain = Image.effect_noise((w, h), 14).convert("RGB")
    img = ImageChops.add(img, grain, scale=1.0, offset=-128)
    # Búsqueda de calidad JPEG para acercarse al tamaño objetivo.
    lo, hi, best = 20, 95, None
    while lo <= hi:
        q = (lo + hi) // 2
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=q, optimize=True)
        if buf.tell() <= target_kb * 1024:
            best, lo = buf.getvalue(), q + 1
        else:
            hi = q - 1
    if best is None:
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=20, optimize=True)
        best = buf.getvalue()
    path.write_bytes(best)
    return len(best)


def ensure_photos(out_dir: Path, count: int, long_side: int, target_kb: int) -> list[Path]:
    photos_dir = out_dir / "photos"
    photos_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for i in range(count):
        p = photos_dir / f"foto-{i + 1:02d}.jpg"
        if not p.exists() or p.stat().st_size == 0:
            make_photo(p, i, long_side, target_kb)
        paths.append(p)
    return paths


def photo_captions(paths: list[Path]) -> list[dict[str, str]]:
    """Pie de cada foto: descripción ficticia y SHA-256 abreviado de la imagen."""
    places = ["Unidad exterior", "Batería condensadora", "Cuadro eléctrico", "Unidad interior",
              "Bandeja de condensados", "Placa de características", "Aislamiento", "Manómetros"]
    return [
        {
            "url": p.resolve().as_uri(),
            "caption": f"{places[i % len(places)]} · {os.path.basename(p)}",
            "sha": hashlib.sha256(p.read_bytes()).hexdigest()[:16],
        }
        for i, p in enumerate(paths)
    ]
