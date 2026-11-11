import Link from "next/link";
import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  backHref?: string;
  backLabel?: string;
  action?: ReactNode;
};

export function PageHeader({ title, backHref, backLabel, action }: Readonly<PageHeaderProps>) {
  return (
    <header>
      {backHref && backLabel && (
        <Link href={backHref} className="touch-target inline-flex items-center text-link underline">
          {backLabel}
        </Link>
      )}
      <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">{title}</h1>
        {action}
      </div>
    </header>
  );
}
