// Fondo decorativo de píxeles de la pantalla de acceso (referencias en docs/design/login).
// Solo usa tokens. `cian-claro` sobre fondo claro es una excepción decorativa al Manual de marca
// aprobada por la fundadora; `link` y `action` quedan reservados a lo interactivo.

// Mapa fijo de 8 × 64 de la franja derecha: cada letra es un cuadrado y «.» es un hueco. Denso en el
// borde exterior (última columna) y disperso hacia dentro, con densidad pareja en vertical porque en
// pantallas bajas solo se ve un tramo. La franja izquierda es su reflejo.
const PIXEL_MAP = [
  "...l.g.G", ".....fF.", "..g.l.CC", ".....c.G",
  ".c..c.FF", ".......F", "...l.CFf", "....c.cF",
  "...ll..F", "l.....fC", ".....gFF", ".l.....f",
  ".....cfF", "..l.l.F.", ".....Ccf", "...lccFF",
  "....f.lF", "...c...F", ".l...lFC", "....lllC",
  "......cF", ".....cf.", ".......G", "..cclf.l",
  "...clc.F", ".....ffC", ".l....FF", "..c.g...",
  "....c.cf", "..cc.fCF", "c....CcF", ".....lGF",
  "..c...cC", ".l...lf.", "......FF", "......FC",
  "...lgfCf", ".......F", "....gf.F", "...llf.F",
  ".....lfl", "....l.Gc", "..l..gff", "...gcc.G",
  "...l..fc", "......ff", "l...cc.F", ".l....C.",
  "..lgf.FC", "....cfFF", "......FF", ".....fCF",
  ".....c..", "....c..c", ".c.c.c.l", "......Gf",
  ".l...lfF", "...lcf.l", "..l.lllF", "......fG",
  "....cgCf", ".....f.F", "l.....fc", "..ll..C.",
] as const;

const COLUMNS = PIXEL_MAP[0].length;
const PITCH = 20;
const SQUARE = 17;
const extent = (cells: number) => cells * PITCH - (PITCH - SQUARE);
const VIEW_BOX = `0 0 ${extent(COLUMNS)} ${extent(PIXEL_MAP.length)}`;

type Tone = { fill: string; opacity: number };

const TONES: Record<string, Tone> = {
  F: { fill: "fill-brand-cian", opacity: 1 },
  f: { fill: "fill-brand-cian", opacity: 0.6 },
  C: { fill: "fill-cian-claro", opacity: 1 },
  c: { fill: "fill-cian-claro", opacity: 0.6 },
  G: { fill: "fill-ink-muted", opacity: 0.85 },
  g: { fill: "fill-ink-muted", opacity: 0.5 },
  l: { fill: "fill-line", opacity: 1 },
};

// Cada grupo se atenúa por separado en el tema oscuro (globals.css).
const GROUPS = [
  { letters: "FfCc", className: "login-backdrop-accent" },
  { letters: "Gg", className: "login-backdrop-neutral" },
  { letters: "l", className: "login-backdrop-pale" },
] as const;

const PIXELS = PIXEL_MAP.flatMap((line, row) =>
  Array.from(line, (letter, column) => ({ letter, column, y: row * PITCH })),
);

const pixelsOf = (letters: string) => PIXELS.filter((pixel) => letters.includes(pixel.letter));

// Cada franja ocupa como mucho el hueco libre junto a la tarjeta: media pantalla menos media tarjeta
// (12,5 rem) y 1,5 rem de separación, descontando las áreas seguras (que desplazan la franja y pueden
// descentrar la tarjeta). Sin hueco mide 0. El tope de 10 rem evita cuadrados enormes en pantallas
// anchas. Al ser absolutas y recortadas no tapan la tarjeta ni provocan scroll.
const ZONE_CLASS = [
  "login-backdrop pointer-events-none absolute inset-y-0 overflow-hidden",
  "w-[min(10rem,max(0px,calc(50%-14rem-env(safe-area-inset-left)-env(safe-area-inset-right))))]",
].join(" ");

// El dibujo se ancla al borde exterior y llena todo el alto («slice»): si hay que recortar, se pierde
// el lado interior, el disperso.
const SIDES = [
  { side: "left", position: "left-[env(safe-area-inset-left)]", anchor: "xMinYMid slice" },
  { side: "right", position: "right-[env(safe-area-inset-right)]", anchor: "xMaxYMid slice" },
] as const;

export function LoginBackdrop() {
  return (
    <>
      {SIDES.map(({ side, position, anchor }) => (
        <div
          key={side}
          data-testid="login-backdrop"
          data-side={side}
          aria-hidden="true"
          className={`${ZONE_CLASS} ${position}`}
        >
          <svg
            viewBox={VIEW_BOX}
            preserveAspectRatio={anchor}
            aria-hidden="true"
            focusable="false"
            className="absolute inset-0 size-full"
          >
            {GROUPS.map((group) => (
              <g key={group.letters} className={group.className}>
                {pixelsOf(group.letters).map(({ letter, column, y }) => (
                  <rect
                    key={`${column}-${y}`}
                    x={(side === "left" ? COLUMNS - 1 - column : column) * PITCH}
                    y={y}
                    width={SQUARE}
                    height={SQUARE}
                    className={TONES[letter]!.fill}
                    fillOpacity={TONES[letter]!.opacity}
                  />
                ))}
              </g>
            ))}
          </svg>
        </div>
      ))}
    </>
  );
}
