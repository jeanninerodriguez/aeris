"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CSRF_HEADER, readCsrfToken } from "@/lib/csrf";
import { classifyLogoutResponse } from "@/lib/login";
import { LogOutIcon } from "./icons";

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
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={logout}
        disabled={state === "working"}
        aria-busy={state === "working"}
        className="touch-target flex w-full items-center gap-2 rounded-md px-2 text-left text-body-sm text-ink hover:bg-surface disabled:opacity-70"
      >
        <span className="inline-flex text-estado-alerta">
          <LogOutIcon />
        </span>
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
