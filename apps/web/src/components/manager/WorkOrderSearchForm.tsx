"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type FormEvent } from "react";
import { SearchIcon } from "@/components/icons";
import type { WorkOrderFilter } from "@/lib/manager-work-orders";
import { LIST_PATH, listUrl, parseSearch, type ListFilters } from "@/lib/manager-work-orders-search";

// Misma altura que los desplegables de la fila; el hueco de la derecha es para la lupa.
const INPUT_CLASS =
  "touch-target block h-11 w-full rounded-md border border-border-control bg-surface-raised pr-11 pl-3 text-body text-ellipsis text-ink placeholder:text-ink-muted";
const SUBMIT_CLASS =
  "touch-target absolute top-0 right-0 inline-flex size-11 items-center justify-center rounded-md text-ink-muted hover:text-ink focus-visible:-outline-offset-2";

type Props = Readonly<{ estado: WorkOrderFilter; filters: ListFilters }>;

// Búsqueda por Nº de OT o cliente. Solo se envía con Enter o «Buscar», y vuelve a la página 1.
// Es un formulario GET: sin JavaScript también llega a la lista con el estado y el técnico.
export function WorkOrderSearchForm({ estado, filters }: Props) {
  const t = useTranslations("WorkOrders.manager.search");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const errorId = `${id}-error`;
  const initial = () => ({
    from: filters.searchText,
    text: filters.searchText,
    invalid: filters.search.kind === "invalid",
  });
  const [state, setState] = useState(initial);

  // Si cambia la URL (Quitar filtros, atrás), el cuadro la sigue sin volver a montarse: así no se
  // pierde el foco al buscar.
  if (state.from !== filters.searchText) setState(initial());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const searchText = state.text.trim();
    const search = parseSearch(searchText);
    if (search.kind === "invalid") {
      setState({ ...state, invalid: true });
      inputRef.current?.focus();
      return;
    }
    setState({ ...state, invalid: false });
    router.push(listUrl(estado, { ...filters, searchText, search }));
  }

  return (
    <form
      role="search"
      action={LIST_PATH}
      method="get"
      noValidate
      onSubmit={onSubmit}
      className="min-w-0 md:max-w-xs md:min-w-48 md:flex-1 md:basis-0"
    >
      <label htmlFor={id} className="sr-only">
        {t("label")}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="search"
          name="buscar"
          placeholder={t("label")}
          enterKeyHint="search"
          autoComplete="off"
          value={state.text}
          onChange={(event) => setState({ ...state, text: event.target.value, invalid: false })}
          aria-invalid={state.invalid || undefined}
          aria-describedby={state.invalid ? errorId : undefined}
          className={INPUT_CLASS}
        />
        <button type="submit" aria-label={t("submit")} className={SUBMIT_CLASS}>
          <SearchIcon />
        </button>
      </div>
      <input type="hidden" name="estado" value={estado} />
      {filters.technicianId !== null && <input type="hidden" name="tecnico" value={filters.technicianId} />}
      {state.invalid && (
        <p id={errorId} role="alert" className="mt-1 text-body-sm text-estado-alerta">
          {t("invalid")}
        </p>
      )}
    </form>
  );
}
