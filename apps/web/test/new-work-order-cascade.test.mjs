import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCascade } from "../src/lib/new-work-order-cascade.ts";

const C1 = "11111111-1111-4111-8111-111111111111";
const C_GONE = "22222222-2222-4222-8222-222222222222";
const I1 = "33333333-3333-4333-8333-333333333333";
const I_OTHER = "44444444-4444-4444-8444-444444444444";

function loaders(log = []) {
  return {
    loadCustomer: async (id) => {
      log.push(["customer", id]);
      return id === C1 ? { id: C1, name: "Hotel Mar" } : null;
    },
    loadInstallations: async (customerId) => {
      log.push(["installations", customerId]);
      return customerId === C1 ? [{ id: I1, name: "Centro" }] : null;
    },
    loadEquipment: async (installationId) => {
      log.push(["equipment", installationId]);
      return installationId === I1 ? [{ id: "e1" }] : null;
    },
  };
}

test("sin parámetros: solo el paso del cliente y no se llama a la API", async () => {
  const log = [];
  assert.deepEqual(await resolveCascade({}, loaders(log)), {
    customer: null,
    installations: [],
    installation: null,
    equipment: [],
  });
  assert.deepEqual(log, []);
});

test("cliente válido: ofrece sus instalaciones", async () => {
  const result = await resolveCascade({ customer: C1 }, loaders());
  assert.equal(result.customer.id, C1);
  assert.deepEqual(result.installations, [{ id: I1, name: "Centro" }]);
  assert.equal(result.installation, null);
  assert.deepEqual(result.equipment, []);
});

test("cliente e instalación válidos: ofrece los equipos de esa instalación", async () => {
  const result = await resolveCascade({ customer: C1, installation: I1 }, loaders());
  assert.equal(result.installation.id, I1);
  assert.deepEqual(result.equipment, [{ id: "e1" }]);
});

test("?customer= que no es UUID se ignora sin llamar a la API", async () => {
  for (const bad of ["abc", "", "1", "../x", [C1, C1]]) {
    const log = [];
    const result = await resolveCascade({ customer: bad, installation: I1 }, loaders(log));
    assert.equal(result.customer, null, String(bad));
    assert.equal(result.installation, null, String(bad));
    assert.deepEqual(log, [], String(bad));
  }
});

test("?customer= que la API da por inexistente (404) se ignora y vuelve al paso 1", async () => {
  const result = await resolveCascade({ customer: C_GONE, installation: I1 }, loaders());
  assert.deepEqual(result, { customer: null, installations: [], installation: null, equipment: [] });
});

test("?installation= que no es UUID se ignora y se queda en el paso del cliente", async () => {
  for (const bad of ["abc", "", [I1, I1]]) {
    const log = [];
    const result = await resolveCascade({ customer: C1, installation: bad }, loaders(log));
    assert.equal(result.customer.id, C1);
    assert.equal(result.installation, null);
    assert.equal(log.some(([kind]) => kind === "equipment"), false);
  }
});

test("una instalación que no es de ese cliente se ignora y no se piden sus equipos", async () => {
  const log = [];
  const result = await resolveCascade({ customer: C1, installation: I_OTHER }, loaders(log));
  assert.equal(result.customer.id, C1);
  assert.equal(result.installation, null);
  assert.deepEqual(result.equipment, []);
  assert.equal(log.some(([kind]) => kind === "equipment"), false);
});

test("instalación sin cliente en la URL se ignora", async () => {
  const result = await resolveCascade({ installation: I1 }, loaders());
  assert.equal(result.customer, null);
  assert.equal(result.installation, null);
});

test("si la API da 404 a los equipos de la instalación, se vuelve al paso anterior", async () => {
  const l = { ...loaders(), loadEquipment: async () => null };
  const result = await resolveCascade({ customer: C1, installation: I1 }, l);
  assert.equal(result.customer.id, C1);
  assert.equal(result.installation, null);
  assert.deepEqual(result.equipment, []);
});
