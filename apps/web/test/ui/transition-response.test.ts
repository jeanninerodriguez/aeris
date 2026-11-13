import { describe, expect, test } from "vitest";
import { classifyTransitionResponse } from "@/lib/transition-response";

describe("classifyTransitionResponse (el endpoint responde 200, no 201)", () => {
  test("200 es ok", () => {
    expect(classifyTransitionResponse(200)).toEqual({ kind: "ok" });
  });
  test("201 no es el éxito de este endpoint", () => {
    expect(classifyTransitionResponse(201)).toEqual({ kind: "server_error" });
  });
  test.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [409, "conflict"],
    [422, "server_error"],
    [500, "server_error"],
    [502, "server_error"],
    [0, "server_error"],
  ])("%i → %s", (status, kind) => {
    expect(classifyTransitionResponse(status)).toEqual({ kind });
  });
  test("el resultado nunca lleva texto de la API", () => {
    for (const status of [200, 401, 403, 404, 409, 500]) {
      expect(Object.keys(classifyTransitionResponse(status))).toEqual(["kind"]);
    }
  });
});
