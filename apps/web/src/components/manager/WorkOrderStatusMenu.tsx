"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { ChevronDownIcon } from "@/components/icons";
import {
  filterCount,
  listStatusKey,
  WORK_ORDER_FILTERS,
  type WorkOrderFilter,
  type WorkOrderTotals,
} from "@/lib/manager-work-orders";

const BUTTON_CLASS =
  "touch-target inline-flex max-w-full items-center gap-2 rounded-md border border-border-control bg-surface-raised px-4 text-body-sm font-semibold text-ink";
const OPTION_CLASS =
  "touch-target flex items-center justify-between gap-4 rounded-md px-3 text-body-sm text-ink hover:bg-surface focus-visible:-outline-offset-2 aria-[current=page]:font-semibold";

// Texto de cada opción, relativo a WorkOrders.
const LABELS = {
  abiertas: "manager.filterOpen",
  pendientes: listStatusKey("pending"),
  asignadas: listStatusKey("assigned"),
  "en-ejecucion": listStatusKey("in_progress"),
  "pendientes-aprobacion": listStatusKey("pending_approval"),
  finalizadas: listStatusKey("completed"),
  canceladas: listStatusKey("cancelled"),
  todas: "manager.filterAll",
} as const satisfies Record<WorkOrderFilter, string>;

// Filtro por estado en un desplegable de una línea. Es un botón que muestra una lista de enlaces
// (no un <select>, que al moverse con las flechas cambiaría de página): el filtro vive en la URL y
// elegir otro vuelve a la página 1. Enter o Espacio lo abren, Tab recorre y Esc lo cierra.
export function WorkOrderStatusMenu({
  active,
  totals,
}: Readonly<{ active: WorkOrderFilter; totals: WorkOrderTotals }>) {
  const t = useTranslations("WorkOrders");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const values = (slug: WorkOrderFilter) => ({
    label: t(LABELS[slug]),
    count: format.number(filterCount(slug, totals)),
  });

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
      aria-label={t("manager.filterLabel")}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="relative mt-4"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className={BUTTON_CLASS}
      >
        <span className="truncate tabular-nums">{t("manager.filterButton", values(active))}</span>
        <ChevronDownIcon />
      </button>
      <ul
        id={listId}
        hidden={!open}
        className="absolute top-full left-0 z-20 mt-1 max-h-[60dvh] w-max max-w-full min-w-64 overflow-y-auto rounded-lg border border-line bg-surface-raised p-1 shadow-lg"
      >
        {WORK_ORDER_FILTERS.map(({ slug }) => (
          <li key={slug}>
            <Link
              href={`/manager/work-orders?estado=${slug}`}
              aria-current={active === slug ? "page" : undefined}
              onClick={close}
              className={OPTION_CLASS}
            >
              <span className="tabular-nums">{t("manager.filterOption", values(slug))}</span>
              {active === slug && (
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
