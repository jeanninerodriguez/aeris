"use client";

import { useTranslations } from "next-intl";
import { CreateCustomerApiV1CustomersPostBody } from "@aeris/api-client/zod";
import { Button } from "@/components/Button";
import { CUSTOMER_FIELDS, validateCustomer, type CustomerFormValues } from "@/lib/customers";
import { FormBanner } from "./FormBanner";
import { FormField } from "./FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS } from "./styles";
import { useCreateForm } from "./useCreateForm";
import Link from "next/link";

const TYPES = ["company", "individual"] as const;
const LANGUAGES = ["es", "en"] as const;
const BACK = "/manager/customers";

export function CustomerForm() {
  const t = useTranslations("Customers");
  const f = useTranslations("Forms");
  const { form, onSubmit, submitting, banner, errorText } = useCreateForm<CustomerFormValues>({
    defaultValues: {
      type: "company",
      name: "",
      tax_id: "",
      contact_name: "",
      contact_phone: "",
      contact_email: "",
      report_language: "es",
    },
    validate: (values) => validateCustomer(values, CreateCustomerApiV1CustomersPostBody),
    endpoint: "/api/v1/customers",
    classify: { fields: CUSTOMER_FIELDS, taxIdConflict: true },
    redirectTo: (id) => `/manager/customers/${id}`,
  });
  const { register } = form;
  const optional = f("optional");

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting} className="mt-6 space-y-4">
      {banner && <FormBanner kind={banner} backHref={BACK} />}

      <FormField id="type" label={t("fields.type")} error={errorText("type")}>
        {(p) => (
          <select {...p} {...register("type")} className={FIELD_CLASS}>
            {TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`type.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField id="name" label={t("fields.name")} error={errorText("name")}>
        {(p) => (
          <input {...p} {...register("name")} type="text" autoComplete="organization" className={FIELD_CLASS} />
        )}
      </FormField>

      <FormField id="tax_id" label={t("fields.tax_id")} optionalLabel={optional} error={errorText("tax_id")}>
        {(p) => (
          <input
            {...p}
            {...register("tax_id")}
            type="text"
            autoCapitalize="characters"
            spellCheck={false}
            className={FIELD_CLASS}
          />
        )}
      </FormField>

      <FormField
        id="contact_name"
        label={t("fields.contact_name")}
        optionalLabel={optional}
        error={errorText("contact_name")}
      >
        {(p) => <input {...p} {...register("contact_name")} type="text" autoComplete="name" className={FIELD_CLASS} />}
      </FormField>

      <FormField
        id="contact_phone"
        label={t("fields.contact_phone")}
        optionalLabel={optional}
        error={errorText("contact_phone")}
      >
        {(p) => (
          <input {...p} {...register("contact_phone")} type="tel" inputMode="tel" autoComplete="tel" className={FIELD_CLASS} />
        )}
      </FormField>

      <FormField
        id="contact_email"
        label={t("fields.contact_email")}
        optionalLabel={optional}
        error={errorText("contact_email")}
      >
        {(p) => (
          <input
            {...p}
            {...register("contact_email")}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            className={FIELD_CLASS}
          />
        )}
      </FormField>

      <FormField id="report_language" label={t("fields.report_language")} error={errorText("report_language")}>
        {(p) => (
          <select {...p} {...register("report_language")} className={FIELD_CLASS}>
            {LANGUAGES.map((value) => (
              <option key={value} value={value}>
                {t(`language.${value}`)}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <div className="flex flex-col gap-3 pt-2 sm:flex-row-reverse">
        <Button type="submit" disabled={submitting} className="disabled:opacity-70 sm:min-w-40">
          {submitting ? f("saving") : f("save")}
        </Button>
        <Link href={BACK} className={SECONDARY_LINK_CLASS}>
          {f("cancel")}
        </Link>
      </div>
    </form>
  );
}
