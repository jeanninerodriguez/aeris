import Link from "next/link";
import type { ReactNode } from "react";

// Piezas comunes de las listas del gerente con buscador y filtros (OT y clientes).

// Una fila en escritorio y apilado en móvil. Desde 1024 px no salta: el cuadro cede ancho.
export function FilterRow({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="mt-4 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:gap-2 lg:flex-nowrap">
      {children}
    </div>
  );
}

export function ClearFiltersLink({ href, label }: Readonly<{ href: string; label: string }>) {
  return (
    <Link
      href={href}
      className="touch-target inline-flex shrink-0 items-center self-start whitespace-nowrap text-body-sm text-link underline"
    >
      {label}
    </Link>
  );
}

// Siempre presente (vacía sin filtros): al filtrar, el lector de pantalla anuncia cuántos hay.
export function ResultsStatus({ message }: Readonly<{ message: string }>) {
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}

// Lista sin resultados: el mensaje y, si hay filtros, la salida junto a él.
export function EmptyList({ message, children }: Readonly<{ message: string; children?: ReactNode }>) {
  return (
    <div className="mt-6 flex flex-col gap-2">
      <p className="text-ink-muted">{message}</p>
      {children}
    </div>
  );
}
