import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { WO_ID } from "./helpers/fixtures";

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

import { getPhotos } from "@/lib/api-server";

// getPhotos(id): GET de las fotos de la OT con la cookie de sesión. 200 → lista; 404 → notFound.

const URL_ = `http://api.test/api/v1/work-orders/${WO_ID}/photos`;
beforeEach(() => vi.stubEnv("API_URL", "http://api.test"));

describe("getPhotos", () => {
  test("200: devuelve la lista y manda solo la cookie de sesión", async () => {
    const seen: Request[] = [];
    server.use(
      http.get(URL_, ({ request }) => {
        seen.push(request.clone());
        return HttpResponse.json([{ id: "p1" }, { id: "p2" }]);
      }),
    );
    expect(await getPhotos(WO_ID)).toHaveLength(2);
    expect(seen[0]!.headers.get("cookie")).toBe("aeris_session=tok-123");
  });

  test("404 → notFound; 401 → login; 500 → error", async () => {
    server.use(http.get(URL_, () => HttpResponse.json({ error: { code: "work_order_not_found" } }, { status: 404 })));
    await expect(getPhotos(WO_ID)).rejects.toThrow("NOT_FOUND");
    server.use(http.get(URL_, () => HttpResponse.json({}, { status: 401 })));
    await expect(getPhotos(WO_ID)).rejects.toThrow("REDIRECT:/login");
    server.use(http.get(URL_, () => HttpResponse.json({}, { status: 500 })));
    await expect(getPhotos(WO_ID)).rejects.toThrow("api_error_500");
  });

  test("un id que no es UUID no llega a la API", async () => {
    await expect(getPhotos("no-es-uuid")).rejects.toThrow("NOT_FOUND");
  });
});
