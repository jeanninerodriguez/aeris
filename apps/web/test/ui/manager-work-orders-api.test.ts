import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ListWorkOrdersApiV1WorkOrdersGetStatus } from "@aeris/api-client/model";
import { server } from "./server";
import { makeItem } from "./helpers/fixtures";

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

import { getTechnicians, getWorkOrderRows, getWorkOrderTotals } from "@/lib/api-server";
import { parseStatusFilter } from "@/lib/manager-work-orders";
import { PAGE_SIZE } from "@/lib/pagination";

const LIST_URL = "http://api.test/api/v1/work-orders";
const TECHNICIANS_URL = "http://api.test/api/v1/technicians";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

type Call = { status: string | null; limit: string | null; offset: string | null; cookie: string | null };

function mockList(total = 2) {
  const calls: Call[] = [];
  server.use(
    http.get(LIST_URL, ({ request }) => {
      const url = new URL(request.url);
      calls.push({
        status: url.searchParams.get("status"),
        limit: url.searchParams.get("limit"),
        offset: url.searchParams.get("offset"),
        cookie: request.headers.get("cookie"),
      });
      const items = [makeItem({ id: "wo-a" }), makeItem({ id: "wo-b" })];
      return HttpResponse.json({ items, limit: PAGE_SIZE, offset: 0, total });
    }),
  );
  return calls;
}

describe("getWorkOrderTotals", () => {
  test("una petición de una fila por estado del contrato, con la cookie de sesión", async () => {
    const calls = mockList(7);
    const totals = await getWorkOrderTotals();
    const contract = Object.values(ListWorkOrdersApiV1WorkOrdersGetStatus).sort();
    expect(calls.map((c) => c.status).sort()).toEqual(contract);
    for (const call of calls) expect(call).toMatchObject({ limit: "1", cookie: "aeris_session=tok-123" });
    expect(Object.keys(totals).sort()).toEqual(contract);
    expect(Object.values(totals)).toEqual(contract.map(() => 7));
  });

  test("un fallo de la API lanza (página de error), no devuelve datos", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 500 })));
    await expect(getWorkOrderTotals()).rejects.toThrow("api_error_500");
  });
});

describe("getWorkOrderRows", () => {
  test("pide cada tramo con su estado, offset, limit y la cookie, y los une en orden", async () => {
    const calls = mockList();
    const rows = await getWorkOrderRows([
      { status: "assigned", offset: 20, limit: 20 },
      { status: "completed", offset: 0, limit: 30 },
    ]);
    expect(calls).toEqual([
      { status: "assigned", limit: "20", offset: "20", cookie: "aeris_session=tok-123" },
      { status: "completed", limit: "30", offset: "0", cookie: "aeris_session=tok-123" },
    ]);
    expect(rows.map((i) => i.id)).toEqual(["wo-a", "wo-b", "wo-a", "wo-b"]);
  });

  test("sin tramos no pide nada", async () => {
    const calls = mockList();
    expect(await getWorkOrderRows([])).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("un fallo de la API lanza", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 500 })));
    await expect(getWorkOrderRows([{ status: "assigned", offset: 0, limit: 50 }])).rejects.toThrow("api_error_500");
  });
});

describe("parseStatusFilter", () => {
  test("acepta exactamente los estados del contrato generado", () => {
    const contract = Object.values(ListWorkOrdersApiV1WorkOrdersGetStatus);
    expect(contract.length).toBeGreaterThan(0);
    for (const status of contract) expect(parseStatusFilter(status)).toBe(status);
  });

  test("un valor desconocido, vacío o repetido se ignora (null)", () => {
    const junk: Array<string | string[] | undefined> = [
      undefined,
      "",
      "zzz",
      "ASSIGNED",
      " assigned",
      "assigned,completed",
      ["assigned", "completed"],
      "__proto__",
      "constructor",
      "toString",
    ];
    for (const raw of junk) expect(parseStatusFilter(raw)).toBeNull();
  });
});

describe("getTechnicians", () => {
  test("lee /technicians con la cookie de sesión", async () => {
    let cookie: string | null = null;
    server.use(
      http.get(TECHNICIANS_URL, ({ request }) => {
        cookie = request.headers.get("cookie");
        return HttpResponse.json([{ id: "t-1", name: "Ana Técnica" }]);
      }),
    );
    expect(await getTechnicians()).toEqual([{ id: "t-1", name: "Ana Técnica" }]);
    expect(cookie).toBe("aeris_session=tok-123");
  });

  test("si falla (500) lanza: no hay plan B", async () => {
    server.use(http.get(TECHNICIANS_URL, () => HttpResponse.json({}, { status: 500 })));
    await expect(getTechnicians()).rejects.toThrow("api_error_500");
  });
});
