import { test } from "node:test";
import assert from "node:assert/strict";
import { validateChecklist } from "../src/lib/checklist.ts";
import { checklistSaveSchema } from "./helpers/schemas.mjs";

const ITEMS = [
  { code: "filters", response_type: "ok_incidencia" },
  { code: "pump", response_type: "ok_incidencia_na" },
  { code: "coil", response_type: "ok_incidencia" },
];

const empty = { answers: {}, supply_air_temp_c: "", return_air_temp_c: "", air_speed_ms: "" };
const run = (over = {}) => validateChecklist({ ...empty, ...over }, ITEMS, checklistSaveSchema);
const meas = (field, value) => run({ [field]: value });

test("sin nada rellenado: cuerpo con answers vacío y sin mediciones", () => {
  const { data, errors } = run();
  assert.deepEqual(errors, {});
  assert.deepEqual(data, { answers: [] });
});

test("cuerpo exacto: OK/NA con observación null, incidencia con observación recortada, sin elegir fuera", () => {
  const { data, errors } = run({
    answers: {
      filters: { result: "ok", observation: "texto que se descarta" },
      pump: { result: "na", observation: "" },
      coil: { result: "", observation: "x" },
    },
    supply_air_temp_c: "12,5",
    air_speed_ms: "0,00",
  });
  assert.deepEqual(errors, {});
  assert.deepEqual(data, {
    answers: [
      { item_code: "filters", result: "ok", observation: null },
      { item_code: "pump", result: "na", observation: null },
    ],
    supply_air_temp_c: 12.5,
    air_speed_ms: 0,
  });
});

test("incidencia con observación recortada", () => {
  const { data } = run({ answers: { coil: { result: "incident", observation: "  Sucio  " } } });
  assert.deepEqual(data.answers, [{ item_code: "coil", result: "incident", observation: "Sucio" }]);
});

test("incidencia sin observación o solo espacios: required en ese ítem", () => {
  for (const observation of ["", "   ", "\n\t"]) {
    const { data, errors } = run({ answers: { coil: { result: "incident", observation } } });
    assert.equal(data, undefined);
    assert.deepEqual(errors, { "answers.coil": "required" });
  }
});

test("observación de más de 2000 caracteres: invalid", () => {
  const { errors } = run({ answers: { coil: { result: "incident", observation: "a".repeat(2001) } } });
  assert.deepEqual(errors, { "answers.coil": "invalid" });
});

test("No aplica solo en ítems que lo admiten; ítem desconocido es invalid", () => {
  assert.deepEqual(run({ answers: { filters: { result: "na", observation: "" } } }).errors, {
    "answers.filters": "invalid",
  });
  assert.deepEqual(run({ answers: { pump: { result: "na", observation: "" } } }).errors, {});
  assert.deepEqual(run({ answers: { ghost: { result: "ok", observation: "" } } }).errors, {
    "answers.ghost": "invalid",
  });
  assert.deepEqual(run({ answers: { pump: { result: "otro", observation: "" } } }).errors, {
    "answers.pump": "invalid",
  });
});

test("coma y punto decimal, con espacios", () => {
  for (const [text, n] of [["12,5", 12.5], ["12.5", 12.5], [" 12,5 ", 12.5], ["7", 7], ["-3,25", -3.25]]) {
    const { data, errors } = meas("supply_air_temp_c", text);
    assert.deepEqual(errors, {}, text);
    assert.equal(data.supply_air_temp_c, n, text);
  }
});

test("rechaza más de 2 decimales, científica, texto, NaN, Infinity y formas raras", () => {
  for (const text of ["12,555", "12.001", "1e1", "1E1", "abc", "NaN", "Infinity", "-Infinity", "1,2,3", "12,", ",5", "+5", "0x10", "1 2", "--1"]) {
    const { data, errors } = meas("return_air_temp_c", text);
    assert.equal(data, undefined, text);
    assert.deepEqual(errors, { return_air_temp_c: "invalid" }, text);
  }
});

test("topes de temperatura: -100 y 100 valen; -100,01 y 100,01 fuera de rango", () => {
  assert.equal(meas("supply_air_temp_c", "-100").data.supply_air_temp_c, -100);
  assert.equal(meas("supply_air_temp_c", "100").data.supply_air_temp_c, 100);
  assert.deepEqual(meas("supply_air_temp_c", "-100,01").errors, { supply_air_temp_c: "out_of_range" });
  assert.deepEqual(meas("return_air_temp_c", "100,01").errors, { return_air_temp_c: "out_of_range" });
});

test("velocidad del aire: 0, 0,00 y 100 valen; -1 y 100,01 fuera de rango", () => {
  assert.equal(meas("air_speed_ms", "0").data.air_speed_ms, 0);
  assert.equal(meas("air_speed_ms", "0,00").data.air_speed_ms, 0);
  assert.equal(meas("air_speed_ms", "100").data.air_speed_ms, 100);
  assert.deepEqual(meas("air_speed_ms", "-1").errors, { air_speed_ms: "out_of_range" });
  assert.deepEqual(meas("air_speed_ms", "100,01").errors, { air_speed_ms: "out_of_range" });
});

test("-0 se envía como 0", () => {
  assert.ok(Object.is(meas("air_speed_ms", "-0").data.air_speed_ms, 0));
});

test("campo vacío o solo espacios: la medición no va en el cuerpo", () => {
  const { data } = run({ supply_air_temp_c: "  ", return_air_temp_c: "5" });
  assert.deepEqual(data, { answers: [], return_air_temp_c: 5 });
  assert.equal("supply_air_temp_c" in data, false);
});

test("varios errores a la vez", () => {
  const { errors } = run({
    answers: { coil: { result: "incident", observation: "" } },
    supply_air_temp_c: "abc",
    air_speed_ms: "-1",
  });
  assert.deepEqual(errors, { "answers.coil": "required", supply_air_temp_c: "invalid", air_speed_ms: "out_of_range" });
});

// Medición vaciada: con los valores guardados como cuarto argumento, vaciar un campo que tenía valor
// envía null (la API lo borra); un campo vacío que ya estaba vacío no se envía.
const runInitial = (over, initial) =>
  validateChecklist({ ...empty, ...over }, ITEMS, checklistSaveSchema, initial);

test("medición con valor guardado y vaciada: se envía null", () => {
  for (const blank of ["", "   "]) {
    const { data, errors } = runInitial({ supply_air_temp_c: blank }, { supply_air_temp_c: 12.5 });
    assert.deepEqual(errors, {});
    assert.deepEqual(data, { answers: [], supply_air_temp_c: null });
  }
});

test("medición vacía que ya estaba vacía (null o ausente): no se envía", () => {
  const { data, errors } = runInitial({}, { supply_air_temp_c: null, return_air_temp_c: null });
  assert.deepEqual(errors, {});
  assert.deepEqual(data, { answers: [] });
  assert.equal("supply_air_temp_c" in data, false);
  assert.equal("air_speed_ms" in data, false);
});

test("medición guardada con 0: vaciarla envía null (0 es un valor)", () => {
  const { data } = runInitial({}, { air_speed_ms: 0 });
  assert.deepEqual(data, { answers: [], air_speed_ms: null });
});

test("medición con valor nuevo sigue enviando el número, haya o no valor guardado", () => {
  const { data } = runInitial({ supply_air_temp_c: "7,5", return_air_temp_c: "" }, { supply_air_temp_c: 12.5 });
  assert.deepEqual(data, { answers: [], supply_air_temp_c: 7.5 });
});

test("medición inválida con valor guardado: error, no null", () => {
  const { data, errors } = runInitial({ supply_air_temp_c: "abc" }, { supply_air_temp_c: 12.5 });
  assert.equal(data, undefined);
  assert.deepEqual(errors, { supply_air_temp_c: "invalid" });
});
