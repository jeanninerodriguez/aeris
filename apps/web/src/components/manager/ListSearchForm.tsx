"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { SearchIcon } from "@/components/icons";

// Misma altura que los desplegables de la fila; el hueco de la derecha es para la lupa.
const INPUT_CLASS =
  "touch-target block h-11 w-full rounded-md border border-border-control bg-surface-raised pr-11 pl-3 text-body text-ellipsis text-ink placeholder:text-ink-muted";
const SUBMIT_CLASS =
  "touch-target absolute top-0 right-0 inline-flex size-11 items-center justify-center rounded-md text-ink-muted hover:text-ink focus-visible:-outline-offset-2";

type Props = Readonly<{
  action: string;
  label: string;
  submitLabel: string;
  invalidMessage: string;
  // Lo que trae ?buscar=, y si ese texto no se puede buscar.
  searchText: string;
  invalid: boolean;
  // URL de la lista al buscar ese texto (ya recortado); null si no se puede buscar.
  urlFor: (searchText: string) => string | null;
  // El resto de filtros, para el envío sin JavaScript.
  hiddenFields: Readonly<Record<string, string>>;
}>;

// Buscador de una lista del gerente. Solo se envía con Enter o con la lupa, y vuelve a la página 1.
// Es un formulario GET: sin JavaScript también llega a la lista con los demás filtros.
export function ListSearchForm({
  action,
  label,
  submitLabel,
  invalidMessage,
  searchText,
  invalid,
  urlFor,
  hiddenFields,
}: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const errorId = `${id}-error`;
  const initial = () => ({ from: searchText, text: searchText, invalid });
  const [state, setState] = useState(initial);

  // Si cambia la URL (Quitar filtros, atrás), el cuadro la sigue sin volver a montarse: así no se
  // pierde el foco al buscar.
  if (state.from !== searchText) setState(initial());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = urlFor(state.text.trim());
    if (url === null) {
      setState({ ...state, invalid: true });
      inputRef.current?.focus();
      return;
    }
    setState({ ...state, invalid: false });
    router.push(url);
  }

  return (
    <form
      role="search"
      action={action}
      method="get"
      noValidate
      onSubmit={onSubmit}
      className="min-w-0 md:max-w-xs md:min-w-48 md:flex-1 md:basis-0"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="search"
          name="buscar"
          placeholder={label}
          enterKeyHint="search"
          autoComplete="off"
          value={state.text}
          onChange={(event) => setState({ ...state, text: event.target.value, invalid: false })}
          aria-invalid={state.invalid || undefined}
          aria-describedby={state.invalid ? errorId : undefined}
          className={INPUT_CLASS}
        />
        <button type="submit" aria-label={submitLabel} className={SUBMIT_CLASS}>
          <SearchIcon />
        </button>
      </div>
      {Object.entries(hiddenFields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {state.invalid && (
        <p id={errorId} role="alert" className="mt-1 text-body-sm text-estado-alerta">
          {invalidMessage}
        </p>
      )}
    </form>
  );
}
