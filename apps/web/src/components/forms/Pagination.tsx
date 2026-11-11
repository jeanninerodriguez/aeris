import Link from "next/link";
import { useTranslations } from "next-intl";
import { SECONDARY_LINK_CLASS } from "./styles";

type PaginationProps = {
  basePath: string;
  page: number;
  pageCount: number;
};

function hrefFor(basePath: string, page: number): string {
  return page <= 1 ? basePath : `${basePath}?page=${page}`;
}

export function Pagination({ basePath, page, pageCount }: Readonly<PaginationProps>) {
  const t = useTranslations("Pagination");
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={t("label")} className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefFor(basePath, page - 1)} rel="prev" className={SECONDARY_LINK_CLASS}>
          {t("previous")}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-body-sm text-ink-muted" aria-current="page">
        {t("status", { page, total: pageCount })}
      </p>
      {page < pageCount ? (
        <Link href={hrefFor(basePath, page + 1)} rel="next" className={SECONDARY_LINK_CLASS}>
          {t("next")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
