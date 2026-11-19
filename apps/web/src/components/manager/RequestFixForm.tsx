"use client";

import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { Button } from "@/components/Button";
import { FormField } from "@/components/forms/FormField";
import { SECONDARY_LINK_CLASS, TEXTAREA_CLASS } from "@/components/forms/styles";
import { validationResolver } from "@/lib/form-resolver";
import {
  REVIEW_BLOCKS,
  validateRequestFix,
  type RequestFixResult,
  type RequestFixValues,
} from "@/lib/review-work-order";

type Props = {
  // Cuerpo ya validado y recortado, listo para enviar.
  send: (body: NonNullable<RequestFixResult["data"]>) => Promise<void>;
  // Bloqueo compartido de doble envío (vive en el padre, que también tiene el botón Aprobar).
  guard: (task: () => Promise<void>) => Promise<void>;
  busy: boolean;
  onCancel: () => void;
};

// Motivo y bloques que el técnico podrá corregir. Ninguna casilla viene marcada.
export function RequestFixForm({ send, guard, busy, onCancel }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.review");
  const fieldErrors = useTranslations("Forms.fieldErrors");
  const form = useForm<RequestFixValues>({
    defaultValues: { reason: "", unlocked_blocks: [] },
    resolver: validationResolver<RequestFixValues>(validateRequestFix),
  });

  async function submitValid(values: RequestFixValues) {
    const { data } = validateRequestFix(values);
    if (data) await send(data);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void guard(() => form.handleSubmit(submitValid)());
  }

  const reasonCode = form.formState.errors.reason?.message;
  const reasonError =
    reasonCode === "too_long" ? t("fix.errors.reason_too_long") : reasonCode ? fieldErrors("required") : undefined;
  const blocksError = form.formState.errors.unlocked_blocks?.message ? t("fix.errors.blocks_required") : undefined;

  return (
    <form id="request-fix-form" onSubmit={onSubmit} noValidate aria-busy={busy} className="mt-4 space-y-4">
      <FormField id="reason" label={t("fix.reason")} error={reasonError}>
        {(p) => <textarea {...p} {...form.register("reason")} rows={4} className={TEXTAREA_CLASS} />}
      </FormField>

      <fieldset aria-describedby={blocksError ? "unlocked-blocks-error" : undefined}>
        <legend className="text-body-sm font-semibold">{t("fix.blocksLegend")}</legend>
        <div className="mt-1 space-y-1">
          {REVIEW_BLOCKS.map((block) => (
            <label key={block} className="touch-target flex items-center gap-3 text-body">
              <input type="checkbox" value={block} {...form.register("unlocked_blocks")} className="h-5 w-5" />
              {t(`fix.blocks.${block}`)}
            </label>
          ))}
        </div>
        {blocksError && (
          <p id="unlocked-blocks-error" className="mt-1 text-body-sm text-estado-alerta">
            {blocksError}
          </p>
        )}
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" disabled={busy} className="w-full disabled:opacity-60 sm:w-auto sm:min-w-40">
          {busy ? t("fix.submitting") : t("fix.submit")}
        </Button>
        <button type="button" onClick={onCancel} disabled={busy} className={`${SECONDARY_LINK_CLASS} disabled:opacity-60`}>
          {t("fix.cancel")}
        </button>
      </div>
    </form>
  );
}
