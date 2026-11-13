import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MeResponse } from "@aeris/api-client/model";
import { server } from "./server";
import { makeSession } from "./helpers/fixtures";

const cookieState = vi.hoisted(() => ({ token: "tok" as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "aeris_session" && cookieState.token ? { value: cookieState.token } : undefined,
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

import { requireArea } from "@/lib/session";

beforeEach(() => {
  vi.stubEnv("API_URL", "http://api.test");
  cookieState.token = "tok";
});

function meReturns(roles: MeResponse["roles"]) {
  server.use(http.get("http://api.test/api/v1/auth/me", () => HttpResponse.json(makeSession(roles))));
}

describe("guardas de las áreas (getSession y requireArea reales)", () => {
  test("sin cookie de sesión → /login (sin llamar a la API)", async () => {
    cookieState.token = undefined;
    await expect(requireArea("technician")).rejects.toThrow("REDIRECT:/login");
    await expect(requireArea("manager")).rejects.toThrow("REDIRECT:/login");
  });

  test("sesión caducada (401) → /login", async () => {
    server.use(http.get("http://api.test/api/v1/auth/me", () => HttpResponse.json({}, { status: 401 })));
    await expect(requireArea("technician")).rejects.toThrow("REDIRECT:/login");
  });

  test("técnico entra en technician", async () => {
    meReturns(["technician"]);
    const session = await requireArea("technician");
    expect(session.roles).toEqual(["technician"]);
  });

  test("técnico sin otros roles: 404 en manager", async () => {
    meReturns(["technician"]);
    await expect(requireArea("manager")).rejects.toThrow("NOT_FOUND");
  });

  test("gerente o admin sin rol de técnico: 404 en technician", async () => {
    for (const roles of [["manager"], ["admin"], ["admin", "manager"]] as MeResponse["roles"][]) {
      meReturns(roles);
      await expect(requireArea("technician")).rejects.toThrow("NOT_FOUND");
    }
  });

  test("gerente + técnico entra en ambas", async () => {
    meReturns(["manager", "technician"]);
    expect((await requireArea("technician")).roles).toContain("technician");
    expect((await requireArea("manager")).roles).toContain("manager");
  });
});
