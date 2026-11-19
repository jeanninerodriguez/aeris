import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { WO_ID, makeChecklist } from "./helpers/fixtures";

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

import { getChecklist } from "@/lib/api-server";

const URL_ = `http://api.test/api/v1/work-orders/${WO_ID}/checklist`;

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

function returns(status: number, body: unknown) {
  const seen: Request[] = [];
  server.use(
    http.get(URL_, ({ request }) => {
      seen.push(request.clone());
      return HttpResponse.json(body as Record<string, unknown>, { status });
    }),
  );
  return seen;
}

const err = (code: string) => ({ error: { code, message: "x", request_id: "r" } });

describe("getChecklist", () => {
  test("200: devuelve el checklist y manda solo la cookie de sesión", async () => {
    const seen = returns(200, makeChecklist());
    const result = await getChecklist(WO_ID);
    expect(result?.template_code).toBe("wall_split");
    expect(seen[0]!.headers.get("cookie")).toBe("aeris_session=tok-123");
  });

  test("404 checklist_not_found: la OT no tiene checklist → null", async () => {
    returns(404, err("checklist_not_found"));
    expect(await getChecklist(WO_ID)).toBeNull();
  });

  test("404 de OT inexistente (otro código o sin cuerpo): notFound", async () => {
    returns(404, err("work_order_not_found"));
    await expect(getChecklist(WO_ID)).rejects.toThrow("NOT_FOUND");
    returns(404, {});
    await expect(getChecklist(WO_ID)).rejects.toThrow("NOT_FOUND");
  });

  test("401 → login; 403 → notFound; 500 → error estándar", async () => {
    returns(401, err("unauthorized"));
    await expect(getChecklist(WO_ID)).rejects.toThrow("REDIRECT:/login");
    returns(403, err("forbidden"));
    await expect(getChecklist(WO_ID)).rejects.toThrow("NOT_FOUND");
    returns(500, err("internal"));
    await expect(getChecklist(WO_ID)).rejects.toThrow("api_error_500");
  });

  test("un id que no es UUID no llega a la API", async () => {
    const seen = returns(200, makeChecklist());
    await expect(getChecklist("abc")).rejects.toThrow("NOT_FOUND");
    expect(seen).toHaveLength(0);
  });
});
