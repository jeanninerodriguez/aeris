"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import type { ChecklistOut, WorkOrderDetail } from "@aeris/api-client/model";
import { SaveChecklistApiV1WorkOrdersWorkOrderIdChecklistPutBody } from "@aeris/api-client/zod";
import { Button } from "@/components/Button";
import { ActionNotice } from "@/components/forms/ActionNotice";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS, TEXTAREA_CLASS } from "@/components/forms/styles";
import {
  MEASUREMENT_FIELDS,
  answerKey,
  validateChecklist,
  type ChecklistAnswerValues,
  type ChecklistErrors,
  type MeasurementField,
  type SavedMeasurements,
} from "@/lib/checklist";
import { classifyChecklistResponse } from "@/lib/checklist-response";
import { checklistLabel, formatMeasurement } from "@/lib/checklist-form";
import { postRaw } from "@/lib/submit";
import { ChecklistReadOnly } from "./ChecklistReadOnly";
import { SubmitWorkOrderButton } from "./SubmitWorkOrderButton";

type Props = {
  workOrderId: string;
  status: WorkOrderDetail["status"];
  checklist: ChecklistOut;
  // OT con conformidad del cliente guardada. Sin subsanación abierta, el checklist es de lectura.
  signed?: boolean;
  unlockedBlocks?: readonly string[];
  // Se pinta entre el checklist y «Enviar a aprobación» (la conformidad del cliente).
  children?: ReactNode;
};

type ErrorKind = "checklist_locked" | "forbidden" | "not_found" | "conflict" | "unauthorized" | "server_error" | "offline" | "validation";

const CHOICE_BASE = "touch-target min-h-11 flex-1 rounded-md border px-3 text-body font-semibold";
const CHOICE_ON = "border-action bg-action text-on-action";
const CHOICE_OFF = "border-border-control bg-surface-raised text-ink";

// Editable solo con la OT en ejecución; en cualquier otro estado, lectura de lo guardado.
// El botón de enviar a aprobación vive aquí (siempre montado) para que su aviso de éxito sobreviva
// cuando la OT pasa a pending_approval y el formulario se sustituye por la lectura.
export function ChecklistSection({
  workOrderId,
  status,
  checklist,
  signed = false,
  unlockedBlocks = [],
  children,
}: Readonly<Props>) {
  const t = useTranslations("Checklist");
  const [dirty, setDirty] = useState(false);
  // Firmada y sin subsanación abierta: solo lectura. El desbloqueo parcial por bloques queda fuera.
  const editable = status === "in_progress" && (!signed || unlockedBlocks.length > 0);
  return (
    <>
      <section className="mt-8" aria-labelledby="checklist-title">
        <h2 id="checklist-title" className="font-heading text-lg font-semibold">
          {t("title")}
        </h2>
        <div className="mt-3">
          {editable ? (
            <ChecklistForm workOrderId={workOrderId} checklist={checklist} onDirtyChange={setDirty} />
          ) : (
            <ChecklistReadOnly checklist={checklist} hint={signed ? t("signedHint") : undefined} />
          )}
        </div>
      </section>
      {children}
      <div className="mt-6">
        <SubmitWorkOrderButton
          workOrderId={workOrderId}
          status={status}
          checklist={checklist}
          hasUnsavedChanges={editable && dirty}
        />
      </div>
    </>
  );
}

function initialAnswers(checklist: ChecklistOut): Record<string, ChecklistAnswerValues> {
  return Object.fromEntries(
    checklist.items.map((item) => [
      item.code,
      { result: item.result ?? "", observation: item.result === "incident" ? (item.observation ?? "") : "" },
    ]),
  );
}

// Lo editable del formulario, normalizado para compararlo con lo último guardado.
function snapshot(answers: Record<string, ChecklistAnswerValues>, measurements: Record<MeasurementField, string>): string {
  return JSON.stringify([
    Object.keys(answers)
      .sort()
      .map((code) => {
        const { result, observation } = answers[code]!;
        return [code, result, result === "incident" ? observation.trim() : ""];
      }),
    MEASUREMENT_FIELDS.map((field) => measurements[field].trim()),
  ]);
}

function ChecklistForm({
  workOrderId,
  checklist,
  onDirtyChange,
}: Readonly<Omit<Props, "status"> & { onDirtyChange: (dirty: boolean) => void }>) {
  const t = useTranslations("Checklist");
  const common = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();

  const [answers, setAnswers] = useState(() => initialAnswers(checklist));
  const [measurements, setMeasurements] = useState<Record<MeasurementField, string>>(() => ({
    supply_air_temp_c: formatMeasurement(checklist.supply_air_temp_c),
    return_air_temp_c: formatMeasurement(checklist.return_air_temp_c),
    air_speed_ms: formatMeasurement(checklist.air_speed_ms),
  }));
  // Instantánea de lo último guardado: se renueva tras un guardado correcto.
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshot(answers, measurements));
  const dirty = snapshot(answers, measurements) !== savedSnapshot;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const [errors, setErrors] = useState<ChecklistErrors>({});
  const [error, setError] = useState<ErrorKind | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const inFlight = useRef(false);
  // Lo que hay guardado en el servidor: decide si una medición vaciada se envía como null.
  const savedMeasurements = useRef<SavedMeasurements>({
    supply_air_temp_c: checklist.supply_air_temp_c,
    return_air_temp_c: checklist.return_air_temp_c,
    air_speed_ms: checklist.air_speed_ms,
  });

  function setAnswer(code: string, patch: Partial<ChecklistAnswerValues>) {
    setAnswers((prev) => ({ ...prev, [code]: { ...prev[code]!, ...patch } }));
  }

  function fieldMessage(key: string, field?: MeasurementField): string | undefined {
    const code = errors[key];
    if (!code) return undefined;
    if (code === "out_of_range") {
      return t(field === "air_speed_ms" ? "fieldErrors.out_of_range_speed" : "fieldErrors.out_of_range_temp");
    }
    return t(code === "required" ? "fieldErrors.required" : "fieldErrors.invalid");
  }

  async function save() {
    if (inFlight.current) return; // sin doble envío, aunque dos clics lleguen antes del render
    setSaved(false);
    setError(null);
    const result = validateChecklist(
      { answers, ...measurements },
      checklist.items,
      SaveChecklistApiV1WorkOrdersWorkOrderIdChecklistPutBody,
      savedMeasurements.current,
    );
    setErrors(result.errors);
    if (!result.data) return;

    inFlight.current = true;
    setSubmitting(true);
    const sentSnapshot = snapshot(answers, measurements);
    const raw = await postRaw(
      `/api/v1/work-orders/${workOrderId}/checklist`,
      result.data,
      {
        fetch: (url, init) => fetch(url, init),
        readCookie: () => document.cookie,
        isOnline: () => navigator.onLine,
      },
      "PUT",
    );

    let next: ErrorKind | null = null;
    let refresh = false;
    if (raw.kind === "no_session") next = "unauthorized";
    else if (raw.kind === "offline") next = "offline";
    else if (raw.kind === "network_error") next = "server_error";
    else {
      const outcome = classifyChecklistResponse(raw.status, raw.body);
      switch (outcome.kind) {
        case "ok":
          refresh = true;
          setSaved(true);
          setSavedSnapshot(sentSnapshot);
          for (const field of MEASUREMENT_FIELDS) {
            if (field in result.data) savedMeasurements.current[field] = result.data[field] as number | null;
          }
          break;
        case "conflict":
          next = "conflict";
          refresh = true;
          break;
        case "checklist_locked":
          next = "checklist_locked";
          refresh = true;
          break;
        case "validation": {
          const fields = outcome.fields.filter((f): f is MeasurementField =>
            (MEASUREMENT_FIELDS as readonly string[]).includes(f),
          );
          if (fields.length > 0) setErrors(Object.fromEntries(fields.map((f) => [f, "invalid" as const])));
          else next = "validation";
          break;
        }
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

  const busy = submitting || refreshing;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="text-body-sm text-ink-muted">{t("intro")}</p>

      {checklist.items.map((item) => {
        const value = answers[item.code]!;
        const choices = item.response_type === "ok_incidencia_na" ? (["ok", "incident", "na"] as const) : (["ok", "incident"] as const);
        return (
          <fieldset key={item.code} className="min-w-0 space-y-2">
            <legend className="mb-2 font-semibold break-words">{checklistLabel(item.label, locale)}</legend>
            <div className="flex gap-2">
              {choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={value.result === choice}
                  onClick={() => setAnswer(item.code, { result: choice })}
                  className={`${CHOICE_BASE} ${value.result === choice ? CHOICE_ON : CHOICE_OFF}`}
                >
                  {t(`results.${choice}`)}
                </button>
              ))}
            </div>
            {value.result === "incident" && (
              <FormField
                id={`observation-${item.code}`}
                label={t("observation")}
                error={fieldMessage(answerKey(item.code))}
              >
                {(control) => (
                  <textarea
                    {...control}
                    className={TEXTAREA_CLASS}
                    value={value.observation}
                    maxLength={2000}
                    onChange={(event) => setAnswer(item.code, { observation: event.target.value })}
                  />
                )}
              </FormField>
            )}
            {value.result !== "incident" && errors[answerKey(item.code)] && (
              <p className="text-body-sm text-estado-alerta">{fieldMessage(answerKey(item.code))}</p>
            )}
          </fieldset>
        );
      })}

      <div className="space-y-3">
        <h3 className="font-heading text-base font-semibold">{t("measurementsTitle")}</h3>
        {MEASUREMENT_FIELDS.map((field) => (
          <FormField key={field} id={`measurement-${field}`} label={t(`measurements.${field}`)} error={fieldMessage(field, field)}>
            {(control) => (
              <input
                {...control}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={FIELD_CLASS}
                value={measurements[field]}
                onChange={(event) => setMeasurements((prev) => ({ ...prev, [field]: event.target.value }))}
              />
            )}
          </FormField>
        ))}
      </div>

      {saved && <ActionNotice>{t("saved")}</ActionNotice>}
      {error && (
        <FormAlert>
          <p>{t(`errors.${error}`)}</p>
          {error === "unauthorized" && (
            <Link href="/login" className={`${SECONDARY_LINK_CLASS} mt-2`}>
              {common("signIn")}
            </Link>
          )}
        </FormAlert>
      )}

      <Button type="submit" disabled={busy} className="w-full disabled:opacity-60">
        {busy ? t("saving") : t("save")}
      </Button>
    </form>
  );
}
