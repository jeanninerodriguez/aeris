// Errores nuevos de approve (el informe se genera al aprobar): cada uno con su mensaje, es y en.
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/manager/work-orders",
}));

import { ReviewActions } from "@/components/manager/ReviewActions";

const ORIGIN = "http://localhost:3000";
const APPROVE_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/approve`;
const FIX_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/request-fix`;
const LOCALES = ["es", "en"] as const;

beforeEach(() => {
  nav.refresh.mockClear();
  const patched = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  document.cookie = "aeris_csrf=csrf-tok; path=/";
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function returns(url: string, status: number, code: string) {
  server.use(
    http.post(url, () =>
      HttpResponse.json(
        { error: { code, message: "SECRETO-DE-LA-API", integrity_code: "not_canonical" } },
        { status },
      ),
    ),
  );
}

async function approve(locale: "es" | "en") {
  renderIntl(<ReviewActions id={WO_ID} status="pending_approval" canReview />, locale);
  const button = screen.getByRole("button", {
    name: catalogs[locale].WorkOrders.review.approve,
  }) as HTMLButtonElement;
  await userEvent.click(button);
  return { button, alert: await screen.findByRole("alert") };
}

const CASES = [
  [409, "signature_integrity_error"],
  [500, "report_generation_failed"],
  [503, "storage_unavailable"],
  [503, "report_busy"],
] as const;

describe.each(LOCALES)("errores de approve en %s", (locale) => {
  const messages = catalogs[locale];

  test.each(CASES)("%i %s: su mensaje, sin refresh y botón libre", async (status, code) => {
    returns(APPROVE_URL, status, code);
    const { button, alert } = await approve(locale);
    expect(alert.textContent).toBe(messages.WorkOrders.review.errors[code]);
    expect(alert.textContent).not.toBe(messages.Errors.server_error);
    expect(alert.textContent).not.toBe(messages.WorkOrders.review.errors.conflict);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(document.body.textContent).not.toContain("not_canonical");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("504 del proxy: avisa de la espera y vuelve a cargar el estado de la OT", async () => {
    returns(APPROVE_URL, 504, "api_timeout");
    const { alert } = await approve(locale);
    expect(alert.textContent).toBe(messages.WorkOrders.review.errors.approve_timeout);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("los cinco mensajes son distintos y dicen en qué queda la orden", () => {
    const keys = [...CASES.map(([, code]) => code), "approve_timeout"] as const;
    const texts = keys.map((key) => messages.WorkOrders.review.errors[key]);
    expect(new Set(texts).size).toBe(keys.length);
    const pending = locale === "es" ? /sigue pendiente de aprobación/ : /still pending approval/;
    // signature_integrity_error no dice en qué estado queda la orden (decisión de la fundadora):
    // dice que no se ha generado el informe.
    for (const [, code] of CASES) {
      if (code === "signature_integrity_error") continue;
      expect(messages.WorkOrders.review.errors[code]).toMatch(pending);
    }
    expect(messages.WorkOrders.review.errors.signature_integrity_error).toMatch(
      locale === "es" ? /No se ha generado el informe/ : /No report was generated/,
    );
    expect(texts.join(" ")).not.toMatch(/firma digital|digital signature|autom[aá]tic|legal/i);
  });
});

describe.each(LOCALES)("errores sin salida para el gerente en %s", (locale) => {
  const { review, report } = catalogs[locale].WorkOrders;

  test.each([
    ["review.errors.signature_integrity_error", review.errors.signature_integrity_error],
    ["review.errors.report_generation_failed", review.errors.report_generation_failed],
    ["report.download.errors.integrity", report.download.errors.integrity],
  ])("%s remite al equipo de Aeris y no a «soporte»", (_key, text) => {
    expect(text).not.toMatch(/soporte|support/i);
    expect(text).toMatch(locale === "es" ? /equipo de Aeris/ : /Aeris team/);
  });
});

describe("los códigos nuevos solo cambian approve", () => {
  test.each([
    [503, "storage_unavailable"],
    [504, "api_timeout"],
  ])("request-fix con %i %s sigue con el error estándar y sin refresh", async (status, code) => {
    returns(FIX_URL, status, code);
    renderIntl(<ReviewActions id={WO_ID} status="pending_approval" canReview />);
    const review = catalogs.es.WorkOrders.review;
    await userEvent.click(screen.getByRole("button", { name: review.requestFix }));
    await userEvent.type(screen.getByLabelText(review.fix.reason), "Motivo");
    await userEvent.click(screen.getByRole("checkbox", { name: review.fix.blocks.photos }));
    await userEvent.click(screen.getByRole("button", { name: review.fix.submit }));
    expect((await screen.findByRole("alert")).textContent).toBe(catalogs.es.Errors.server_error);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
