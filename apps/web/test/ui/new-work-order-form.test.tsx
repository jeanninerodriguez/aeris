import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { EquipmentOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makeDetail } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/manager/work-orders/new",
}));

import { WorkOrderForm } from "@/components/forms/WorkOrderForm";

const es = catalogs.es;
const ORIGIN = "http://localhost:3000";
const CREATE_URL = `${ORIGIN}/api/v1/work-orders`;
const INSTALLATION_ID = "66666666-6666-4666-8666-666666666666";
const OTHER_INSTALLATION_ID = "77777777-7777-4777-8777-777777777777";
const EQ1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const EQ2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const FOREIGN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

function equipment(id: string, installationId: string, location: string): EquipmentOut {
  return {
    id,
    installation_id: installationId,
    typology: "wall_split",
    brand: "Daikin",
    model: "FTXM",
    location,
    serial_number: null,
    periodicity_months: 6,
    created_at: "2026-07-01T08:00:00Z",
    updated_at: "2026-07-01T08:00:00Z",
  };
}

const EQUIPMENT = [equipment(EQ1, INSTALLATION_ID, "Sala 1"), equipment(EQ2, INSTALLATION_ID, "Sala 2")];

beforeEach(() => {
  nav.push.mockClear();
  nav.refresh.mockClear();
  const patched = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  document.cookie = "aeris_csrf=csrf-tok; path=/";
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function renderForm(list: readonly EquipmentOut[] = EQUIPMENT) {
  return renderIntl(<WorkOrderForm installationId={INSTALLATION_ID} equipment={list} />);
}

const f = es.WorkOrders.create.fields;
const submit = () => screen.getByRole("button", { name: es.WorkOrders.create.submit }) as HTMLButtonElement;
const group = (name: string) => screen.getByRole("group", { name });

async function pickType(value = "preventive") {
  await userEvent.selectOptions(screen.getByLabelText(f.type), value);
}
async function pickYesNo(name: string, answer: "yes" | "no") {
  await userEvent.click(within(group(name)).getByRole("radio", { name: es.WorkOrders[answer] }));
}
async function fillRequired() {
  await pickType();
  await userEvent.click(within(group(f.equipment)).getByRole("checkbox", { name: /Sala 1/ }));
  await pickYesNo(f.refrigerant, "no");
  await pickYesNo(f.checklist, "yes");
}

function createReturns(status: number, body: object = {}) {
  const seen: Array<{ request: Request; body: unknown }> = [];
  server.use(
    http.post(CREATE_URL, async ({ request }) => {
      seen.push({ request: request.clone(), body: await request.clone().json() });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("WorkOrderForm (nueva OT)", () => {
  test("refrigerante y checklist salen sin ninguna opción marcada", () => {
    renderForm();
    for (const name of [f.refrigerant, f.checklist]) {
      for (const radio of within(group(name)).getAllByRole("radio") as HTMLInputElement[]) {
        expect(radio.checked).toBe(false);
      }
    }
  });

  test("solo se ofrecen los equipos de la instalación: uno de otra no se puede elegir", () => {
    renderForm([...EQUIPMENT, equipment(FOREIGN, OTHER_INSTALLATION_ID, "Sótano ajeno")]);
    const boxes = within(group(f.equipment)).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(screen.queryByText(/Sótano ajeno/)).toBeNull();
  });

  test("sin rellenar nada: errores en los obligatorios y ninguna petición", async () => {
    const seen = createReturns(201, makeDetail());
    renderForm();
    await userEvent.click(submit());
    expect((await screen.findAllByText(es.Forms.fieldErrors.required)).length).toBeGreaterThanOrEqual(4);
    expect(screen.getByLabelText(f.type).getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
    expect(nav.push).not.toHaveBeenCalled();
  });

  test("envío correcto: cuerpo exacto por el proxy con CSRF y va al detalle de la OT nueva", async () => {
    const seen = createReturns(201, { ...makeDetail({ status: "pending", id: WO_ID }) });
    renderForm();
    await fillRequired();
    await userEvent.type(screen.getByLabelText(new RegExp(f.reason)), " Revisión anual ");
    await userEvent.selectOptions(screen.getByLabelText(new RegExp(f.criticality)), "high");
    await userEvent.click(submit());
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/manager/work-orders/${WO_ID}`));
    expect(seen).toHaveLength(1);
    const { request, body } = seen[0]!;
    expect(body).toEqual({
      installation_id: INSTALLATION_ID,
      type: "preventive",
      equipment_ids: [EQ1],
      involves_refrigerant: false,
      has_checklist: true,
      criticality: "high",
      reason: "Revisión anual",
      description: null,
    });
    expect(new URL(request.url).pathname).toBe("/api/v1/work-orders");
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
    // Crear no asigna: una sola llamada, sin técnico ni fecha en el cuerpo.
    expect(body).not.toHaveProperty("technician_id");
    expect(body).not.toHaveProperty("scheduled_date");
  });

  test("varios equipos se envían todos, en orden", async () => {
    const seen = createReturns(201, makeDetail());
    renderForm();
    await pickType("corrective");
    for (const label of [/Sala 2/, /Sala 1/]) {
      await userEvent.click(within(group(f.equipment)).getByRole("checkbox", { name: label }));
    }
    await pickYesNo(f.refrigerant, "yes");
    await pickYesNo(f.checklist, "no");
    await userEvent.click(submit());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(new Set((seen[0]!.body as { equipment_ids: string[] }).equipment_ids)).toEqual(new Set([EQ1, EQ2]));
    expect(seen[0]!.body).toMatchObject({ type: "corrective", involves_refrigerant: true, has_checklist: false });
  });

  test("422 con campos: errores en esos campos y sin mostrar el texto de la API", async () => {
    createReturns(422, {
      error: {
        code: "validation_error",
        message: "SECRETO-DE-LA-API",
        fields: [{ loc: ["body", "reason"], message: "SECRETO-DE-LA-API" }],
      },
    });
    renderForm();
    await fillRequired();
    await userEvent.click(submit());
    expect(await screen.findByText(es.Forms.fieldErrors.invalid)).toBeTruthy();
    expect(screen.getByLabelText(new RegExp(f.reason)).getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.push).not.toHaveBeenCalled();
    expect(submit().disabled).toBe(false);
  });

  test("422 sin campos conocidos: aviso general de validación", async () => {
    createReturns(422, { error: { code: "validation_error", message: "x" } });
    renderForm();
    await fillRequired();
    await userEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.validation);
  });

  const cases: Array<[number, keyof typeof es.Errors]> = [
    [403, "forbidden"],
    [404, "not_found"],
    [401, "session"],
    [500, "server_error"],
  ];
  test.each(cases)("%i muestra el aviso habitual y no navega", async (status, key) => {
    createReturns(status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderForm();
    await fillRequired();
    await userEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.push).not.toHaveBeenCalled();
  });

  test("sin doble envío: el botón se desactiva mientras la petición está en curso", async () => {
    let calls = 0;
    server.use(
      http.post(CREATE_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail(), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await fillRequired();
    const btn = submit();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(es.Forms.saving);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  test("sin cookie CSRF no llama a la API y pide entrar de nuevo", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = createReturns(201, makeDetail());
    renderForm();
    await fillRequired();
    await userEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.session);
    expect(seen).toHaveLength(0);
  });
});
