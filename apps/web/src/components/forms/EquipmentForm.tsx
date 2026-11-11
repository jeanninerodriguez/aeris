"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CreateEquipmentApiV1EquipmentPostBody } from "@aeris/api-client/zod";
import { Button } from "@/components/Button";
import { EQUIPMENT_FIELDS, validateEquipment, type EquipmentFormValues } from "@/lib/equipment";
import { FormBanner } from "./FormBanner";
import { FormField } from "./FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS } from "./styles";
import { useCreateForm } from "./useCreateForm";

const TYPOLOGIES = [
  "wall_split",
  "cassette",
  "ducted",
  "multisplit_vrv",
  "fancoil",
  "chiller",
  "ahu",
  "rooftop",
  "other",
] as const;

// installationId viene de la URL, ya comprobado en el servidor (UUID e instalación existente).
export function EquipmentForm({ installationId }: Readonly<{ installationId: string }>) {
  const t = useTranslations("Equipment");
  const f = useTranslations("Forms");
  const back = `/manager/installations/${installationId}`;
  const { form, onSubmit, submitting, banner, errorText } = useCreateForm<EquipmentFormValues>({
    defaultValues: {
      typology: "",
      brand: "",
      model: "",
      serial_number: "",
      location: "",
      periodicity_months: "",
    },
    validate: (values) => validateEquipment(values, installationId, CreateEquipmentApiV1EquipmentPostBody),
    endpoint: "/api/v1/equipment",
    classify: { fields: EQUIPMENT_FIELDS },
    redirectTo: () => back,
  });
  const { register } = form;
  const optional = f("optional");

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting} className="mt-6 space-y-4">
      {banner && <FormBanner kind={banner} backHref={back} />}

      <FormField id="typology" label={t("fields.typology")} error={errorText("typology")}>
        {(p) => (
          <select {...p} {...register("typology")} className={FIELD_CLASS}>
            <option value="">{f("choose")}</option>
            {TYPOLOGIES.map((value) => (
              <option key={value} value={value}>
                {t(`typology.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField id="brand" label={t("fields.brand")} optionalLabel={optional} error={errorText("brand")}>
        {(p) => <input {...p} {...register("brand")} type="text" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="model" label={t("fields.model")} optionalLabel={optional} error={errorText("model")}>
        {(p) => <input {...p} {...register("model")} type="text" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="serial_number" label={t("fields.serial_number")} optionalLabel={optional} error={errorText("serial_number")}>
        {(p) => <input {...p} {...register("serial_number")} type="text" spellCheck={false} className={FIELD_CLASS} />}
      </FormField>

      <FormField id="location" label={t("fields.location")} optionalLabel={optional} error={errorText("location")}>
        {(p) => <input {...p} {...register("location")} type="text" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="periodicity_months" label={t("fields.periodicity_months")} optionalLabel={optional} error={errorText("periodicity_months")}>
        {(p) => (
          <>
            <input
              {...p}
              {...register("periodicity_months")}
              type="text"
              inputMode="numeric"
              className={FIELD_CLASS}
            />
            <p className="mt-1 text-caption text-ink-muted">{t("periodicityHint")}</p>
          </>
        )}
      </FormField>

      <div className="flex flex-col gap-3 pt-2 sm:flex-row-reverse">
        <Button type="submit" disabled={submitting} className="disabled:opacity-70 sm:min-w-40">
          {submitting ? f("saving") : f("save")}
        </Button>
        <Link href={back} className={SECONDARY_LINK_CLASS}>
          {f("cancel")}
        </Link>
      </div>
    </form>
  );
}
