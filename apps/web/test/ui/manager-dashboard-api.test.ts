import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { makeItem } from "./helpers/fixtures";

// Solo se simula lo que depende de Next; el resto (api-client generado, requestInit...) es real.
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
}));

import { getDashboardWorkOrders } from "@/lib/api-server";

const LIST_URL = "http://api.test/api/v1/work-orders";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

type Status = "pending" | "assigned" | "in_progress" | "pending_approval";

// Simula el listado: `total` por estado; cada página devuelve `limit` filas (o las que queden).
function mockList(totals: Partial<Record<Status, number>>) {
  const calls: Array<{ status: string | null; limit: number; offset: number; cookie: string | null }> = [];
  server.use(
    http.get(LIST_URL, ({ request }) => {
      const url = new URL(request.url);
      const status = url.searchParams.get("status") as Status;
      const limit = Number(url.searchParams.get("limit"));
      const offset = Number(url.searchParams.get("offset"));
      calls.push({ status, limit, offset, cookie: request.headers.get("cookie") });
      const total = totals[status] ?? 0;
      const count = Math.max(0, Math.min(limit, total - offset));
      const items = Array.from({ length: count }, (_, i) => makeItem({ id: `${status}-${offset + i}`, status }));
      return HttpResponse.json({ items, limit, offset, total });
    }),
  );
  return calls;
}

describe("getDashboardWorkOrders", () => {
  test("pide solo los cuatro estados abiertos, de 100 en 100 y con la cookie", async () => {
    const calls = mockList({ pending: 4, assigned: 3, in_progress: 2, pending_approval: 1 });
    const result = await getDashboardWorkOrders();
    expect(calls.map((c) => c.status).sort()).toEqual(["assigned", "in_progress", "pending", "pending_approval"]);
    expect(calls.every((c) => c.limit === 100 && c.offset === 0)).toBe(true);
    expect(calls.every((c) => c.cookie === "aeris_session=tok-123")).toBe(true);
    expect(result.items).toHaveLength(10);
    expect(result.totals).toEqual({ pending: 4, assigned: 3, in_progress: 2, pending_approval: 1 });
    expect(result.truncated).toBe(false);
  });

  test("conserva a los técnicos y a las OT sin técnico: no filtra por usuario", async () => {
    server.use(
      http.get(LIST_URL, ({ request }) => {
        const status = new URL(request.url).searchParams.get("status") as Status;
        const items = [makeItem({ id: status, status, assigned_technician_id: null })];
        return HttpResponse.json({ items, limit: 100, offset: 0, total: 1 });
      }),
    );
    expect((await getDashboardWorkOrders()).items).toHaveLength(4);
  });

  test("recorre varias páginas hasta el total", async () => {
    const calls = mockList({ assigned: 250 });
    const result = await getDashboardWorkOrders();
    expect(calls.filter((c) => c.status === "assigned").map((c) => c.offset)).toEqual([0, 100, 200]);
    expect(result.items).toHaveLength(250);
    expect(result.truncated).toBe(false);
  });

  test("con un estado de más de 10 páginas: se detiene, marca truncated y el total sigue exacto", async () => {
    const calls = mockList({ pending: 5000, assigned: 2 });
    const result = await getDashboardWorkOrders();
    expect(calls.filter((c) => c.status === "pending")).toHaveLength(10);
    expect(result.items).toHaveLength(1002);
    expect(result.totals.pending).toBe(5000);
    expect(result.totals.assigned).toBe(2);
    expect(result.truncated).toBe(true);
  });

  test("justo 1000 de un estado no es truncado", async () => {
    mockList({ in_progress: 1000 });
    expect((await getDashboardWorkOrders()).truncated).toBe(false);
  });

  test("401 va a /login; 403 a not found", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 401 })));
    await expect(getDashboardWorkOrders()).rejects.toThrow("REDIRECT:/login");
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 403 })));
    await expect(getDashboardWorkOrders()).rejects.toThrow("NOT_FOUND");
  });

  test("si falla un solo estado, lanza: nunca ceros falsos", async () => {
    server.use(
      http.get(LIST_URL, ({ request }) => {
        const status = new URL(request.url).searchParams.get("status");
        return status === "in_progress"
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ items: [], limit: 100, offset: 0, total: 0 });
      }),
    );
    await expect(getDashboardWorkOrders()).rejects.toThrow("api_error_500");
  });
});
