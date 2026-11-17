"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { TechnicianOut } from "@aeris/api-client/model";
import { Button } from "@/components/Button";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import { validationResolver } from "@/lib/form-resolver";
import { fieldMessageKey } from "@/lib/forms";
import { classifyAssignResponse, validateAssign, type AssignFormValues } from "@/lib/assign-work-order";
import { postRaw } from "@/lib/submit";

type ErrorKind =
  | "forbidden"
  | "not_found"
  | "conflict"
  | "unauthorized"
  | "server_error"
  | "offline"
  | "validation";

type Props = {
  workOrderId: string;
  currentTechnicianId: string | null;
  // «YYYY-MM-DD» tal cual la da la API; nunca se convierte a Date.
  currentDate: string | null;
  // Solo técnicos activos (GET /technicians).
  technicians: readonly TechnicianOut[];
};

// Asignar o reasignar. Solo hace el POST por el proxy (con CSRF); el estado nuevo lo pone el
// servidor: tras el éxito se refrescan los datos de la pantalla.
export function AssignWorkOrderForm({ workOrderId, currentTechnicianId, currentDate, technicians }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.assign");
  const manager = useTranslations("WorkOrders.manager");
  const fieldErrors = useTranslations("Forms.fieldErrors");
  const f = useTranslations("Forms");
  const common = useTranslations("Errors");
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<ErrorKind | null>(null);
  const inFlight = useRef(false);

  const ids = technicians.map((technician) => technician.id);
  const currentIsAvailable = currentTechnicianId !== null && ids.includes(currentTechnicianId);
  // Técnico actual que ya no está entre los activos: el selector sale vacío y hay que elegir otro.
  const currentUnavailable = currentTechnicianId !== null && !currentIsAvailable;

  const form = useForm<AssignFormValues>({
    defaultValues: {
      technician_id: currentIsAvailable ? currentTechnicianId : "",
      scheduled_date: currentDate ?? "",
    },
    resolver: validationResolver<AssignFormValues>((values) => validateAssign(values, ids)),
  });

  async function send(values: AssignFormValues) {
    const { data } = validateAssign(values, ids);
    if (!data) return;
    const raw = await postRaw(`/api/v1/work-orders/${workOrderId}/transitions/assign`, data, {
      fetch: (url, init) => fetch(url, init),
      readCookie: () => document.cookie,
      isOnline: () => navigator.onLine,
    });

    if (raw.kind === "no_session") return setError("unauthorized");
    if (raw.kind === "offline") return setError("offline");
    if (raw.kind === "network_error") return setError("server_error");

    const outcome = classifyAssignResponse(raw.status, raw.body);
    switch (outcome.kind) {
      case "ok":
        startRefresh(() => router.refresh());
        return;
      case "invalid_technician":
        form.setError("technician_id", { type: "server", message: "invalid_technician" }, { shouldFocus: true });
        return;
      case "validation":
        if (outcome.fields.length === 0) return setError("validation");
        outcome.fields.forEach((field, index) =>
          form.setError(field, { type: "server", message: "invalid" }, { shouldFocus: index === 0 }),
        );
        return;
      case "forbidden":
      case "not_found":
      case "conflict":
      case "unauthorized":
      case "server_error":
        return setError(outcome.kind);
    }
  }

  // El bloqueo va antes de validar: dos clics seguidos nunca envían dos veces.
  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await form.handleSubmit(send)();
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  function errorText(field: keyof AssignFormValues): string | undefined {
    const code = form.formState.errors[field]?.message;
    if (typeof code !== "string") return undefined;
    return code === "invalid_technician" ? t("errors.invalid_technician") : fieldErrors(fieldMessageKey(field, code));
  }

  const busy = submitting || refreshing;

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={busy} className="mt-3 space-y-4">
      {currentUnavailable && <p className="text-body-sm text-estado-alerta">{manager("technician.unavailable")}</p>}

      <FormField id="technician_id" label={t("technician")} error={errorText("technician_id")}>
        {(p) => (
          <select {...p} {...form.register("technician_id")} className={FIELD_CLASS}>
            <option value="">{f("choose")}</option>
            {technicians.map((technician) => (
              <option key={technician.id} value={technician.id}>
                {technician.name}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField id="scheduled_date" label={t("date")} error={errorText("scheduled_date")}>
        {(p) => <input {...p} {...form.register("scheduled_date")} type="date" className={FIELD_CLASS} />}
      </FormField>

      {error && (
        <FormAlert>
          <p>{error === "validation" ? t("errors.validation") : t(`errors.${error}`)}</p>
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

      <Button type="submit" disabled={busy} className="w-full disabled:opacity-60 sm:w-auto sm:min-w-40">
        {busy ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
