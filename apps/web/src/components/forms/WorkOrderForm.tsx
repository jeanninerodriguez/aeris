"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CreateWorkOrderApiV1WorkOrdersPostBody } from "@aeris/api-client/zod";
import type { EquipmentOut } from "@aeris/api-client/model";
import { Button } from "@/components/Button";
import {
  NEW_WORK_ORDER_FIELDS,
  validateNewWorkOrder,
  type NewWorkOrderFormValues,
} from "@/lib/new-work-order";
import { FormBanner } from "./FormBanner";
import { FormField } from "./FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS, TEXTAREA_CLASS } from "./styles";
import { useCreateForm } from "./useCreateForm";

const TYPES = ["preventive", "corrective", "installation"] as const;
const CRITICALITIES = ["low", "medium", "high"] as const;
const BACK = "/manager/work-orders";

type Props = { installationId: string; equipment: readonly EquipmentOut[] };

// Crea la OT (nace pendiente) y lleva a su detalle; la asignación es un paso aparte. Solo se
// ofrecen los equipos de la instalación elegida, aunque llegue alguno de otra.
export function WorkOrderForm({ installationId, equipment }: Readonly<Props>) {
  const t = useTranslations("WorkOrders.create");
  const wo = useTranslations("WorkOrders");
  const typology = useTranslations("Equipment.typology");
  const f = useTranslations("Forms");
  const offered = equipment.filter((item) => item.installation_id === installationId);
  const offeredIds = offered.map((item) => item.id);

  const { form, onSubmit, submitting, banner, errorText } = useCreateForm<NewWorkOrderFormValues>({
    defaultValues: {
      type: "",
      equipment_ids: [],
      involves_refrigerant: "",
      has_checklist: "",
      criticality: "",
      reason: "",
      description: "",
    },
    validate: (values) =>
      validateNewWorkOrder(values, installationId, offeredIds, CreateWorkOrderApiV1WorkOrdersPostBody),
    endpoint: "/api/v1/work-orders",
    classify: { fields: NEW_WORK_ORDER_FIELDS },
    redirectTo: (id) => `/manager/work-orders/${id}`,
  });
  const { register } = form;
  const selected = form.watch("equipment_ids");
  const optional = f("optional");

  function toggle(id: string, checked: boolean) {
    const next = checked ? [...selected, id] : selected.filter((value) => value !== id);
    form.setValue("equipment_ids", next, { shouldValidate: form.formState.isSubmitted });
  }

  function yesNo(field: "involves_refrigerant" | "has_checklist", label: string) {
    const error = errorText(field);
    return (
      <fieldset aria-describedby={error ? `${field}-error` : undefined}>
        <legend className="text-body-sm font-semibold">{label}</legend>
        <div className="mt-1 flex gap-6">
          {(["yes", "no"] as const).map((answer) => (
            <label key={answer} className="touch-target inline-flex items-center gap-2">
              <input type="radio" value={answer} {...register(field)} />
              {wo(answer)}
            </label>
          ))}
        </div>
        {error && (
          <p id={`${field}-error`} className="mt-1 text-body-sm text-estado-alerta">
            {error}
          </p>
        )}
      </fieldset>
    );
  }

  const equipmentError = errorText("equipment_ids");

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting} className="mt-6 space-y-4">
      {banner && <FormBanner kind={banner} backHref={BACK} />}

      <FormField id="type" label={t("fields.type")} error={errorText("type")}>
        {(p) => (
          <select {...p} {...register("type")} className={FIELD_CLASS}>
            <option value="">{f("choose")}</option>
            {TYPES.map((value) => (
              <option key={value} value={value}>
                {wo(`type.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <fieldset aria-describedby={equipmentError ? "equipment_ids-error" : undefined}>
        <legend className="text-body-sm font-semibold">{t("fields.equipment")}</legend>
        <ul className="mt-1 space-y-1">
          {offered.map((item) => (
            <li key={item.id}>
              <label className="touch-target inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={(event) => toggle(item.id, event.target.checked)}
                />
                <span className="break-words">
                  {[typology(item.typology), [item.brand, item.model].filter(Boolean).join(" "), item.location]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {equipmentError && (
          <p id="equipment_ids-error" className="mt-1 text-body-sm text-estado-alerta">
            {equipmentError}
          </p>
        )}
      </fieldset>

      {yesNo("involves_refrigerant", t("fields.refrigerant"))}
      {yesNo("has_checklist", t("fields.checklist"))}

      <FormField id="criticality" label={t("fields.criticality")} optionalLabel={optional} error={errorText("criticality")}>
        {(p) => (
          <select {...p} {...register("criticality")} className={FIELD_CLASS}>
            <option value="">{f("choose")}</option>
            {CRITICALITIES.map((value) => (
              <option key={value} value={value}>
                {t(`criticality.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField id="reason" label={t("fields.reason")} optionalLabel={optional} error={errorText("reason")}>
        {(p) => <textarea {...p} {...register("reason")} className={TEXTAREA_CLASS} />}
      </FormField>

      <FormField id="description" label={t("fields.description")} optionalLabel={optional} error={errorText("description")}>
        {(p) => <textarea {...p} {...register("description")} className={TEXTAREA_CLASS} />}
      </FormField>

      <div className="flex flex-col gap-3 pt-2 sm:flex-row-reverse">
        <Button type="submit" disabled={submitting} className="disabled:opacity-70 sm:min-w-40">
          {submitting ? f("saving") : t("submit")}
        </Button>
        <Link href={BACK} className={SECONDARY_LINK_CLASS}>
          {f("cancel")}
        </Link>
      </div>
    </form>
  );
}
