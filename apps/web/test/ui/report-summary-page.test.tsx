import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MeResponse, TechnicianOut } from "@aeris/api-client/model";
import { server } from "./server";
import { renderIntl } from "./helpers/intl";
import { WO_ID, makeChecklist, makeDetail, makeSession } from "./helpers/fixtures";
import { apiError, makeSignature } from "./helpers/signature";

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

import ManagerWorkOrderPage from "@/app/(app)/manager/work-orders/[id]/page";

// S7-B fase 1 (rojo). La página del gerente lee los GET que ya usa el técnico (checklist y firma)
// solo cuando el resumen se va a mostrar. La API ya permite ambos GET a admin y manager (misma
// empresa por RLS; 404 si es de otra). Con onUnhandledFrame:"error", una llamada que no debe
// ocurrir rompe el test.

const API = "http://api.test/api/v1";
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const TITLE = "Resumen del parte";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  server.use(
    http.get(`${API}/auth/me`, () => HttpResponse.json(makeSession(["manager"] as MeResponse["roles"]))),
    http.get(`${API}/technicians`, () => HttpResponse.json([ANA])),
  );
});

function mock(status: Parameters<typeof makeDetail>[0], checklist: () => Response, signature: () => Response) {
  const calls = { checklist: 0, signature: 0 };
  server.use(
    http.get(`${API}/work-orders/${WO_ID}`, () =>
      HttpResponse.json(makeDetail({ assigned_technician_id: ANA.id, ...status })),
    ),
    http.get(`${API}/work-orders/${WO_ID}/checklist`, () => {
      calls.checklist += 1;
      return checklist();
    }),
    http.get(`${API}/work-orders/${WO_ID}/signature`, () => {
      calls.signature += 1;
      return signature();
    }),
  );
  return calls;
}

async function renderDetail() {
  return renderIntl(await ManagerWorkOrderPage({ params: Promise.resolve({ id: WO_ID }) }));
}

const ok = () => HttpResponse.json(makeChecklist({ air_speed_ms: 2.3 }));
const signed = () => HttpResponse.json(makeSignature());

describe("página del gerente: lectura del checklist y la firma", () => {
  test.each(["pending_approval", "completed"] as const)("%s: lee ambos GET y pinta el resumen", async (status) => {
    const calls = mock({ status }, ok, signed);
    await renderDetail();
    expect(calls).toEqual({ checklist: 1, signature: 1 });
    const box = within(screen.getByRole("region", { name: TITLE }));
    expect(box.getByText("Filtros limpios")).toBeTruthy();
    expect(box.getByText("Marta Ruiz")).toBeTruthy();
  });

  test("subsanación (in_progress con unlocked_blocks): lee y pinta", async () => {
    const calls = mock({ status: "in_progress", unlocked_blocks: ["photos"] }, ok, signed);
    await renderDetail();
    expect(calls).toEqual({ checklist: 1, signature: 1 });
    expect(screen.getByRole("region", { name: TITLE })).toBeTruthy();
  });

  test.each(["pending", "assigned", "in_progress", "cancelled"] as const)(
    "%s sin subsanación: no se hace ninguna lectura extra y no hay resumen",
    async (status) => {
      const calls = mock({ status, unlocked_blocks: [] }, ok, signed);
      await renderDetail();
      expect(calls).toEqual({ checklist: 0, signature: 0 });
      expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
    },
  );

  test("404 checklist_not_found: «Sin checklist»; la firma se sigue mostrando", async () => {
    mock(
      { status: "pending_approval" },
      () => HttpResponse.json(apiError("checklist_not_found"), { status: 404 }),
      signed,
    );
    await renderDetail();
    const box = within(screen.getByRole("region", { name: TITLE }));
    expect(box.getByText("Sin checklist")).toBeTruthy();
    expect(box.getByText("Marta Ruiz")).toBeTruthy();
  });

  test("404 signature_not_found: «Sin conformidad del cliente»; el checklist se sigue mostrando", async () => {
    mock(
      { status: "pending_approval" },
      ok,
      () => HttpResponse.json(apiError("signature_not_found"), { status: 404 }),
    );
    await renderDetail();
    const box = within(screen.getByRole("region", { name: TITLE }));
    expect(box.getByText("Sin conformidad del cliente")).toBeTruthy();
    expect(box.getByText("Filtros limpios")).toBeTruthy();
  });

  test("un 500 en la firma no se disfraza de «Sin conformidad»: la página lanza", async () => {
    mock({ status: "pending_approval" }, ok, () => HttpResponse.json({}, { status: 500 }));
    await expect(ManagerWorkOrderPage({ params: Promise.resolve({ id: WO_ID }) })).rejects.toThrow("api_error_500");
  });

  test("el nombre del técnico sale de /technicians en el bloque de conformidad", async () => {
    mock({ status: "completed" }, ok, signed);
    await renderDetail();
    expect(within(screen.getByRole("region", { name: TITLE })).getByText("Ana Técnica")).toBeTruthy();
  });
});
