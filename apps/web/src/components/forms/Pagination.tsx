import Link from "next/link";
import { useTranslations } from "next-intl";
import { SECONDARY_LINK_CLASS } from "./styles";

type PaginationProps = {
  basePath: string;
  page: number;
  pageCount: number;
  // Parámetros que se conservan al cambiar de página (p. ej. el filtro de estado), antes de `page`.
  query?: Readonly<Record<string, string>>;
};

function hrefFor(basePath: string, page: number, query: PaginationProps["query"]): string {
  const params = new URLSearchParams(query);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `${basePath}?${search}` : basePath;
}

export function Pagination({ basePath, page, pageCount, query }: Readonly<PaginationProps>) {
  const t = useTranslations("Pagination");
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={t("label")} className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefFor(basePath, page - 1, query)} rel="prev" className={SECONDARY_LINK_CLASS}>
          {t("previous")}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-body-sm text-ink-muted" aria-current="page">
        {t("status", { page, total: pageCount })}
      </p>
      {page < pageCount ? (
        <Link href={hrefFor(basePath, page + 1, query)} rel="next" className={SECONDARY_LINK_CLASS}>
          {t("next")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
