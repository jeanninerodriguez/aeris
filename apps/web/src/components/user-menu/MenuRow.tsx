import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

// Todas las filas del menú miden lo mismo (40 px con ratón y 44 px en pantallas táctiles) y van a
// 14 px. El foco es la regla global de 2 px, hacia dentro para que no se corte ni pise la vecina.
const ROW = "flex h-10 pointer-coarse:h-11 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left text-body-sm text-ink hover:bg-surface focus-visible:-outline-offset-2 aria-expanded:bg-surface aria-disabled:opacity-70";

type MenuRowProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "type"> & {
  // Icono decorativo de 16 px. Sin icono, el hueco se mantiene para que los textos queden en columna.
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
};

// Fila de menú. No entra en el orden de tabulación: el foco se mueve con las flechas.
export function MenuRow({ icon, children, role = "menuitem", ...props }: Readonly<MenuRowProps>) {
  return (
    <button type="button" role={role} tabIndex={-1} className={ROW} {...props}>
      <span className="inline-flex w-4 shrink-0 justify-center">{icon}</span>
      {children}
    </button>
  );
}
