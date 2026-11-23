import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LOCALES = ["es", "en"];

function load(locale) {
  return JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8"));
}

function flatten(obj, prefix = "") {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object") Object.assign(out, flatten(value, path));
    else out[path] = value;
  }
  return out;
}

const catalogs = Object.fromEntries(LOCALES.map((l) => [l, flatten(load(l))]));

test("cada clave existe en todos los idiomas", () => {
  const missing = [];
  for (const from of LOCALES) {
    for (const key of Object.keys(catalogs[from])) {
      for (const to of LOCALES) {
        if (!(key in catalogs[to])) missing.push(`Falta la clave "${key}" en ${to}.json`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("ningún valor está vacío", () => {
  const empty = [];
  for (const locale of LOCALES) {
    for (const [key, value] of Object.entries(catalogs[locale])) {
      if (typeof value !== "string" || value.trim() === "") {
        empty.push(`Valor vacío o no textual en "${key}" (${locale}.json)`);
      }
    }
  }
  assert.deepEqual(empty, []);
});

test("textos exactos de la ayuda de login y de la página 404", () => {
  assert.equal(
    catalogs.es["Login.errors.invalid_credentials_help"],
    "Si no puedes entrar, habla con el administrador de tu empresa.",
  );
  assert.equal(
    catalogs.en["Login.errors.invalid_credentials_help"],
    "If you can’t sign in, contact your company administrator.",
  );
  for (const l of LOCALES) {
    for (const k of ["title", "body", "home"]) assert.ok(catalogs[l][`NotFound.${k}`], `${l} ${k}`);
  }
});
