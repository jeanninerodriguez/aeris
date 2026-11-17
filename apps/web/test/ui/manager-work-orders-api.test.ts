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

import { getTechnicians, getWorkOrderPage } from "@/lib/api-server";
import { parseStatusFilter } from "@/lib/manager-work-orders";
import { PAGE_SIZE, parsePage } from "@/lib/pagination";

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

describe("getWorkOrderPage", () => {
  test("pide una página de 50 con el estado y la cookie de sesión", async () => {
    const calls = mockList();
    const page = await getWorkOrderPage(1, "assigned");
    expect(calls).toEqual([
      { status: "assigned", limit: "50", offset: "0", cookie: "aeris_session=tok-123" },
    ]);
    expect(page.items.map((i) => i.id)).toEqual(["wo-a", "wo-b"]);
    expect(page.total).toBe(2);
  });

  test("sin estado no manda el parámetro status", async () => {
    const calls = mockList();
    await getWorkOrderPage(1, null);
    expect(calls[0]?.status).toBeNull();
  });

  test("la página 3 pide offset 100", async () => {
    const calls = mockList();
    await getWorkOrderPage(3, null);
    expect(calls[0]).toMatchObject({ limit: "50", offset: "100" });
  });

  test("?page= que no es un entero ≥ 1 nunca produce offset negativo ni limit distinto de 50", async () => {
    const calls = mockList();
    const junk: Array<string | string[] | undefined> = [
      "abc",
      "0",
      "-3",
      "-0",
      "",
      " ",
      "2.5",
      "1e3",
      "NaN",
      "9".repeat(30),
      ["1", "2"],
      undefined,
    ];
    for (const raw of junk) await getWorkOrderPage(parsePage(raw), null);
    expect(calls).toHaveLength(junk.length);
    for (const call of calls) {
      expect(call.limit).toBe("50");
      expect(Number(call.offset)).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(Number(call.offset))).toBe(true);
      expect(Number(call.offset)).toBeLessThanOrEqual(1_000_000);
    }
    // Todo lo que no es un entero válido cae en la página 1.
    expect(calls[0]?.offset).toBe("0");
    expect(calls.filter((c) => c.offset !== "0").map((c) => c.offset)).toEqual([]);
  });

  test("un fallo de la API lanza (página de error), no devuelve datos", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({}, { status: 500 })));
    await expect(getWorkOrderPage(1, null)).rejects.toThrow("api_error_500");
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
