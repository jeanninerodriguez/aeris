import Link from "next/link";
import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  // Línea bajo el título. Con ella, la acción se alinea arriba a la derecha.
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  action?: ReactNode;
};

export function PageHeader({ title, subtitle, backHref, backLabel, action }: Readonly<PageHeaderProps>) {
  return (
    <header>
      {backHref && backLabel && (
        <Link href={backHref} className="touch-target inline-flex items-center text-link underline">
          {backLabel}
        </Link>
      )}
      <div
        className={`mt-1 flex flex-col gap-3 sm:flex-row sm:justify-between ${subtitle ? "sm:items-start" : "sm:items-center"}`}
      >
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-body break-words text-ink-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}
