"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { FormAlert } from "@/components/forms/FormAlert";
import { SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import { postRaw } from "@/lib/submit";
import { classifyTransitionResponse } from "@/lib/transition-response";

type ErrorKind = "forbidden" | "not_found" | "conflict" | "unauthorized" | "server_error" | "offline";

// Componente cliente: solo hace el POST por el proxy (con CSRF). El estado nuevo lo pone el servidor:
// tras el éxito se refrescan los datos de la pantalla, nunca se cambia nada solo en el cliente.
export function StartWorkOrderButton({ workOrderId }: Readonly<{ workOrderId: string }>) {
  const t = useTranslations("WorkOrders.start");
  const errors = useTranslations("WorkOrders.start.errors");
  const common = useTranslations("Errors");
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<ErrorKind | null>(null);
  const inFlight = useRef(false);

  async function start() {
    if (inFlight.current) return; // sin doble envío, aunque dos clics lleguen antes del render
    inFlight.current = true;
    setSubmitting(true);
    setError(null);

    const raw = await postRaw(`/api/v1/work-orders/${workOrderId}/transitions/start`, undefined, {
      fetch: (url, init) => fetch(url, init),
      readCookie: () => document.cookie,
      isOnline: () => navigator.onLine,
    });

    let next: ErrorKind | null;
    switch (raw.kind) {
      case "response": {
        const outcome = classifyTransitionResponse(raw.status);
        next = outcome.kind === "ok" ? null : outcome.kind;
        break;
      }
      case "no_session":
        next = "unauthorized";
        break;
      case "offline":
        next = "offline";
        break;
      default:
        next = "server_error";
    }

    if (next === null) startRefresh(() => router.refresh());
    else setError(next);
    inFlight.current = false;
    setSubmitting(false);
  }

  const busy = submitting || refreshing;

  return (
    <div className="space-y-3">
      <Button onClick={start} disabled={busy} className="w-full disabled:opacity-60">
        {busy ? t("starting") : t("label")}
      </Button>
      {error && (
        <FormAlert>
          <p>{errors(error)}</p>
          {error === "conflict" && (
            <button type="button" onClick={() => router.refresh()} className={`${SECONDARY_LINK_CLASS} mt-2`}>
              {t("refresh")}
            </button>
          )}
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
