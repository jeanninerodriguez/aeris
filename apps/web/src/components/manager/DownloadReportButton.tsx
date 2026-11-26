"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/Button";
import { FormAlert } from "@/components/forms/FormAlert";
import { SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import {
  classifyDownloadError,
  reportFileName,
  reportPath,
  type DownloadError,
} from "@/lib/report-download";

// Se pide con fetch (y no con un enlace) para poder explicar un fallo en vez de guardar el error
// como si fuera el archivo. El PDF no pasa por ningún almacenamiento del navegador.
export function DownloadReportButton({ workOrderId }: Readonly<{ workOrderId: string }>) {
  const t = useTranslations("WorkOrders.report.download");
  const common = useTranslations("Errors");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DownloadError | null>(null);
  const inFlight = useRef(false);

  async function fetchReport(): Promise<DownloadError | null> {
    try {
      const response = await fetch(reportPath(workOrderId), { credentials: "same-origin" });
      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as
          | { error?: { code?: string } }
          | undefined;
        return classifyDownloadError(response.status, body?.error?.code);
      }
      if (response.headers.get("content-type") !== "application/pdf") return "failed";
      save(await response.blob(), reportFileName(response.headers.get("content-disposition"), workOrderId));
      return null;
    } catch {
      return navigator.onLine ? "failed" : "offline";
    }
  }

  async function download() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      setError(await fetchReport());
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function errorText(kind: DownloadError): string {
    if (kind === "unauthorized") return common("session");
    if (kind === "forbidden") return common("forbidden");
    if (kind === "work_order_not_found") return common("not_found");
    return t(`errors.${kind}`);
  }

  return (
    <div className="mt-6 space-y-3">
      <Button
        type="button"
        disabled={busy}
        onClick={() => void download()}
        className="w-full disabled:opacity-60 sm:w-auto sm:min-w-40"
      >
        {busy ? t("downloading") : t("label")}
      </Button>
      {error && (
        <FormAlert>
          <p>{errorText(error)}</p>
          {error === "unauthorized" && (
            <Link href="/login" className={`${SECONDARY_LINK_CLASS} mt-2`}>
              {common("signIn")}
            </Link>
          )}
        </FormAlert>
      )}
    </div>
  );
}

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Se libera en la siguiente vuelta: el navegador ya ha empezado a guardar.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
