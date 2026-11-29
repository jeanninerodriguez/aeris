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

// Textos que son iguales en es y en a propósito. Van por clave y valor exactos: si el texto cambia
// o deja de coincidir, el test avisa de que la excepción sobra.
const SAME_IN_BOTH = {
  "Metadata.title": "Aeris", // nombre propio
  "Login.logoLabel": "Aeris HVAC", // nombre propio
  "Login.footer": "© Aeris · Oviedo", // nombre propio y ciudad
  "UserMenu.languages.es": "Español", // cada idioma se nombra en su propia lengua
  "UserMenu.languages.en": "English", // cada idioma se nombra en su propia lengua
  "UserMenu.rowValue": "{label}: {value}", // solo formato
  "Manager.nav.dashboard": "Dashboard", // «Dashboard» en los dos idiomas
  "WorkOrders.no": "No", // misma palabra
  "WorkOrders.moreEquipment": "+{count}", // solo cifra
  "WorkOrders.number": "OT {number}", // sigla «OT» en los dos idiomas
  "WorkOrders.manager.filterOption": "{label} ({count})", // solo formato
  "Checklist.title": "Checklist", // término usado en los dos idiomas
  "Checklist.results.ok": "OK", // código
  "Checklist.empty": "—", // solo signo
  "ReportSummary.cardChecklist": "Checklist", // término usado en los dos idiomas
  "ReportSummary.checklistCount": "{ok}/{total} OK", // cifras y código
  "ReportSummary.measurementsCount": "{count}/3", // solo cifras
  "Equipment.typology.cassette": "Cassette", // término del sector, igual en inglés
  "Installations.buildingUse.industrial": "Industrial", // misma palabra
};

test("ningún texto de en.json se queda igual que en es.json (salvo excepciones)", () => {
  const untranslated = Object.keys(catalogs.en).filter(
    (key) => catalogs.en[key] === catalogs.es[key] && SAME_IN_BOTH[key] !== catalogs.en[key],
  );
  const bySection = {};
  for (const key of untranslated) {
    const section = key.split(".")[0];
    bySection[section] = (bySection[section] ?? 0) + 1;
  }
  assert.deepEqual(
    untranslated,
    [],
    `${untranslated.length} claves sin traducir: ${JSON.stringify(bySection)}\n${untranslated.join("\n")}`,
  );
});

test("cada excepción de textos iguales sigue haciendo falta", () => {
  const stale = Object.entries(SAME_IN_BOTH)
    .filter(([key, value]) => catalogs.es[key] !== value || catalogs.en[key] !== value)
    .map(([key]) => key);
  assert.deepEqual(stale, [], `Excepciones que sobran: ${stale.join(", ")}`);
});

// Firma de un mensaje ICU: argumentos (con su tipo), opciones de select, casos exactos (=N) de
// plural y etiquetas de texto enriquecido. Las categorías de plural (one, few…) dependen del idioma;
// solo se exige «other».
// Si se pasa «literal», recoge además el texto visible (sin nombres de argumentos ni selectores).
function placeholders(message, literal = []) {
  const found = new Set();
  let i = 0;

  const until = (stops) => {
    const start = i;
    while (i < message.length && !stops.includes(message[i])) i += 1;
    return message.slice(start, i).trim();
  };
  const expect = (char) => {
    assert.equal(message[i], char, `Mensaje ICU mal formado: «${message}»`);
    i += 1;
  };

  const text = () => {
    while (i < message.length && message[i] !== "}") {
      const char = message[i];
      if (char === "'" && "{}<".includes(message[i + 1] || " ")) {
        const end = message.indexOf("'", i + 2);
        const next = end === -1 ? message.length : end + 1;
        literal.push(message.slice(i, next));
        i = next;
      } else if (char === "{") {
        literal.push(" ");
        argument();
        literal.push(" ");
      } else {
        const tag = char === "<" && /^<(\/?)([A-Za-z][\w-]*)\s*(\/?)>/.exec(message.slice(i));
        if (tag) found.add(`<${tag[1]}${tag[2]}${tag[3]}>`);
        literal.push(tag ? " " : char);
        i += tag ? tag[0].length : 1;
      }
    }
  };

  const argument = () => {
    expect("{");
    const name = until(",}");
    if (message[i] === "}") {
      found.add(name);
      i += 1;
      return;
    }
    expect(",");
    const type = until(",}");
    if (!["plural", "selectordinal", "select"].includes(type)) {
      const style = message[i] === "," ? (i++, until("}")) : "";
      found.add(`${name}:${type}:${style}`);
      expect("}");
      return;
    }
    found.add(`${name}:${type}`);
    expect(",");
    const options = [];
    while (i < message.length) {
      const option = until("{}");
      if (message[i] === "}") break;
      options.push(option);
      expect("{");
      text();
      expect("}");
    }
    expect("}");
    assert.ok(options.includes("other"), `Falta «other» en «${message}»`);
    for (const option of options) {
      if (type === "select" || option.startsWith("=")) found.add(`${name}:${type}[${option}]`);
    }
  };

  text();
  assert.equal(i, message.length, `Mensaje ICU mal formado: «${message}»`);
  return [...found].sort();
}

test("el lector de placeholders distingue argumentos, plural, select y etiquetas", () => {
  assert.deepEqual(placeholders("Hola {name}, <b>{count}</b>"), ["</b>", "<b>", "count", "name"]);
  assert.deepEqual(placeholders("{n, plural, =0 {nada} one {# de {total}} other {#}}"), [
    "n:plural",
    "n:plural[=0]",
    "total",
  ]);
  assert.deepEqual(placeholders("{kind, select, a {x} other {y}}"), [
    "kind:select",
    "kind:select[a]",
    "kind:select[other]",
  ]);
  assert.throws(() => placeholders("{sin cerrar"));
});

function visibleText(message) {
  const literal = [];
  placeholders(message, literal);
  return literal.join("");
}

// En inglés la OT también se llama «OT»: ni «work order» ni «order».
const ORDER_WORD = /\borders?\b/i;

test("el texto visible no incluye nombres de placeholders ni selectores", () => {
  assert.doesNotMatch(visibleText("{order} <order>OT</order>"), ORDER_WORD);
  assert.doesNotMatch(visibleText("{orders, plural, one {# OT} other {# OTs}}"), ORDER_WORD);
  assert.match(visibleText("{count, plural, one {# order} other {#}}"), ORDER_WORD);
  assert.match(visibleText("{count, plural, one {#} other {orders}}"), ORDER_WORD);
  assert.match(visibleText("New work-order"), ORDER_WORD);
});

test("en.json llama «OT» a la OT: ningún texto visible dice «order»", () => {
  const wrong = Object.keys(catalogs.en).filter((key) =>
    ORDER_WORD.test(visibleText(catalogs.en[key])),
  );
  const bySection = {};
  for (const key of wrong) {
    const section = key.split(".")[0];
    bySection[section] = (bySection[section] ?? 0) + 1;
  }
  assert.deepEqual(
    wrong,
    [],
    `${wrong.length} claves con «order»: ${JSON.stringify(bySection)}\n${wrong.join("\n")}`,
  );
});

test("cada clave conserva los mismos placeholders en es y en", () => {
  const different = [];
  for (const [key, value] of Object.entries(catalogs.es)) {
    if (!(key in catalogs.en)) continue;
    const es = placeholders(value).join(" ");
    const en = placeholders(catalogs.en[key]).join(" ");
    if (es !== en) different.push(`${key}: es [${es}] / en [${en}]`);
  }
  assert.deepEqual(different, [], different.join("\n"));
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
