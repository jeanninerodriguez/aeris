import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LOCALES = ["es", "en"];
const load = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8"));

function flatten(obj, prefix = "") {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object") Object.assign(out, flatten(v, p));
    else out[p] = v;
  }
  return out;
}

const FORBIDDEN = /409|422|tax_id|customer_tax_id_exists/i;

test("ningún texto de error visible contiene códigos ni jerga técnica", () => {
  for (const locale of LOCALES) {
    const flat = flatten(load(locale));
    const errorKeys = Object.keys(flat).filter((k) => /(^|\.)(errors?|fieldErrors)(\.|$)/i.test(k));
    assert.ok(errorKeys.length >= 10, `${locale}: pocas claves de error (${errorKeys.length})`);
    for (const key of errorKeys) {
      assert.equal(FORBIDDEN.test(flat[key]), false, `${locale} ${key}: «${flat[key]}»`);
    }
  }
});

test("invalid_credentials_help termina en punto en es y en", () => {
  for (const locale of LOCALES) {
    const text = flatten(load(locale))["Login.errors.invalid_credentials_help"];
    assert.ok(text.endsWith("."), `${locale}: «${text}»`);
  }
});
