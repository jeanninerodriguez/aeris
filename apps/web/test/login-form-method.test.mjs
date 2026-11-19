import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WEB = new URL("..", import.meta.url).pathname;
const source = readFileSync(join(WEB, "src/components/LoginForm.tsx"), "utf8");

// Si el JS no toma el control del formulario, el navegador lo envía como HTML normal.
// Con GET (el valor por defecto) el correo y la contraseña acabarían en la URL.
test("el <form> de LoginForm envía por POST aunque falle el JS", () => {
  const tag = source.match(/<form\b[^>]*>/)?.[0];
  assert.ok(tag, "no se encuentra el <form> en LoginForm.tsx");
  assert.match(tag, /\bmethod="post"/);
  assert.doesNotMatch(tag, /\bmethod="get"/i);
});
