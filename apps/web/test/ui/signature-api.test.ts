import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { WO_ID } from "./helpers/fixtures";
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
}));

import { getSignature } from "@/lib/api-server";

// getSignature(id) en api-server.ts: GET de la firma con la cookie de sesión.
//  200 → SignatureOut; 404 signature_not_found → null (aún sin firmar); 404 de OT → notFound; 401 → login.

const URL_ = `http://api.test/api/v1/work-orders/${WO_ID}/signature`;

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
});

function returns(status: number, body: object) {
  const seen: Request[] = [];
  server.use(
    http.get(URL_, ({ request }) => {
      seen.push(request.clone());
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("getSignature", () => {
  test("200: devuelve el resumen y manda solo la cookie de sesión", async () => {
    const seen = returns(200, makeSignature());
    expect((await getSignature(WO_ID))?.signer_name).toBe("Marta Ruiz");
    expect(seen[0]!.headers.get("cookie")).toBe("aeris_session=tok-123");
  });

  test("404 signature_not_found: la OT aún no está firmada → null", async () => {
    returns(404, apiError("signature_not_found"));
    expect(await getSignature(WO_ID)).toBeNull();
  });

  test("404 work_order_not_found: notFound", async () => {
    returns(404, apiError("work_order_not_found"));
    await expect(getSignature(WO_ID)).rejects.toThrow("NOT_FOUND");
  });

  test("401 redirige a /login y 500 lanza", async () => {
    returns(401, apiError("unauthorized"));
    await expect(getSignature(WO_ID)).rejects.toThrow("REDIRECT:/login");
    returns(500, {});
    await expect(getSignature(WO_ID)).rejects.toThrow("api_error_500");
  });

  test("un id que no es UUID no llega a la API", async () => {
    const seen = returns(200, makeSignature());
    await expect(getSignature("../x")).rejects.toThrow("NOT_FOUND");
    expect(seen).toHaveLength(0);
  });
});
