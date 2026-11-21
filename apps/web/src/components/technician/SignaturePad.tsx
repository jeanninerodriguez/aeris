"use client";

import { useTranslations } from "next-intl";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { canvasScale } from "@/lib/signature";

export type SignaturePadHandle = {
  // PNG del lienzo, o null si el navegador no ha podido generarlo.
  exportPng: () => Promise<Blob | null>;
  clear: () => void;
};

type Props = { ref?: Ref<SignaturePadHandle>; onStrokeChange: (hasStroke: boolean) => void };

// Tinta de la firma: el PNG lleva fondo transparente y se verá sobre blanco en el informe, así que
// el trazo es oscuro en cualquier tema (el lienzo se pinta siempre sobre papel blanco).
const INK = "#111111";
const LINE_WIDTH = 2.5;

// Lienzo de firma con eventos pointer nativos. Bitmap a devicePixelRatio con tope 2.
export function SignaturePad({ ref, onStrokeChange }: Readonly<Props>) {
  const t = useTranslations("Signature");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const active = useRef<number | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const hasStroke = useRef(false);
  const onChange = useRef(onStrokeChange);
  useEffect(() => {
    onChange.current = onStrokeChange;
  }, [onStrokeChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = canvasScale(window.devicePixelRatio);
    canvas.width = Math.round(rect.width * scale);
    canvas.height = Math.round(rect.height * scale);
    size.current = { width: rect.width, height: rect.height };
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctxRef.current = ctx;
  }, []);

  function point(event: { clientX: number; clientY: number }) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function clear() {
    ctxRef.current?.clearRect(0, 0, size.current.width, size.current.height);
    active.current = null;
    last.current = null;
    hasStroke.current = false;
    onChange.current(false);
  }

  useImperativeHandle(ref, () => ({
    clear,
    exportPng: () =>
      new Promise<Blob | null>((resolve) => {
        const canvas = canvasRef.current;
        if (!canvas) return resolve(null);
        canvas.toBlob(resolve, "image/png");
      }),
  }));

  function end(event: React.PointerEvent<HTMLCanvasElement>) {
    if (active.current !== event.pointerId) return;
    active.current = null;
    last.current = null;
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        data-testid="signature-canvas"
        aria-label={t("canvasLabel")}
        className="block h-48 w-full touch-none rounded-md border border-border-control bg-white"
        style={{ touchAction: "none" }}
        onPointerDown={(event) => {
          if (active.current !== null) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          active.current = event.pointerId;
          last.current = point(event);
        }}
        onPointerMove={(event) => {
          const ctx = ctxRef.current;
          if (active.current !== event.pointerId || !last.current || !ctx) return;
          const next = point(event);
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(next.x, next.y);
          ctx.stroke();
          last.current = next;
          if (!hasStroke.current) {
            hasStroke.current = true;
            onChange.current(true);
          }
        }}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <button
        type="button"
        onClick={clear}
        className="touch-target mt-2 w-full rounded-md border border-border-control bg-surface-raised px-4 text-body font-semibold text-ink"
      >
        {t("clear")}
      </button>
    </div>
  );
}
