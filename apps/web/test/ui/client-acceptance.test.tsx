import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID } from "./helpers/fixtures";
import { MAX_BYTES, drawStroke, installCanvas, pngBytes, type CanvasEnv } from "./helpers/canvas";
import { SIGNATURE_HASH, apiError, makeSignature } from "./helpers/signature";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

import { ClientAcceptanceSection } from "@/components/technician/ClientAcceptanceSection";

// Contrato que fijan estos tests:
//  <ClientAcceptanceSection workOrderId status canSign signature technicianName />
//  - Sin firma y canSign (in_progress y asignada al técnico): canvas + nombre + cargo + «Guardar conformidad».
//  - Con firma (prop o recién guardada): solo resumen de lectura, sin canvas ni formulario.
//  - Sin firma y sin canSign: no pinta nada.
//  - POST /api/v1/work-orders/{id}/signature por el proxy, con CSRF, {signer_name, signer_role, signature_png}.
//  - 409 already_signed: GET del mismo endpoint y resumen.

const ORIGIN = "http://localhost:3000";
const URL_ = `${ORIGIN}/api/v1/work-orders/${WO_ID}/signature`;
const TECH = "Ana Técnica";
let env: CanvasEnv;

beforeEach(() => {
  env = installCanvas();
  nav.refresh.mockClear();
  const patched = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  document.cookie = "aeris_csrf=csrf-tok; path=/";
});

afterEach(() => {
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

type Props = Partial<React.ComponentProps<typeof ClientAcceptanceSection>>;

function renderSection(props: Props = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <ClientAcceptanceSection
      workOrderId={WO_ID}
      status="in_progress"
      canSign
      signature={null}
      technicianName={TECH}
      {...props}
    />,
    locale,
  );
}

const canvas = () => screen.getByTestId("signature-canvas");
const nameField = () => screen.getByLabelText(/nombre del firmante/i) as HTMLInputElement;
const roleField = () => screen.getByLabelText(/cargo del firmante/i) as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: /guardar conformidad/i }) as HTMLButtonElement;

async function fill(name = "Marta Ruiz", role = "Responsable de mantenimiento", locale: "es" | "en" = "es") {
  const labels = catalogs[locale].Signature;
  await userEvent.type(screen.getByLabelText(labels.nameLabel), name);
  await userEvent.type(screen.getByLabelText(labels.roleLabel), role);
}

function post(status: number, body: object = {}) {
  const seen: Array<{ request: Request; json: Record<string, unknown> }> = [];
  server.use(
    http.post(URL_, async ({ request }) => {
      seen.push({ request: request.clone(), json: (await request.clone().json()) as Record<string, unknown> });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

function getReturns(status: number, body: object) {
  const seen: Request[] = [];
  server.use(
    http.get(URL_, ({ request }) => {
      seen.push(request.clone());
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("visibilidad", () => {
  test("con la OT en ejecución y sin firma: título, canvas, nombre, cargo y botones", () => {
    renderSection();
    expect(screen.getByRole("heading", { name: "Conformidad con la intervención" })).toBeTruthy();
    expect(canvas()).toBeTruthy();
    expect(nameField().required || nameField().getAttribute("aria-required") === "true").toBe(true);
    expect(roleField().required || roleField().getAttribute("aria-required") === "true").toBe(true);
    expect(screen.getByRole("button", { name: /borrar/i })).toBeTruthy();
    expect(saveButton()).toBeTruthy();
  });

  test("sin permiso para firmar (OT no en ejecución o de otro técnico) y sin firma: no pinta nada", () => {
    const { container } = renderSection({ canSign: false, status: "assigned" });
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(screen.queryByRole("button", { name: /guardar conformidad/i })).toBeNull();
    expect(container.textContent).toBe("");
  });

  test("nombre y cargo admiten como máximo 120 caracteres (maxlength)", () => {
    renderSection();
    expect(nameField().maxLength).toBe(120);
    expect(roleField().maxLength).toBe(120);
  });

  test("a 360 px: columna única, campos y botones a todo el ancho y táctiles", () => {
    // jsdom no aplica Tailwind ni mide el layout: se comprueban las clases, no el render a 360 px.
    renderSection();
    for (const el of [nameField(), roleField()]) expect(el.className).toMatch(/w-full/);
    expect(saveButton().className).toMatch(/w-full/);
    expect(saveButton().className).toMatch(/touch-target|min-h-11/);
    expect(canvas().className).toMatch(/w-full/);
  });
});

describe("botón de guardar deshabilitado hasta tener trazo, nombre y cargo", () => {
  test("al inicio está deshabilitado", () => {
    renderSection();
    expect(saveButton().disabled).toBe(true);
  });

  test("solo trazo: deshabilitado", () => {
    renderSection();
    drawStroke(canvas());
    expect(saveButton().disabled).toBe(true);
  });

  test("trazo y nombre, sin cargo: deshabilitado", async () => {
    renderSection();
    drawStroke(canvas());
    await userEvent.type(nameField(), "Marta Ruiz");
    expect(saveButton().disabled).toBe(true);
  });

  test("trazo y cargo, sin nombre: deshabilitado", async () => {
    renderSection();
    drawStroke(canvas());
    await userEvent.type(roleField(), "Gerente");
    expect(saveButton().disabled).toBe(true);
  });

  test("nombre y cargo, sin trazo: deshabilitado", async () => {
    renderSection();
    await fill();
    expect(saveButton().disabled).toBe(true);
  });

  test("nombre o cargo solo con espacios: deshabilitado", async () => {
    renderSection();
    drawStroke(canvas());
    await userEvent.type(nameField(), "   ");
    await userEvent.type(roleField(), "Gerente");
    expect(saveButton().disabled).toBe(true);
  });

  test("más de 120 caracteres: deshabilitado", async () => {
    renderSection();
    drawStroke(canvas());
    await userEvent.type(roleField(), "Gerente");
    fireEvent.change(nameField(), { target: { value: "a".repeat(121) } });
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(nameField(), { target: { value: "a".repeat(120) } });
    expect(saveButton().disabled).toBe(false);
  });

  test("trazo, nombre y cargo: habilitado", async () => {
    renderSection();
    drawStroke(canvas());
    await fill();
    expect(saveButton().disabled).toBe(false);
  });

  test("Borrar vuelve a deshabilitar el botón y conserva nombre y cargo", async () => {
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(screen.getByRole("button", { name: /borrar/i }));
    expect(saveButton().disabled).toBe(true);
    expect(nameField().value).toBe("Marta Ruiz");
    expect(roleField().value).toBe("Responsable de mantenimiento");
  });
});

describe("guardar: petición", () => {
  test("POST por el proxy con CSRF y el cuerpo del contrato (nombre, cargo y PNG en base64)", async () => {
    const seen = post(201, makeSignature());
    renderSection();
    drawStroke(canvas());
    await fill("  Marta Ruiz ", " Responsable de mantenimiento ");
    await userEvent.click(saveButton());
    await waitFor(() => expect(seen).toHaveLength(1));
    const { request, json } = seen[0]!;
    expect(request.headers.get("x-csrf-token") ?? request.headers.get("X-CSRF-Token")).toBe("csrf-tok");
    expect(request.headers.get("content-type")).toMatch(/application\/json/);
    expect(Object.keys(json).sort()).toEqual(["signature_png", "signer_name", "signer_role"]);
    expect(json.signer_name).toBe("Marta Ruiz");
    expect(json.signer_role).toBe("Responsable de mantenimiento");
    // Base64 estricto, sin prefijo «data:», que decodifica al PNG exportado.
    expect(json.signature_png).toBe(Buffer.from(pngBytes()).toString("base64"));
    expect(String(json.signature_png)).not.toMatch(/^data:/);
    expect(env.toBlob.mock.calls[0]![1]).toBe("image/png");
  });

  test("con el PNG justo en 200 KiB (204 800 bytes) sí se envía", async () => {
    const big = new Uint8Array(MAX_BYTES);
    big.set(pngBytes(16));
    env.blobResult.current = new Blob([big], { type: "image/png" });
    const seen = post(201, makeSignature());
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    await waitFor(() => expect(seen).toHaveLength(1));
  });

  test("con el PNG en 204 801 bytes NO se envía y se explica con un mensaje claro", async () => {
    env.blobResult.current = new Blob([new Uint8Array(MAX_BYTES + 1)], { type: "image/png" });
    const seen = post(201, makeSignature());
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    const alert = await screen.findByRole("alert");
    expect(seen).toHaveLength(0);
    expect(alert.textContent).toMatch(/ocupa demasiado/i);
    // El trazo y los datos siguen: se puede borrar y repetir.
    expect(canvas()).toBeTruthy();
    expect(nameField().value).toBe("Marta Ruiz");
  });

  test("si el navegador no puede generar el PNG, mensaje claro y no se envía", async () => {
    env.blobResult.current = null;
    const seen = post(201, makeSignature());
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/no hemos podido/i);
    expect(seen).toHaveLength(0);
  });

  test("no hay doble envío con dos clics seguidos y se deshabilita mientras guarda", async () => {
    const seen: number[] = [];
    server.use(
      http.post(URL_, async () => {
        seen.push(1);
        await delay(40);
        return HttpResponse.json(makeSignature(), { status: 201 });
      }),
    );
    renderSection();
    drawStroke(canvas());
    await fill();
    // El botón cambia de nombre a «Guardando…» al primer clic: se captura una sola vez.
    const button = saveButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText("Marta Ruiz", { exact: false })).toBeTruthy());
    expect(seen).toHaveLength(1);
  });

  test("sin cookie CSRF no se llama a la API y se pide entrar de nuevo", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = post(201, makeSignature());
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/sesión ha caducado/i);
    expect(seen).toHaveLength(0);
  });

  test("sin conexión: mensaje de sin conexión y los datos se conservan", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.post(URL_, () => HttpResponse.error()));
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/sin conexión/i);
    expect(nameField().value).toBe("Marta Ruiz");
    expect(saveButton().disabled).toBe(false);
  });
});

describe("tras guardar: resumen de solo lectura", () => {
  async function saveOk(signature = makeSignature(), locale: "es" | "en" = "es") {
    post(201, signature);
    getReturns(200, signature);
    renderSection({}, locale);
    drawStroke(canvas());
    await fill(signature.signer_name, signature.signer_role, locale);
    await userEvent.click(screen.getByRole("button", { name: catalogs[locale].Signature.save }));
    await screen.findByText(signature.signer_name, { exact: false });
  }

  test("muestra firmante, cargo, fecha y hora de Madrid, técnico y huella abreviada", async () => {
    await saveOk();
    const text = document.body.textContent!;
    expect(text).toContain("Marta Ruiz");
    expect(text).toContain("Responsable de mantenimiento");
    expect(text).toContain(TECH);
    expect(text).toMatch(/(?<!\d)10:30(?!\d)/); // 08:30 UTC en verano = 10:30 Europe/Madrid
    expect(text).not.toMatch(/(?<!\d)08:30(?!\d)/);
    expect(text).toMatch(/14\D+(0?7|jul)/i);
    expect(text).toContain("a1b2c3d4e5f6"); // 12 primeros caracteres
    expect(text).not.toContain(SIGNATURE_HASH);
  });

  test("en invierno la hora es UTC+1 (08:30 UTC = 09:30)", async () => {
    await saveOk(makeSignature({ signed_at: "2026-01-15T08:30:00Z" }));
    expect(document.body.textContent).toMatch(/(?<!\d)09:30(?!\d)/);
  });

  test("ya no hay canvas, ni campos, ni botones de guardar o borrar", async () => {
    await saveOk();
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(screen.queryByLabelText(/nombre del firmante/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /guardar conformidad/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /borrar/i })).toBeNull();
  });

  test("avisa de que se guardó (role=status) y refresca la pantalla del servidor", async () => {
    await saveOk();
    expect(screen.getByRole("status")).toBeTruthy();
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  test("el título es «Conformidad con la intervención» y no hay «firma digital» ni «firma electrónica»", async () => {
    await saveOk();
    expect(screen.getByRole("heading", { name: "Conformidad con la intervención" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/firma (digital|electr[oó]nica)/i);
  });

  test("en inglés: textos del catálogo en en-GB, hora de Madrid y sin términos prohibidos", async () => {
    await saveOk(makeSignature(), "en");
    const text = document.body.textContent!;
    expect(text).toMatch(/(?<!\d)10:30(?!\d)/);
    expect(text).toContain("14/07/2026 · 10:30"); // A5: dd/mm/aaaa también en inglés
    expect(text).not.toMatch(/(digital|electronic) signature/i);
    expect(screen.queryByRole("button", { name: /guardar/i })).toBeNull();
  });
});

describe("con firma ya guardada (prop del servidor)", () => {
  test("solo el resumen, sin canvas, aunque canSign sea true", () => {
    renderSection({ signature: makeSignature() });
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(screen.queryByRole("button", { name: /guardar conformidad/i })).toBeNull();
    expect(document.body.textContent).toContain("Marta Ruiz");
    expect(document.body.textContent).toContain("a1b2c3d4e5f6");
  });

  test("también cuando la OT ya no está en ejecución (pendiente de aprobación)", () => {
    renderSection({ signature: makeSignature(), status: "pending_approval", canSign: false });
    expect(document.body.textContent).toContain("Marta Ruiz");
  });

  test("el resumen es una lista de descripción (dl) con etiquetas, no un formulario", () => {
    renderSection({ signature: makeSignature() });
    const section = screen.getByRole("region", { name: "Conformidad con la intervención" });
    expect(section.querySelector("dl")).not.toBeNull();
    expect(within(section).queryAllByRole("textbox")).toHaveLength(0);
  });
});

describe("errores del servidor", () => {
  async function submitWith(status: number, body: object) {
    const seen = post(status, body);
    renderSection();
    drawStroke(canvas());
    await fill();
    await userEvent.click(saveButton());
    return seen;
  }

  test("409 already_signed: pide el resumen existente (GET) y lo muestra sin canvas", async () => {
    const existing = makeSignature({ signer_name: "Luis Prado", signer_role: "Titular" });
    getReturns(200, existing);
    await submitWith(409, apiError("already_signed"));
    await screen.findByText("Luis Prado", { exact: false });
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(screen.queryByRole("button", { name: /guardar conformidad/i })).toBeNull();
    expect(nav.refresh).toHaveBeenCalled();
  });

  test("409 already_signed y el GET falla: mensaje claro, sin códigos, y se refresca", async () => {
    getReturns(500, apiError("internal"));
    await submitWith(409, apiError("already_signed"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/already_signed|409|500/);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  test("409 work_order_not_editable: la OT ha cambiado, se refresca", async () => {
    await submitWith(409, apiError("work_order_not_editable"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/ha cambiado|ya no está en ejecución/i);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
  });

  test.each([
    ["invalid_signature_image", apiError("invalid_signature_image")],
    ["validation_error", apiError("validation_error", { fields: [{ loc: ["body", "signer_name"], message: "x" }] })],
    ["checklist_incomplete", apiError("checklist_incomplete", { missing_items: ["filters"], missing_measurements: [] })],
  ])("422 %s: mensaje claro, sin códigos técnicos, y no se pierde lo escrito", async (code, body) => {
    await submitWith(422, body);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent!.length).toBeGreaterThan(10);
    expect(alert.textContent).not.toMatch(/invalid_signature_image|validation_error|checklist_incomplete|422|snake_case|signer_name|body/);
    expect(alert.textContent).not.toContain("mensaje técnico");
    expect(canvas()).toBeTruthy();
    expect(nameField().value).toBe("Marta Ruiz");
    expect(code).toBeTruthy();
  });

  test("422 photos_missing: mismo mensaje que la sección de fotos y no se pierde lo escrito", async () => {
    await submitWith(
      422,
      apiError("photos_missing", { photos_count: 2, photos_required: 3 }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Faltan fotos: tienes 2 de 3 mínimas.");
    expect(alert.textContent).not.toMatch(/photos_missing|photos_count|422/);
    expect(canvas()).toBeTruthy();
    expect(nameField().value).toBe("Marta Ruiz");
  });

  test("422 checklist_incomplete: indica que falta completar el checklist", async () => {
    await submitWith(422, apiError("checklist_incomplete", { missing_items: ["filters"], missing_measurements: [] }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/checklist/i);
  });

  test.each([401, 403, 404, 500])("%i: error con texto del catálogo, nunca el mensaje de la API", async (status) => {
    await submitWith(status, apiError("x"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("mensaje técnico");
    expect(saveButton().disabled).toBe(false);
  });
});
