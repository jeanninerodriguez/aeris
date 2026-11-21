import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { installCanvas } from "./helpers/canvas";
import { makeSignature } from "./helpers/signature";
import { WO_ID, makeChecklist, makeDetail, makeSession } from "./helpers/fixtures";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "aeris_session" ? { value: "tok-123" } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import TechnicianWorkOrderPage from "@/app/(app)/technician/work-orders/[id]/page";

const es = catalogs.es;
const API = "http://api.test/api/v1";
const err = (code: string) => ({ error: { code, message: "x", request_id: "r" } });

beforeEach(() => {
  installCanvas();
  vi.stubEnv("API_URL", "http://api.test");
  server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(makeSession(["technician"]))));
});

async function renderPage() {
  const element = await TechnicianWorkOrderPage({ params: Promise.resolve({ id: WO_ID }) });
  return renderIntl(element);
}

function mock(
  status: "in_progress" | "pending_approval",
  checklist: { status: number; body: unknown },
  signature: { status: number; body: unknown } = { status: 404, body: err("signature_not_found") },
) {
  server.use(
    http.get(`${API}/work-orders/${WO_ID}/signature`, () =>
      HttpResponse.json(signature.body as Record<string, unknown>, { status: signature.status }),
    ),
    http.get(`${API}/work-orders/${WO_ID}`, () => HttpResponse.json(makeDetail({ status }))),
    http.get(`${API}/work-orders/${WO_ID}/checklist`, () =>
      HttpResponse.json(checklist.body as Record<string, unknown>, { status: checklist.status }),
    ),
  );
}

describe("detalle de OT del técnico con checklist", () => {
  test("con checklist: la sección aparece debajo del detalle y es editable en ejecución", async () => {
    mock("in_progress", { status: 200, body: makeChecklist() });
    await renderPage();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hotel Mar");
    expect(screen.getByRole("heading", { level: 2, name: es.Checklist.title })).toBeTruthy();
    expect(screen.getByRole("button", { name: es.Checklist.save })).toBeTruthy();
  });

  test("fuera de ejecución: la sección sale en solo lectura", async () => {
    mock("pending_approval", { status: 200, body: makeChecklist() });
    await renderPage();
    expect(screen.getByRole("heading", { level: 2, name: es.Checklist.title })).toBeTruthy();
    expect(screen.queryByRole("button", { name: es.Checklist.save })).toBeNull();
  });

  test("sin checklist (404 checklist_not_found): no hay sección y el detalle se ve", async () => {
    mock("in_progress", { status: 404, body: err("checklist_not_found") });
    await renderPage();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hotel Mar");
    expect(screen.queryByRole("heading", { name: es.Checklist.title })).toBeNull();
  });

  test("con firma guardada: la página muestra el resumen de la conformidad sin canvas", async () => {
    mock("in_progress", { status: 200, body: makeChecklist() }, { status: 200, body: makeSignature() });
    await renderPage();
    expect(screen.getByRole("heading", { name: "Conformidad con la intervención" })).toBeTruthy();
    expect(screen.getByText("Marta Ruiz", { exact: false })).toBeTruthy();
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(screen.queryByRole("button", { name: es.Checklist.save })).toBeNull();
  });

  test("404 de otra cosa en el checklist: notFound", async () => {
    mock("in_progress", { status: 404, body: err("work_order_not_found") });
    await expect(renderPage()).rejects.toThrow("NOT_FOUND");
  });

  test("error 500 del checklist: lanza el error estándar", async () => {
    mock("in_progress", { status: 500, body: err("internal") });
    await expect(renderPage()).rejects.toThrow("api_error_500");
  });
});
