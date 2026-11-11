"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path } from "react-hook-form";
import type { ClassifyOptions } from "@/lib/create-response";
import { fieldMessageKey } from "@/lib/forms";
import { validationResolver } from "@/lib/form-resolver";
import { postJson } from "@/lib/submit";
import type { BannerKind } from "./FormBanner";

type Config<V extends FieldValues> = {
  defaultValues: DefaultValues<V>;
  // Valida y normaliza; `data` es el cuerpo que se envía.
  validate: (values: V) => { data?: Record<string, unknown>; errors: Partial<Record<string, string>> };
  endpoint: string;
  classify: ClassifyOptions;
  redirectTo: (id: string) => string;
};

// Lógica común de los formularios de alta: react-hook-form, envío por el proxy con CSRF y reparto
// del resultado entre errores de campo, aviso general y redirección a la ficha creada.
export function useCreateForm<V extends FieldValues>(config: Config<V>) {
  const t = useTranslations("Forms.fieldErrors");
  const router = useRouter();
  const [banner, setBanner] = useState<BannerKind | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<V>({
    defaultValues: config.defaultValues,
    resolver: validationResolver<V>(config.validate),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (submitting) return;
    const { data } = config.validate(values);
    if (!data) return;
    setSubmitting(true);
    setBanner(null);

    const outcome = await postJson(config.endpoint, data, config.classify, {
      fetch: (url, init) => fetch(url, init),
      readCookie: () => document.cookie,
      isOnline: () => navigator.onLine,
    });

    switch (outcome.kind) {
      case "created":
        router.push(config.redirectTo(outcome.id));
        return; // se mantiene «guardando» hasta que cambie la página
      case "conflict_tax_id":
        form.setError(
          "tax_id" as Path<V>,
          { type: "server", message: "tax_id_exists" },
          { shouldFocus: true },
        );
        break;
      case "validation":
        if (outcome.fields.length === 0) setBanner("validation");
        outcome.fields.forEach((field, index) =>
          form.setError(
            field as Path<V>,
            { type: "server", message: "invalid" },
            { shouldFocus: index === 0 },
          ),
        );
        break;
      case "unauthorized":
      case "no_session":
        setBanner("session");
        break;
      default:
        setBanner(outcome.kind);
    }
    setSubmitting(false);
  });

  // Texto traducido del error de un campo (el `message` de react-hook-form lleva un código).
  function errorText(field: Path<V>): string | undefined {
    const code = form.formState.errors[field]?.message;
    return typeof code === "string" ? t(fieldMessageKey(field, code)) : undefined;
  }

  return { form, onSubmit, submitting, banner, errorText };
}
