import { act, createEvent, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, test, vi } from "vitest";
import { catalogs, renderIntl } from "./helpers/intl";
import { drawStroke, installCanvas, pngBytes } from "./helpers/canvas";

import { SignaturePad, type SignaturePadHandle } from "@/components/technician/SignaturePad";

// Contrato que fijan estos tests (a implementar en SignaturePad):
//  - <SignaturePad ref onStrokeChange /> pinta un <canvas data-testid="signature-canvas"> y un botón «Borrar».
//  - ref: { exportPng(): Promise<Blob | null>, clear(): void }.
//  - Eventos pointer nativos; coordenadas en píxeles CSS (clientX - rect.left) con el contexto escalado
//    por devicePixelRatio; el trazo cuenta cuando hay al menos un movimiento (un toque suelto no).

const canvasOf = () => screen.getByTestId("signature-canvas") as HTMLCanvasElement;

function renderPad(onStrokeChange = vi.fn()) {
  const ref = createRef<SignaturePadHandle>();
  const view = renderIntl(<SignaturePad ref={ref} onStrokeChange={onStrokeChange} />);
  return { ref, onStrokeChange, ...view };
}

describe("canvas: configuración", () => {
  test("touch-action: none (clase touch-none o estilo en línea)", () => {
    installCanvas();
    renderPad();
    const canvas = canvasOf();
    expect(canvas.style.touchAction === "none" || canvas.className.split(/\s+/).includes("touch-none")).toBe(true);
  });

  test("con devicePixelRatio 2 el bitmap es el doble del tamaño en pantalla y el contexto se escala", () => {
    const env = installCanvas({ dpr: 2, rect: { left: 0, top: 0, width: 300, height: 150 } });
    renderPad();
    expect(canvasOf().width).toBe(600);
    expect(canvasOf().height).toBe(300);
    const transforms = [...env.ctx.scale.mock.calls, ...env.ctx.setTransform.mock.calls].flat();
    expect(transforms).toContain(2);
  });

  test("con devicePixelRatio 3 la escala se limita a 2 (bitmap x2, contexto escalado a 2, nunca a 3)", () => {
    const env = installCanvas({ dpr: 3, rect: { left: 0, top: 0, width: 300, height: 150 } });
    renderPad();
    expect(canvasOf().width).toBe(600);
    expect(canvasOf().height).toBe(300);
    const transforms = [...env.ctx.scale.mock.calls, ...env.ctx.setTransform.mock.calls].flat();
    expect(transforms).toContain(2);
    expect(transforms).not.toContain(3);
  });

  test("con devicePixelRatio 1 el bitmap coincide con el tamaño en pantalla", () => {
    installCanvas({ dpr: 1, rect: { left: 0, top: 0, width: 320, height: 160 } });
    renderPad();
    expect(canvasOf().width).toBe(320);
    expect(canvasOf().height).toBe(160);
  });

  test("tiene nombre accesible y el botón Borrar es táctil", () => {
    installCanvas();
    renderPad();
    expect(canvasOf().getAttribute("aria-label")).toBeTruthy();
    const clear = screen.getByRole("button", { name: /borrar/i });
    expect(clear.className).toMatch(/touch-target|min-h-11/);
    expect(clear.getAttribute("type")).toBe("button");
  });
});

describe("canvas: trazo con eventos pointer", () => {
  test("down + move + up dibuja con coordenadas relativas al canvas", () => {
    const env = installCanvas({ rect: { left: 10, top: 20, width: 300, height: 150 } });
    renderPad();
    drawStroke(canvasOf(), [[40, 50], [70, 80]]);
    expect(env.ctx.beginPath).toHaveBeenCalled();
    expect(env.ctx.moveTo).toHaveBeenCalledWith(30, 30);
    expect(env.ctx.lineTo).toHaveBeenCalledWith(60, 60);
    expect(env.ctx.stroke).toHaveBeenCalled();
  });

  test("captura el puntero al empezar el trazo", () => {
    const env = installCanvas();
    renderPad();
    drawStroke(canvasOf(), [[1, 1], [5, 5]], 7);
    expect(env.setCapture).toHaveBeenCalledWith(7);
  });

  test("un movimiento sin haber pulsado no dibuja ni cuenta como trazo", () => {
    const env = installCanvas();
    const { onStrokeChange } = renderPad();
    fireEvent.pointerMove(canvasOf(), { pointerId: 1, clientX: 20, clientY: 20 });
    expect(env.ctx.lineTo).not.toHaveBeenCalled();
    expect(onStrokeChange).not.toHaveBeenCalledWith(true);
  });

  test("tras soltar, mover el puntero ya no dibuja", () => {
    const env = installCanvas();
    renderPad();
    drawStroke(canvasOf(), [[1, 1], [5, 5]]);
    const calls = env.ctx.lineTo.mock.calls.length;
    fireEvent.pointerMove(canvasOf(), { pointerId: 1, clientX: 90, clientY: 90 });
    expect(env.ctx.lineTo.mock.calls.length).toBe(calls);
  });

  test("pointercancel termina el trazo", () => {
    const env = installCanvas();
    renderPad();
    fireEvent.pointerDown(canvasOf(), { pointerId: 1, clientX: 1, clientY: 1 });
    fireEvent.pointerMove(canvasOf(), { pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerCancel(canvasOf(), { pointerId: 1 });
    const calls = env.ctx.lineTo.mock.calls.length;
    fireEvent.pointerMove(canvasOf(), { pointerId: 1, clientX: 50, clientY: 50 });
    expect(env.ctx.lineTo.mock.calls.length).toBe(calls);
  });

  test("ignora un segundo puntero (la palma) mientras hay un trazo en curso", () => {
    const env = installCanvas();
    renderPad();
    fireEvent.pointerDown(canvasOf(), { pointerId: 1, clientX: 1, clientY: 1 });
    fireEvent.pointerMove(canvasOf(), { pointerId: 2, clientX: 200, clientY: 100 });
    expect(env.ctx.lineTo).not.toHaveBeenCalledWith(200, 100);
  });

  test("onStrokeChange(true) tras un trazo con movimiento", () => {
    installCanvas();
    const { onStrokeChange } = renderPad();
    drawStroke(canvasOf());
    expect(onStrokeChange).toHaveBeenLastCalledWith(true);
  });

  test("un toque suelto (down + up sin mover) no cuenta como firma", () => {
    installCanvas();
    const { onStrokeChange } = renderPad();
    fireEvent.pointerDown(canvasOf(), { pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvasOf(), { pointerId: 1, clientX: 5, clientY: 5 });
    expect(onStrokeChange).not.toHaveBeenCalledWith(true);
  });

  test("evita el desplazamiento de la página al tocar (preventDefault en pointerdown)", () => {
    installCanvas();
    renderPad();
    const event = createEvent.pointerDown(canvasOf(), { pointerId: 1, clientX: 1, clientY: 1, cancelable: true });
    fireEvent(canvasOf(), event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("canvas: Borrar", () => {
  test("limpia el lienzo y avisa de que ya no hay trazo", async () => {
    const env = installCanvas();
    const { onStrokeChange } = renderPad();
    drawStroke(canvasOf());
    await userEvent.click(screen.getByRole("button", { name: /borrar/i }));
    expect(env.ctx.clearRect).toHaveBeenCalled();
    expect(onStrokeChange).toHaveBeenLastCalledWith(false);
  });

  test("clear() del ref hace lo mismo", () => {
    const env = installCanvas();
    const { ref, onStrokeChange } = renderPad();
    drawStroke(canvasOf());
    act(() => ref.current!.clear());
    expect(env.ctx.clearRect).toHaveBeenCalled();
    expect(onStrokeChange).toHaveBeenLastCalledWith(false);
  });
});

describe("canvas: exportación PNG", () => {
  test("exportPng pide image/png a canvas.toBlob y devuelve el Blob", async () => {
    const env = installCanvas();
    const { ref } = renderPad();
    drawStroke(canvasOf());
    const blob = await ref.current!.exportPng();
    expect(env.toBlob).toHaveBeenCalledTimes(1);
    expect(env.toBlob.mock.calls[0]![1]).toBe("image/png");
    expect(blob).toBeInstanceOf(Blob);
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(pngBytes());
  });

  test("si el navegador no genera el PNG (toBlob da null), devuelve null", async () => {
    const env = installCanvas();
    env.blobResult.current = null;
    const { ref } = renderPad();
    drawStroke(canvasOf());
    expect(await ref.current!.exportPng()).toBeNull();
  });
});

describe("canvas: textos", () => {
  test("los textos salen del catálogo en español y en inglés", () => {
    installCanvas();
    const { unmount } = renderPad();
    const es = screen.getByRole("button", { name: /borrar/i }).textContent;
    expect(es).toBe(catalogs.es.Signature.clear);
    unmount();
    const ref = createRef<SignaturePadHandle>();
    renderIntl(<SignaturePad ref={ref} onStrokeChange={() => {}} />, "en");
    expect(screen.getByRole("button", { name: catalogs.en.Signature.clear })).toBeTruthy();
    expect(catalogs.en.Signature.clear).not.toBe(catalogs.es.Signature.clear);
  });
});
