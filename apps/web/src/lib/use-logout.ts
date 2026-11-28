import { useRouter } from "next/navigation";
import { useState } from "react";
import { CSRF_HEADER, readCsrfToken } from "@/lib/csrf";
import { classifyLogoutResponse } from "@/lib/login";

export type LogoutState = "idle" | "working" | "failed" | "offline";

export function useLogout() {
  const router = useRouter();
  const [state, setState] = useState<LogoutState>("idle");

  async function logout() {
    if (state === "working") return;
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

  return { state, logout };
}
