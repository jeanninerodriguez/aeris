import { expect, test } from "vitest";
import { statusTone } from "@/lib/my-work-orders";

// Tonos del prototipo v10.
test.each([
  ["pending", "neutro"],
  ["assigned", "info"],
  ["in_progress", "info"],
  ["pending_approval", "aviso"],
] as const)("el estado %s usa el tono %s", (status, tone) => {
  expect(statusTone(status)).toBe(tone);
});

test("el resto de estados mantiene su tono", () => {
  expect(statusTone("completed")).toBe("ok");
  expect(statusTone("cancelled")).toBe("neutro");
});
