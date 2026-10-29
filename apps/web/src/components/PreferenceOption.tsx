import type { ReactNode } from "react";

type PreferenceOptionProps = {
  name: string;
  value: string;
  active: boolean;
  lang?: string;
  children: ReactNode;
};

// Botón de envío de un grupo de opciones. El estado activo no depende solo del color:
// borde grueso, marca ✓ y aria-pressed.
export function PreferenceOption({ name, value, active, lang, children }: PreferenceOptionProps) {
  const state = active
    ? "border-4 border-action font-bold"
    : "border border-border-control font-semibold";
  return (
    <button
      type="submit"
      name={name}
      value={value}
      lang={lang}
      aria-pressed={active}
      className={`touch-target inline-flex items-center gap-1 rounded-md bg-surface-raised px-3 text-body-sm text-ink ${state}`}
    >
      {active ? <span aria-hidden="true">✓</span> : null}
      {children}
    </button>
  );
}
