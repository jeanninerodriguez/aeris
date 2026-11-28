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
  // En línea: la etiqueta va en la misma fila que las opciones, que no se estiran.
  inline?: boolean;
};

// Grupo de opciones excluyentes que se envía como formulario (sirve sin JavaScript). La opción
// seleccionada se distingue por fondo, color y peso, y se anuncia con aria-pressed.
export function SegmentedControl({
  name,
  legend,
  options,
  current,
  action,
  inline = false,
}: Readonly<SegmentedControlProps>) {
  return (
    <form action={action}>
      <fieldset className={inline ? "flex min-w-0 items-center justify-between gap-2" : undefined}>
        {/* Un <legend> no se puede colocar en fila: en línea da el nombre al grupo oculto a la vista
            y la etiqueta visible es una copia que los lectores de pantalla ignoran. */}
        <legend className={inline ? "sr-only" : "mb-1 text-label font-semibold text-ink-muted"}>{legend}</legend>
        {inline && (
          <span aria-hidden="true" className="text-body-sm font-semibold text-ink-muted">
            {legend}
          </span>
        )}
        <div
          className={`flex rounded-md border border-line bg-surface ${inline ? "shrink-0 gap-0.5 p-0.5" : "w-full gap-1 p-1"}`}
        >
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
                className={`touch-target flex items-center justify-center gap-2 rounded-sm text-body-sm ${
                  inline ? "" : "flex-1"
                } ${iconOnly ? "px-2" : "px-3"} ${
                  active
                    ? `bg-estado-info-fondo font-semibold text-estado-info ${iconOnly ? "ring-1 ring-estado-info ring-inset" : ""}`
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
