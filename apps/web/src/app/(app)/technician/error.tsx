"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/Button";

// El error de la ruta no muestra trazas ni el mensaje: solo el texto del catálogo.
export default function TechnicianError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("ErrorPage");
  return (
    <div>
      <h1 className="font-heading text-2xl font-bold md:text-3xl">{t("title")}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{t("intro")}</p>
      <Button onClick={reset} className="mt-4">
        {t("retry")}
      </Button>
    </div>
  );
}
