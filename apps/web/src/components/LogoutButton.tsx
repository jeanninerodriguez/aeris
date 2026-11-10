"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CSRF_HEADER, readCsrfToken } from "@/lib/csrf";
import { classifyLogoutResponse } from "@/lib/login";

type State = "idle" | "working" | "failed" | "offline";

export function LogoutButton() {
  const t = useTranslations("Shell");
  const router = useRouter();
  const [state, setState] = useState<State>("idle");

  async function logout() {
    setState("working");
    const headers: Record<string, string> = {};
    const token = readCsrfToken(document.cookie);
    if (token) headers[CSRF_HEADER] = token;
    try {
      const response = await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers,
        credentials: "same-origin",
      });
      if (classifyLogoutResponse(response.status) === "done") {
        router.replace("/login");
        router.refresh();
        return;
      }
      setState("failed");
    } catch {
      setState(navigator.onLine ? "failed" : "offline");
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 md:items-end">
      <button
        type="button"
        onClick={logout}
        disabled={state === "working"}
        aria-busy={state === "working"}
        className="touch-target rounded-md border border-border-control px-4 text-body font-semibold text-ink disabled:opacity-70"
      >
        {state === "working" ? t("loggingOut") : t("logout")}
      </button>
      {(state === "failed" || state === "offline") && (
        <p role="alert" className="text-body-sm text-estado-alerta">
          {t(state === "offline" ? "logoutOffline" : "logoutFailed")}
        </p>
      )}
    </div>
  );
}
