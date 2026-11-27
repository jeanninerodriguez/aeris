// Fondo decorativo de píxeles de la pantalla de acceso (referencias en docs/design/login).
// Solo usa tokens. `cian-claro` sobre fondo claro es una excepción decorativa al Manual de marca
// aprobada por la fundadora; `link` y `action` quedan reservados a lo interactivo.

// Mapa fijo de 16 × 16: cada letra es un cuadrado y «.» es un hueco. Denso abajo a la derecha.
const PIXEL_MAP = [
  "...........l...c",
  "................",
  ".............l..",
  "............c..f",
  "......g.........",
  ".........f..c.l.",
  "..........l..f.c",
  "......l.c..c.C.l",
  ".......g.f..F.f.",
  "....l...l.C.f..C",
  ".....c.l..lG..FC",
  "..f....l.lFl.FlF",
  "......g.cl.lClFG",
  "...c.c.f.lClFFCF",
  ".....f.l.F.ClFlF",
  "l.c.f.g.FCFFFllF",
] as const;

const PITCH = 20;
const SQUARE = 17;
const VIEW_SIZE = PIXEL_MAP.length * PITCH - (PITCH - SQUARE);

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

// Cada grupo se atenúa por separado en el tema oscuro (globals.css). Los pálidos no se atenúan.
const GROUPS = [
  { letters: "FfCc", className: "login-backdrop-accent" },
  { letters: "Gg", className: "login-backdrop-neutral" },
  { letters: "l", className: undefined },
] as const;

const PIXELS = PIXEL_MAP.flatMap((line, row) =>
  Array.from(line, (letter, column) => ({ letter, x: column * PITCH, y: row * PITCH })),
);

const pixelsOf = (letters: string) => PIXELS.filter((pixel) => letters.includes(pixel.letter));

// Por debajo de 1024 px ocupa solo el alto que sobra bajo el contenido (si no sobra, se recorta o
// desaparece). Desde 1024 px va abajo a la derecha, con un ancho que no alcanza la columna central
// de 25 rem y deja 1,5 rem de separación. En los dos casos no puede quedar detrás del contenido.
const ZONE_CLASS = [
  "login-backdrop pointer-events-none relative min-h-0 flex-1 overflow-hidden",
  "lg:absolute lg:right-0 lg:bottom-0 lg:aspect-square lg:w-[min(25rem,calc(50%-14rem))]",
].join(" ");

export function LoginBackdrop() {
  return (
    <div data-testid="login-backdrop" aria-hidden="true" className={ZONE_CLASS}>
      <svg
        viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
        preserveAspectRatio="xMaxYMax meet"
        aria-hidden="true"
        focusable="false"
        className="absolute right-0 bottom-0 size-50 md:size-65 lg:size-full"
      >
        {GROUPS.map((group) => (
          <g key={group.letters} className={group.className}>
            {pixelsOf(group.letters).map(({ letter, x, y }) => (
              <rect
                key={`${x}-${y}`}
                x={x}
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
  );
}
