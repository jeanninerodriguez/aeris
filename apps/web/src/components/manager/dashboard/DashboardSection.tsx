import { useId, type ReactNode } from "react";

// Bloque del dashboard: sección con su h2.
export function DashboardSection({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 font-heading text-lg font-bold break-words">
        {title}
      </h2>
      {children}
    </section>
  );
}
