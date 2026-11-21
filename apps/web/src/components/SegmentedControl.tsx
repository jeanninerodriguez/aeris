import type { ReactNode } from "react";

export type SegmentedOption = {
  value: string;
  label: ReactNode;
  // Texto completo para lectores de pantalla cuando la etiqueta visible es una abreviatura.
  srLabel?: string;
  lang?: string;
};

type SegmentedControlProps = {
  name: string;
  legend: string;
  options: readonly SegmentedOption[];
  current: string;
  action: (formData: FormData) => void | Promise<void>;
  // Oculta la leyenda a la vista (sigue disponible para lectores de pantalla).
  hideLegend?: boolean;
};

// Grupo de opciones excluyentes que se envía como formulario (sirve sin JavaScript). La opción
// seleccionada se distingue por fondo, color y peso, y se anuncia con aria-pressed.
export function SegmentedControl({
  name,
  legend,
  options,
  current,
  action,
  hideLegend = false,
}: Readonly<SegmentedControlProps>) {
  return (
    <form action={action}>
      <fieldset>
        <legend className={hideLegend ? "sr-only" : "mb-1 text-label font-semibold text-ink-muted"}>
          {legend}
        </legend>
        <div className="flex w-full gap-1 rounded-md border border-line bg-surface p-1">
          {options.map((option) => {
            const active = option.value === current;
            return (
              <button
                key={option.value}
                type="submit"
                name={name}
                value={option.value}
                lang={option.lang}
                aria-pressed={active}
                className={`touch-target flex-1 rounded-sm px-3 text-body-sm ${
                  active
                    ? "bg-estado-info-fondo font-semibold text-estado-info"
                    : "font-medium text-ink hover:bg-surface-raised"
                }`}
              >
                <span aria-hidden={option.srLabel ? "true" : undefined}>{option.label}</span>
                {option.srLabel ? <span className="sr-only">{option.srLabel}</span> : null}
              </button>
            );
          })}
        </div>
      </fieldset>
    </form>
  );
}
