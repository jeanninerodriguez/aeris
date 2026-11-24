"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import type { ChecklistOut, WorkOrderDetail } from "@aeris/api-client/model";
import { Button } from "@/components/Button";
import { ActionNotice } from "@/components/forms/ActionNotice";
import { FormAlert } from "@/components/forms/FormAlert";
import { SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import { MEASUREMENT_FIELDS, type MeasurementField } from "@/lib/checklist";
import { classifyChecklistResponse } from "@/lib/checklist-response";
import { checklistLabel } from "@/lib/checklist-form";
import { postRaw } from "@/lib/submit";

type ErrorKind = "photos_missing" | "signature_missing" | "forbidden" | "not_found" | "conflict" | "unauthorized" | "server_error" | "offline";
type Missing = { items: string[]; measurements: string[] };

type Props = {
  workOrderId: string;
  status: WorkOrderDetail["status"];
  checklist?: ChecklistOut | null;
  hasUnsavedChanges?: boolean;
};

// Envía la OT a aprobación (T6). Siempre montado por quien lo usa: el botón solo se pinta en
// in_progress, pero el aviso de éxito y los errores tienen que sobrevivir al refresh, cuando el
// estado pasa a pending_approval. El estado nuevo lo pone el servidor.
export function SubmitWorkOrderButton({ workOrderId, status, checklist = null, hasUnsavedChanges = false }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.submit");
  const measurementNames = useTranslations("Checklist.measurements");
  const common = useTranslations("Errors");
  const photos = useTranslations("Photos.errors");
  const locale = useLocale();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<ErrorKind | null>(null);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [photoCounts, setPhotoCounts] = useState<{ count: number; required: number } | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  async function send() {
    if (inFlight.current) return; // sin doble envío, aunque dos clics lleguen antes del render
    setError(null);
    setMissing(null);
    setPhotoCounts(null);
    setSent(false);
    if (hasUnsavedChanges) {
      setUnsaved(true);
      return;
    }
    setUnsaved(false);
    inFlight.current = true;
    setSubmitting(true);

    const raw = await postRaw(`/api/v1/work-orders/${workOrderId}/transitions/submit`, undefined, {
      fetch: (url, init) => fetch(url, init),
      readCookie: () => document.cookie,
      isOnline: () => navigator.onLine,
    });

    let next: ErrorKind | null = null;
    let refresh = false;
    if (raw.kind === "no_session") next = "unauthorized";
    else if (raw.kind === "offline") next = "offline";
    else if (raw.kind === "network_error") next = "server_error";
    else {
      const outcome = classifyChecklistResponse(raw.status, raw.body);
      switch (outcome.kind) {
        case "ok":
          setSent(true);
          refresh = true;
          break;
        case "conflict":
        case "checklist_locked":
          next = "conflict";
          refresh = true;
          break;
        case "photos_missing":
          setPhotoCounts({ count: outcome.count, required: outcome.required });
          next = "photos_missing";
          break;
        case "signature_missing":
          next = "signature_missing";
          break;
        case "checklist_incomplete":
          setMissing({ items: outcome.missingItems, measurements: outcome.missingMeasurements });
          break;
        case "unauthorized":
        case "forbidden":
        case "not_found":
          next = outcome.kind;
          break;
        default:
          next = "server_error";
      }
    }

    setError(next);
    if (refresh) startRefresh(() => router.refresh());
    inFlight.current = false;
    setSubmitting(false);
  }

  function itemLabel(code: string): string {
    const item = checklist?.items.find((candidate) => candidate.code === code);
    return item ? checklistLabel(item.label, locale) : t("unknownItem");
  }

  function measurementLabel(field: string): string {
    return (MEASUREMENT_FIELDS as readonly string[]).includes(field)
      ? measurementNames(field as MeasurementField)
      : t("unknownItem");
  }

  const busy = submitting || refreshing;
  const errorText =
    error === "unauthorized"
      ? common("session")
      : error === "forbidden" || error === "not_found"
        ? common(error)
        : error === "photos_missing"
          ? photoCounts && photos("photos_missing", photoCounts)
          : error && t(`errors.${error}`);

  return (
    <div className="space-y-3">
      {status === "in_progress" && (
        <Button onClick={() => void send()} disabled={busy} className="w-full disabled:opacity-60">
          {busy ? t("submitting") : t("label")}
        </Button>
      )}
      {unsaved && <p className="text-body-sm text-estado-alerta">{t("unsaved")}</p>}
      {sent && <ActionNotice>{t("success")}</ActionNotice>}
      {missing && (
        <FormAlert>
          <p>{t("missingTitle")}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {[...missing.items.map(itemLabel), ...missing.measurements.map(measurementLabel)].map((label, index) => (
              <li key={index}>{label}</li>
            ))}
          </ul>
        </FormAlert>
      )}
      {errorText && (
        <FormAlert>
          <p>{errorText}</p>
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
