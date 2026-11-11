import Link from "next/link";
import { useTranslations } from "next-intl";
import { FormAlert } from "./FormAlert";

export type BannerKind =
  | "forbidden"
  | "not_found"
  | "server_error"
  | "offline"
  | "session"
  | "validation";

// Aviso general de un formulario de alta. Textos solo de catálogo, nunca los de la API.
export function FormBanner({ kind, backHref }: Readonly<{ kind: BannerKind; backHref: string }>) {
  const t = useTranslations("Errors");
  return (
    <FormAlert>
      <p>{t(kind)}</p>
      {kind === "session" && (
        <p className="mt-2">
          <Link href="/login" className="text-link underline">
            {t("signIn")}
          </Link>
        </p>
      )}
      {kind === "not_found" && (
        <p className="mt-2">
          <Link href={backHref} className="text-link underline">
            {t("back")}
          </Link>
        </p>
      )}
    </FormAlert>
  );
}
