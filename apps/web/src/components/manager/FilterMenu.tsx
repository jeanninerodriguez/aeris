"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { ChevronDownIcon } from "@/components/icons";

const BUTTON_CLASS =
  "touch-target inline-flex h-11 max-w-full items-center gap-2 rounded-md border border-border-control bg-surface-raised px-4 text-body-sm font-semibold text-ink";
const OPTION_CLASS =
  "touch-target flex items-center justify-between gap-4 rounded-md px-3 text-body-sm text-ink hover:bg-surface focus-visible:-outline-offset-2 aria-[current=page]:font-semibold";

// Con "end", desde 768 px la lista se alinea por la derecha: para el filtro que cierra la fila.
const LIST_ALIGN = { start: "left-0", end: "left-0 md:right-0 md:left-auto" } as const;

export type FilterMenuOption = { key: string; href: string; text: string; active: boolean };

// Filtro de lista en un desplegable de una línea. Es un botón que muestra una lista de enlaces
// (no un <select>, que al moverse con las flechas cambiaría de página): el filtro vive en la URL.
// Enter o Espacio lo abren, Tab recorre y Esc lo cierra.
export function FilterMenu({
  label,
  buttonText,
  options,
  align = "start",
}: Readonly<{
  label: string;
  buttonText: string;
  options: readonly FilterMenuOption[];
  align?: keyof typeof LIST_ALIGN;
}>) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // El foco vuelve al botón antes de ocultar la lista, para que no se pierda.
  function close() {
    buttonRef.current?.focus();
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) close();
  }

  // Sin destino conocido no se cierra: Safari no enfoca un enlace al pulsarlo y se perdería el clic.
  function onBlur(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next && !event.currentTarget.contains(next)) setOpen(false);
  }

  return (
    <nav
      ref={rootRef}
      aria-label={label}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="relative min-w-0"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className={BUTTON_CLASS}
      >
        <span className="truncate tabular-nums">{buttonText}</span>
        <ChevronDownIcon />
      </button>
      <ul
        id={listId}
        hidden={!open}
        className={`absolute top-full ${LIST_ALIGN[align]} z-20 mt-1 max-h-[60dvh] w-max max-w-full min-w-64 overflow-y-auto rounded-lg border border-line bg-surface-raised p-1 shadow-lg`}
      >
        {options.map((option) => (
          <li key={option.key}>
            <Link
              href={option.href}
              aria-current={option.active ? "page" : undefined}
              onClick={close}
              className={OPTION_CLASS}
            >
              <span className="min-w-0 break-words tabular-nums">{option.text}</span>
              {option.active && (
                <span aria-hidden="true" className="text-link">
                  ✓
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
