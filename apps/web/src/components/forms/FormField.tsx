import type { ReactNode } from "react";

export type FieldControlProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

type FormFieldProps = {
  id: string;
  label: string;
  // Texto «opcional» ya traducido: se muestra junto a la etiqueta de los campos no obligatorios.
  optionalLabel?: string;
  // Texto de error ya traducido.
  error?: string;
  children: (control: FieldControlProps) => ReactNode;
};

// Etiqueta + control + error enlazados con aria-describedby.
export function FormField({ id, label, optionalLabel, error, children }: FormFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="text-body-sm font-semibold">
        {label}
        {optionalLabel && <span className="font-normal text-ink-muted"> ({optionalLabel})</span>}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : undefined,
      })}
      {error && (
        <p id={errorId} className="mt-1 text-body-sm text-estado-alerta">
          {error}
        </p>
      )}
    </div>
  );
}
