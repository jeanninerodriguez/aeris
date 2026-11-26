"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { ActionNotice } from "@/components/forms/ActionNotice";
import { FormAlert } from "@/components/forms/FormAlert";
import { SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import { RequestFixForm } from "@/components/manager/RequestFixForm";
import {
  canReviewStatus,
  classifyApproveError,
  classifyReviewResponse,
  type ApproveReportError,
  type RequestFixResult,
} from "@/lib/review-work-order";
import { postRaw } from "@/lib/submit";

type Action = "approve" | "request-fix";
type Notice = "approved" | "fix_requested";
type ErrorKind = "forbidden" | "not_found" | "conflict" | "unauthorized" | "server_error" | "offline" | "validation";

type Props = {
  id: string;
  status: string;
  // Rol de gerente o administrador y no ser el técnico asignado. Solo oculta botones.
  canReview: boolean;
};

// Aprobar (T9) o pedir subsanación (T10). Siempre montado: el aviso y los errores tienen que
// sobrevivir al refresh, cuando el estado cambia y los botones desaparecen.
export function ReviewActions({ id, status, canReview }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.review");
  const common = useTranslations("Errors");
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<ErrorKind | ApproveReportError | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const inFlight = useRef(false);

  const showActions = canReview && canReviewStatus(status);
  const busy = submitting || refreshing;

  // El bloqueo va antes de validar: dos clics seguidos nunca envían dos veces.
  async function guard(task: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  async function run(action: Action, body: RequestFixResult["data"]) {
    const raw = await postRaw(`/api/v1/work-orders/${id}/transitions/${action}`, body, {
      fetch: (url, init) => fetch(url, init),
      readCookie: () => document.cookie,
      isOnline: () => navigator.onLine,
    });

    if (raw.kind === "no_session") return setError("unauthorized");
    if (raw.kind === "offline") return setError("offline");
    if (raw.kind === "network_error") return setError("server_error");

    const reportError = action === "approve" ? classifyApproveError(raw.status, raw.body) : null;
    if (reportError) {
      setError(reportError);
      // Tras el corte del proxy no se sabe cómo ha acabado: se enseña el estado actual.
      if (reportError === "approve_timeout") startRefresh(() => router.refresh());
      return;
    }

    const outcome = classifyReviewResponse(raw.status);
    switch (outcome.kind) {
      case "ok":
        setNotice(action === "approve" ? "approved" : "fix_requested");
        setFixOpen(false);
        startRefresh(() => router.refresh());
        return;
      case "conflict":
        // Otra persona ya la ha movido: se enseña el estado actual sin pedir nada.
        setError("conflict");
        startRefresh(() => router.refresh());
        return;
      default:
        return setError(outcome.kind);
    }
  }

  function textOf(kind: ErrorKind | ApproveReportError): string {
    switch (kind) {
      case "conflict":
      case "signature_integrity_error":
      case "report_generation_failed":
      case "storage_unavailable":
      case "report_busy":
      case "approve_timeout":
        return t(`errors.${kind}`);
      case "unauthorized":
        return common("session");
      default:
        return common(kind);
    }
  }
  const errorText = error && textOf(error);

  return (
    <div className="mt-6 space-y-4">
      {showActions && (
        <section aria-labelledby="review-title">
          <h2 id="review-title" className="font-heading text-lg font-semibold">
            {t("title")}
          </h2>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void guard(() => run("approve", undefined))}
              className="w-full disabled:opacity-60 sm:w-auto sm:min-w-40"
            >
              {submitting && !fixOpen ? t("approving") : t("approve")}
            </Button>
            <button
              type="button"
              disabled={busy}
              aria-expanded={fixOpen}
              aria-controls="request-fix-form"
              onClick={() => setFixOpen((open) => !open)}
              className={`${SECONDARY_LINK_CLASS} w-full disabled:opacity-60 sm:w-auto`}
            >
              {t("requestFix")}
            </button>
          </div>
          {fixOpen && (
            <RequestFixForm
              send={(body) => run("request-fix", body)}
              guard={guard}
              busy={busy}
              onCancel={() => setFixOpen(false)}
            />
          )}
        </section>
      )}

      {notice && <ActionNotice>{t(`success.${notice}`)}</ActionNotice>}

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
