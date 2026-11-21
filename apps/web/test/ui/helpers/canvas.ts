import { fireEvent } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom no dibuja: se simulan getContext, toBlob, el tamaño en pantalla y la captura del puntero.
// Todo lo que se toca de los prototipos se restaura en afterEach.

export const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const MAX_BYTES = 200 * 1024; // 204 800: el límite del servidor, ya decodificado

export function pngBytes(size = 64): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set(PNG_MAGIC);
  for (let i = PNG_MAGIC.length; i < size; i += 1) bytes[i] = (i * 7) % 251;
  return bytes;
}

export function makeCtx() {
  return {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    scale: vi.fn(),
    setTransform: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    strokeStyle: "",
    fillStyle: "",
  };
}

export type CanvasEnv = {
  ctx: ReturnType<typeof makeCtx>;
  toBlob: ReturnType<typeof vi.fn>;
  setCapture: ReturnType<typeof vi.fn>;
  // Lo que devolverá canvas.toBlob (por defecto un PNG pequeño). null = el navegador no pudo.
  blobResult: { current: Blob | null };
};

const restorers: Array<() => void> = [];
afterEach(() => {
  while (restorers.length) restorers.pop()!();
});

function define(target: object, name: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  restorers.push(() => {
    if (previous) Object.defineProperty(target, name, previous);
    else delete (target as Record<string, unknown>)[name];
  });
}

export function installCanvas(
  options: { dpr?: number; rect?: { left: number; top: number; width: number; height: number } } = {},
): CanvasEnv {
  const { dpr = 1, rect = { left: 0, top: 0, width: 300, height: 150 } } = options;
  const ctx = makeCtx();
  const blobResult: { current: Blob | null } = {
    current: new Blob([pngBytes()], { type: "image/png" }),
  };
  const toBlob = vi.fn((callback: BlobCallback) => callback(blobResult.current));
  const setCapture = vi.fn();

  define(HTMLCanvasElement.prototype, "getContext", vi.fn(() => ctx));
  define(HTMLCanvasElement.prototype, "toBlob", toBlob);
  define(HTMLElement.prototype, "getBoundingClientRect", () => ({
    ...rect,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    x: rect.left,
    y: rect.top,
    toJSON: () => ({}),
  }));
  define(Element.prototype, "setPointerCapture", setCapture);
  define(Element.prototype, "releasePointerCapture", vi.fn());
  define(Element.prototype, "hasPointerCapture", vi.fn(() => true));
  vi.stubGlobal("devicePixelRatio", dpr);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  return { ctx, toBlob, setCapture, blobResult };
}

type Point = [number, number];

// Un trazo con el dedo: down, varios move y up.
export function drawStroke(canvas: Element, points: Point[] = [[10, 10], [40, 30], [80, 20]], pointerId = 1) {
  const [first, ...rest] = points;
  const init = (p: Point) => ({ pointerId, pointerType: "touch", clientX: p[0], clientY: p[1], isPrimary: true });
  fireEvent.pointerDown(canvas, init(first!));
  for (const p of rest) fireEvent.pointerMove(canvas, init(p));
  fireEvent.pointerUp(canvas, init(rest.at(-1) ?? first!));
}
