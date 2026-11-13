import { expect, test } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";

test.each([
  ["es", es],
  ["en", en],
])("la barra superior y la inferior llaman igual a «Mis OT» (%s)", (_locale, messages) => {
  expect(messages.Shell.areas.technician).toBe(messages.Technician.nav.myWorkOrders);
});

test("en español la barra superior dice «Mis OT»", () => {
  expect(es.Shell.areas.technician).toBe("Mis OT");
});
