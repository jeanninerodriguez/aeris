import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";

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

import { getPendingApprovalCount } from "@/lib/api-server";

const LIST_URL = "http://api.test/api/v1/work-orders";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

describe("getPendingApprovalCount", () => {
  test("una sola llamada con status=pending_approval y limit=1; devuelve el total", async () => {
    const calls: URL[] = [];
    server.use(
      http.get(LIST_URL, ({ request }) => {
        calls.push(new URL(request.url));
        return HttpResponse.json({ items: [], total: 7, limit: 1, offset: 0 });
      }),
    );
    await expect(getPendingApprovalCount()).resolves.toBe(7);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.searchParams.get("status")).toBe("pending_approval");
    expect(calls[0]!.searchParams.get("limit")).toBe("1");
  });

  test("cero pendientes es 0, no null", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({ items: [], total: 0, limit: 1, offset: 0 })));
    await expect(getPendingApprovalCount()).resolves.toBe(0);
  });

  test.each([401, 403, 500, 503])("si la API responde %i, devuelve null sin redirigir ni lanzar", async (status) => {
    server.use(http.get(LIST_URL, () => new HttpResponse(null, { status })));
    await expect(getPendingApprovalCount()).resolves.toBeNull();
  });

  test("si hay un fallo de red, devuelve null", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.error()));
    await expect(getPendingApprovalCount()).resolves.toBeNull();
  });

  test("una respuesta sin total numérico devuelve null", async () => {
    server.use(http.get(LIST_URL, () => HttpResponse.json({ items: [] })));
    await expect(getPendingApprovalCount()).resolves.toBeNull();
  });
});
