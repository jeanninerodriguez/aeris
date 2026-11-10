"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { LoginApiV1AuthLoginPostBody, MeApiV1AuthMeGetResponse } from "@aeris/api-client/zod";
import { applyUserLocale } from "@/i18n/actions";
import { homePathForRoles } from "@/lib/access";
import { classifyLoginResponse, showsAdminHelp, validateLogin, type LoginFieldErrors } from "@/lib/login";

type FormError = "invalid_credentials" | "server_error" | "offline" | null;

const FIELD_CLASS =
  "touch-target mt-1 block w-full rounded-md border border-border-control bg-surface-raised px-3 text-body text-ink";

export function LoginForm() {
  const t = useTranslations("Login");
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<FormError>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = new FormData(event.currentTarget);
    const { data, errors } = validateLogin(
      { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") },
      LoginApiV1AuthLoginPostBody,
    );
    setFieldErrors(errors);
    setFormError(null);
    if (!data) {
      (errors.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(data),
      });
      const body: unknown = await response.json().catch(() => undefined);
      const code = (body as { error?: { code?: string } } | undefined)?.error?.code;
      const outcome = classifyLoginResponse(response.status, code);
      if (outcome === "success") {
        const me = MeApiV1AuthMeGetResponse.parse(body);
        await applyUserLocale(me.user.language);
        router.replace(homePathForRoles(me.roles) ?? "/");
        router.refresh();
        return; // se mantiene «enviando» hasta que cambie la página
      }
      setFormError(outcome);
    } catch {
      setFormError(navigator.onLine ? "server_error" : "offline");
    }
    setSubmitting(false);
    passwordRef.current?.focus();
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={submitting} className="mt-6 space-y-4">
      {formError && (
        <div
          role="alert"
          className="rounded-md border border-estado-alerta bg-estado-alerta-fondo p-3 text-body-sm text-estado-alerta"
        >
          <p>{t(`errors.${formError}`)}</p>
          {showsAdminHelp(formError) && <p className="mt-2">{t("errors.invalid_credentials_help")}</p>}
        </div>
      )}

      <div>
        <label htmlFor="email" className="text-body-sm font-semibold">
          {t("email")}
        </label>
        <input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? "email-error" : undefined}
          className={FIELD_CLASS}
        />
        {fieldErrors.email && (
          <p id="email-error" className="mt-1 text-body-sm text-estado-alerta">
            {t(`fieldErrors.email.${fieldErrors.email}`)}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="password" className="text-body-sm font-semibold">
          {t("password")}
        </label>
        <input
          ref={passwordRef}
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={fieldErrors.password ? true : undefined}
          aria-describedby={fieldErrors.password ? "password-error" : undefined}
          className={FIELD_CLASS}
        />
        {fieldErrors.password && (
          <p id="password-error" className="mt-1 text-body-sm text-estado-alerta">
            {t(`fieldErrors.password.${fieldErrors.password}`)}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="touch-target w-full rounded-md bg-action px-4 text-body font-semibold text-on-action disabled:opacity-70"
      >
        {submitting ? t("submitting") : t("submit")}
      </button>
    </form>
  );
}
