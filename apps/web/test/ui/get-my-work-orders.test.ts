import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { OTHER_USER_ID, USER_ID, WO_ID, makeDetail, makeItem } from "./helpers/fixtures";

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

import { getMyWorkOrders, getWorkOrder } from "@/lib/api-server";

const LIST_URL = "http://api.test/api/v1/work-orders";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

type Totals = Partial<Record<"assigned" | "in_progress" | "pending_approval", number>>;

// Simula el listado: `total` por estado; cada página devuelve `limit` filas (o las que queden).
// La mitad de las filas es de otro técnico.
function mockList(totals: Totals) {
  const calls: Array<{ status: string | null; limit: number; offset: number; cookie: string | null }> = [];
  server.use(
    http.get(LIST_URL, ({ request }) => {
      const url = new URL(request.url);
      const status = url.searchParams.get("status");
      const limit = Number(url.searchParams.get("limit"));
      const offset = Number(url.searchParams.get("offset"));
      calls.push({ status, limit, offset, cookie: request.headers.get("cookie") });
      const total = totals[status as keyof Totals] ?? 0;
      const count = Math.max(0, Math.min(limit, total - offset));
      const items = Array.from({ length: count }, (_, i) =>
        makeItem({
          id: `${status}-${offset + i}`,
          status: status as "assigned",
          assigned_technician_id: (offset + i) % 2 === 0 ? USER_ID : OTHER_USER_ID,
        }),
      );
      return HttpResponse.json({ items, limit, offset, total });
    }),
  );
  return calls;
}

describe("getMyWorkOrders", () => {
  test("pide solo assigned, in_progress y pending_approval, de 100 en 100, con la cookie", async () => {
    const calls = mockList({ assigned: 3, in_progress: 2, pending_approval: 1 });
    const result = await getMyWorkOrders(USER_ID);
    expect(calls.map((c) => c.status).sort()).toEqual(["assigned", "in_progress", "pending_approval"]);
    expect(calls.every((c) => c.limit === 100 && c.offset === 0)).toBe(true);
    expect(calls.every((c) => c.cookie === "aeris_session=tok-123")).toBe(true);
    expect(result.truncated).toBe(false);
  });

  test("filtra en el servidor de la web por assigned_technician_id", async () => {
    mockList({ assigned: 4, in_progress: 3, pending_approval: 2 });
    const { items } = await getMyWorkOrders(USER_ID);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.assigned_technician_id === USER_ID)).toBe(true);
    expect(items.map((i) => i.id).sort()).toEqual(
      ["assigned-0", "assigned-2", "in_progress-0", "in_progress-2", "pending_approval-0"].sort(),
    );
  });

  test("recorre varias páginas hasta el total", async () => {
    const calls = mockList({ assigned: 250 });
    const { items, truncated } = await getMyWorkOrders(USER_ID);
    const assigned = calls.filter((c) => c.status === "assigned");
    expect(assigned.map((c) => c.offset)).toEqual([0, 100, 200]);
    expect(items).toHaveLength(125);
    expect(truncated).toBe(false);
  });

  test("con total grande se detiene en 10 páginas por estado y marca truncated", async () => {
    const calls = mockList({ assigned: 5000, in_progress: 10 });
    const { items, truncated } = await getMyWorkOrders(USER_ID);
    const assigned = calls.filter((c) => c.status === "assigned");
    expect(assigned).toHaveLength(10);
    expect(Math.max(...assigned.map((c) => c.offset))).toBe(900);
    expect(truncated).toBe(true);
    // Lo recibido hasta el tope se conserva: no se tira nada en silencio.
    expect(items.filter((i) => i.status === "assigned")).toHaveLength(500);
  });

  test("truncated se marca aunque solo lo alcance un estado", async () => {
    mockList({ assigned: 1, in_progress: 1001 });
    expect((await getMyWorkOrders(USER_ID)).truncated).toBe(true);
  });

  test("no marca truncated si el total cabe justo en 10 páginas", async () => {
    const calls = mockList({ assigned: 1000 });
    const { truncated } = await getMyWorkOrders(USER_ID);
    expect(calls.filter((c) => c.status === "assigned")).toHaveLength(10);
    expect(truncated).toBe(false);
  });

  test("no marca truncated si no se llega al tope", async () => {
    mockList({ assigned: 999, in_progress: 100, pending_approval: 0 });
    expect((await getMyWorkOrders(USER_ID)).truncated).toBe(false);
  });

  test("401 va a /login; 403 a not found; otros errores lanzan", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 401 })));
    await expect(getMyWorkOrders(USER_ID)).rejects.toThrow("REDIRECT:/login");
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 403 })));
    await expect(getMyWorkOrders(USER_ID)).rejects.toThrow("NOT_FOUND");
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 500 })));
    await expect(getMyWorkOrders(USER_ID)).rejects.toThrow("api_error_500");
  });
});

describe("getWorkOrder", () => {
  const url = `http://api.test/api/v1/work-orders/${WO_ID}`;

  test("devuelve el detalle con la cookie de sesión", async () => {
    let cookie: string | null = null;
    server.use(
      http.get(url, ({ request }) => {
        cookie = request.headers.get("cookie");
        return HttpResponse.json(makeDetail());
      }),
    );
    const detail = await getWorkOrder(WO_ID);
    expect(detail.id).toBe(WO_ID);
    expect(cookie).toBe("aeris_session=tok-123");
  });

  test("401 → /login; 403 y 404 → not found; 500 lanza", async () => {
    server.use(http.get(url, () => HttpResponse.json({}, { status: 401 })));
    await expect(getWorkOrder(WO_ID)).rejects.toThrow("REDIRECT:/login");
    for (const status of [403, 404]) {
      server.use(http.get(url, () => HttpResponse.json({}, { status })));
      await expect(getWorkOrder(WO_ID)).rejects.toThrow("NOT_FOUND");
    }
    server.use(http.get(url, () => HttpResponse.json({}, { status: 500 })));
    await expect(getWorkOrder(WO_ID)).rejects.toThrow("api_error_500");
  });

  test("un id que no es UUID da not found sin llamar a la API", async () => {
    // Sin manejador, MSW fallaría el test si saliera la petición.
    await expect(getWorkOrder("../auth/me")).rejects.toThrow("NOT_FOUND");
  });
});
