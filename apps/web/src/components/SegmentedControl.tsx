import type { ReactNode } from "react";

export type SegmentedOption = {
  value: string;
  label: ReactNode;
  // Texto completo para lectores de pantalla cuando la etiqueta visible es una abreviatura.
  srLabel?: string;
  lang?: string;
  // Icono decorativo (aria-hidden) que se pinta antes de la etiqueta.
  icon?: ReactNode;
  // Solo icono: la etiqueta pasa a ser aria-label y tooltip (title) del botón.
  iconOnly?: boolean;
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
            const iconOnly = option.iconOnly && option.icon;
            const accessibleName = typeof option.label === "string" ? option.label : option.srLabel;
            return (
              <button
                key={option.value}
                type="submit"
                name={name}
                value={option.value}
                lang={option.lang}
                aria-pressed={active}
                aria-label={iconOnly ? accessibleName : undefined}
                title={iconOnly ? accessibleName : undefined}
                className={`touch-target flex flex-1 items-center justify-center gap-2 rounded-sm text-body-sm ${
                  iconOnly ? "px-2" : "px-3"
                } ${
                  active
                    ? "bg-estado-info-fondo font-semibold text-estado-info"
                    : "font-medium text-ink hover:bg-surface-raised"
                }`}
              >
                {option.icon}
                {iconOnly ? null : (
                  <>
                    <span aria-hidden={option.srLabel ? "true" : undefined}>{option.label}</span>
                    {option.srLabel ? <span className="sr-only">{option.srLabel}</span> : null}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
    </form>
  );
}
