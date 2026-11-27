type SwitchControlProps = {
  // Nombre y valor que envía el botón dentro de un <form>: el valor es la preferencia que se
  // aplicará al pulsarlo, no la actual.
  name: string;
  value: string;
  checked: boolean;
  // Textos visibles antes y después de la pista.
  startLabel?: string;
  endLabel?: string;
  // Nombre accesible cuando el texto visible no basta; sin él, el nombre es el texto visible.
  ariaLabel?: string;
};

// Interruptor de dos estados. Se ve pequeño, pero todo el botón (textos y pista) es la zona táctil
// de 44 px. El estado se distingue por la posición del pulgar y el relleno de la pista, y se
// anuncia con role="switch" y aria-checked. El foco visible es la regla global :focus-visible.
export function SwitchControl({
  name,
  value,
  checked,
  startLabel,
  endLabel,
  ariaLabel,
}: Readonly<SwitchControlProps>) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className="touch-target inline-flex items-center justify-center gap-2 rounded-md px-2"
    >
      {startLabel && <span>{startLabel}</span>}
      <span
        aria-hidden="true"
        className={`inline-flex h-5 w-9 shrink-0 items-center rounded-pill border px-0.5 ${
          checked ? "border-action bg-action" : "border-border-control bg-surface-raised"
        }`}
      >
        <span
          className={`size-3.5 rounded-pill ${
            checked ? "translate-x-4 bg-on-action" : "bg-border-control"
          }`}
        />
      </span>
      {endLabel && <span>{endLabel}</span>}
    </button>
  );
}
