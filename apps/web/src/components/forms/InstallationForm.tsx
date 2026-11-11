"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CreateInstallationApiV1InstallationsPostBody } from "@aeris/api-client/zod";
import { Button } from "@/components/Button";
import {
  INSTALLATION_FIELDS,
  validateInstallation,
  type InstallationFormValues,
} from "@/lib/installations";
import { FormBanner } from "./FormBanner";
import { FormField } from "./FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS, TEXTAREA_CLASS } from "./styles";
import { useCreateForm } from "./useCreateForm";

const BUILDING_USES = ["residential", "commercial", "industrial", "other"] as const;

// customerId viene de la URL, ya comprobado en el servidor (UUID y cliente existente).
export function InstallationForm({ customerId }: Readonly<{ customerId: string }>) {
  const t = useTranslations("Installations");
  const f = useTranslations("Forms");
  const back = `/manager/customers/${customerId}`;
  const { form, onSubmit, submitting, banner, errorText } = useCreateForm<InstallationFormValues>({
    defaultValues: {
      name: "",
      address_line: "",
      postal_code: "",
      city: "",
      province: "",
      building_use: "",
      contact_name: "",
      contact_phone: "",
      access_notes: "",
      contract_text: "",
    },
    validate: (values) =>
      validateInstallation(values, customerId, CreateInstallationApiV1InstallationsPostBody),
    endpoint: "/api/v1/installations",
    classify: { fields: INSTALLATION_FIELDS },
    redirectTo: (id) => `/manager/installations/${id}`,
  });
  const { register } = form;
  const optional = f("optional");

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting} className="mt-6 space-y-4">
      {banner && <FormBanner kind={banner} backHref={back} />}

      <FormField id="name" label={t("fields.name")} error={errorText("name")}>
        {(p) => <input {...p} {...register("name")} type="text" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="address_line" label={t("fields.address_line")} error={errorText("address_line")}>
        {(p) => (
          <input {...p} {...register("address_line")} type="text" autoComplete="street-address" className={FIELD_CLASS} />
        )}
      </FormField>

      <FormField id="postal_code" label={t("fields.postal_code")} optionalLabel={optional} error={errorText("postal_code")}>
        {(p) => (
          <input {...p} {...register("postal_code")} type="text" inputMode="numeric" autoComplete="postal-code" className={FIELD_CLASS} />
        )}
      </FormField>

      <FormField id="city" label={t("fields.city")} optionalLabel={optional} error={errorText("city")}>
        {(p) => <input {...p} {...register("city")} type="text" autoComplete="address-level2" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="province" label={t("fields.province")} optionalLabel={optional} error={errorText("province")}>
        {(p) => <input {...p} {...register("province")} type="text" autoComplete="address-level1" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="building_use" label={t("fields.building_use")} error={errorText("building_use")}>
        {(p) => (
          <select {...p} {...register("building_use")} className={FIELD_CLASS}>
            <option value="">{f("choose")}</option>
            {BUILDING_USES.map((value) => (
              <option key={value} value={value}>
                {t(`buildingUse.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField id="contact_name" label={t("fields.contact_name")} optionalLabel={optional} error={errorText("contact_name")}>
        {(p) => <input {...p} {...register("contact_name")} type="text" className={FIELD_CLASS} />}
      </FormField>

      <FormField id="contact_phone" label={t("fields.contact_phone")} optionalLabel={optional} error={errorText("contact_phone")}>
        {(p) => (
          <input {...p} {...register("contact_phone")} type="tel" inputMode="tel" autoComplete="tel" className={FIELD_CLASS} />
        )}
      </FormField>

      <FormField id="access_notes" label={t("fields.access_notes")} optionalLabel={optional} error={errorText("access_notes")}>
        {(p) => <textarea {...p} {...register("access_notes")} rows={3} className={TEXTAREA_CLASS} />}
      </FormField>

      <FormField id="contract_text" label={t("fields.contract_text")} optionalLabel={optional} error={errorText("contract_text")}>
        {(p) => <textarea {...p} {...register("contract_text")} rows={3} className={TEXTAREA_CLASS} />}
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
