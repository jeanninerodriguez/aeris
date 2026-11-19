import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ChecklistOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makeChecklist } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

import { ChecklistSection } from "@/components/technician/ChecklistSection";

const es = catalogs.es.Checklist;
const ORIGIN = "http://localhost:3000";
const PUT_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/checklist`;

beforeEach(() => {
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

function renderSection(
  checklist: ChecklistOut = makeChecklist(),
  status: "in_progress" | "pending_approval" | "assigned" = "in_progress",
  locale: "es" | "en" = "es",
) {
  return renderIntl(<ChecklistSection workOrderId={WO_ID} status={status} checklist={checklist} />, locale);
}

function putReturns(status: number, body: Record<string, unknown> = {}) {
  const seen: Request[] = [];
  const bodies: unknown[] = [];
  server.use(
    http.put(PUT_URL, async ({ request }) => {
      seen.push(request.clone());
      bodies.push(await request.clone().json());
      return HttpResponse.json(body, { status });
    }),
  );
  return { seen, bodies };
}

const group = (name: string) => screen.getByRole("group", { name });
const choice = (item: string, label: string) => within(group(item)).getByRole("button", { name: label });
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getByRole("button", { name: es.save }) as HTMLButtonElement;

describe("ChecklistSection editable", () => {
  test("carga sin respuestas: ítems en orden, ninguno elegido, mediciones vacías", () => {
    renderSection();
    expect(screen.getAllByRole("group")).toHaveLength(3);
    expect(screen.getAllByText(/Filtros limpios|Bomba de condensados|Batería limpia/).map((n) => n.textContent)).toEqual([
      "Filtros limpios",
      "Bomba de condensados",
      "Batería limpia",
    ]);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(field(es.measurements.supply_air_temp_c).value).toBe("");
    expect(field(es.measurements.return_air_temp_c).value).toBe("");
    expect(field(es.measurements.air_speed_ms).value).toBe("");
    expect(field(es.measurements.supply_air_temp_c).getAttribute("inputmode")).toBe("decimal");
  });

  test("carga las respuestas y mediciones guardadas (coma decimal)", () => {
    const checklist = makeChecklist({ supply_air_temp_c: 12.5, return_air_temp_c: 24, air_speed_ms: 0 });
    checklist.items[0]!.result = "ok";
    checklist.items[1]!.result = "na";
    checklist.items[2]!.result = "incident";
    checklist.items[2]!.observation = "Muy sucia";
    renderSection(checklist);
    expect(choice("Filtros limpios", es.results.ok).getAttribute("aria-pressed")).toBe("true");
    expect(choice("Filtros limpios", es.results.incident).getAttribute("aria-pressed")).toBe("false");
    expect(choice("Bomba de condensados", es.results.na).getAttribute("aria-pressed")).toBe("true");
    expect(choice("Batería limpia", es.results.incident).getAttribute("aria-pressed")).toBe("true");
    expect((within(group("Batería limpia")).getByLabelText(es.observation) as HTMLTextAreaElement).value).toBe("Muy sucia");
    expect(field(es.measurements.supply_air_temp_c).value).toBe("12,5");
    expect(field(es.measurements.return_air_temp_c).value).toBe("24");
    expect(field(es.measurements.air_speed_ms).value).toBe("0");
  });

  test("etiquetas en el idioma de la interfaz", () => {
    renderSection(makeChecklist(), "in_progress", "en");
    expect(screen.getByRole("group", { name: "Filters clean" })).toBeTruthy();
  });

  test("«No aplica» solo en el ítem que lo admite", () => {
    renderSection();
    expect(within(group("Bomba de condensados")).getByRole("button", { name: es.results.na })).toBeTruthy();
    expect(within(group("Filtros limpios")).queryByRole("button", { name: es.results.na })).toBeNull();
    expect(within(group("Batería limpia")).queryByRole("button", { name: es.results.na })).toBeNull();
  });

  test("botones de al menos 44 px (min-h-11) y aria-pressed", () => {
    renderSection();
    for (const button of within(group("Filtros limpios")).getAllByRole("button")) {
      expect(button.className).toContain("min-h-11");
      expect(button.getAttribute("aria-pressed")).toBe("false");
    }
  });

  test("Incidencia muestra la observación; al elegir otro resultado se oculta", async () => {
    const user = userEvent.setup();
    renderSection();
    const g = group("Filtros limpios");
    expect(within(g).queryByLabelText(es.observation)).toBeNull();
    await user.click(choice("Filtros limpios", es.results.incident));
    expect(within(g).getByLabelText(es.observation)).toBeTruthy();
    await user.click(choice("Filtros limpios", es.results.ok));
    expect(within(g).queryByLabelText(es.observation)).toBeNull();
    expect(choice("Filtros limpios", es.results.ok).getAttribute("aria-pressed")).toBe("true");
  });

  test("Incidencia sin observación no envía y marca el campo", async () => {
    const user = userEvent.setup();
    const { seen } = putReturns(200);
    renderSection();
    await user.click(choice("Filtros limpios", es.results.incident));
    await user.click(save());
    expect(within(group("Filtros limpios")).getByText(es.fieldErrors.required)).toBeTruthy();
    expect(within(group("Filtros limpios")).getByLabelText(es.observation).getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
  });

  test("medición fuera de rango o inválida no envía y muestra su texto", async () => {
    const user = userEvent.setup();
    const { seen } = putReturns(200);
    renderSection();
    await user.type(field(es.measurements.supply_air_temp_c), "150");
    await user.type(field(es.measurements.air_speed_ms), "abc");
    await user.click(save());
    expect(screen.getByText(es.fieldErrors.out_of_range_temp)).toBeTruthy();
    expect(screen.getByText(es.fieldErrors.invalid)).toBeTruthy();
    expect(field(es.measurements.supply_air_temp_c).getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
  });

  test("PUT: cuerpo exacto (mediciones con coma como número), CSRF y same-origin", async () => {
    const user = userEvent.setup();
    const { seen, bodies } = putReturns(200, makeChecklist() as unknown as Record<string, unknown>);
    renderSection();
    await user.click(choice("Filtros limpios", es.results.ok));
    await user.click(choice("Bomba de condensados", es.results.na));
    await user.click(choice("Batería limpia", es.results.incident));
    await user.type(within(group("Batería limpia")).getByLabelText(es.observation), "  Sucia  ");
    await user.type(field(es.measurements.supply_air_temp_c), "12,5");
    await user.type(field(es.measurements.air_speed_ms), "0,4");
    await user.click(save());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(seen).toHaveLength(1);
    const request = seen[0]!;
    expect(request.method).toBe("PUT");
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/checklist`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
    expect(bodies[0]).toEqual({
      answers: [
        { item_code: "filters", result: "ok", observation: null },
        { item_code: "pump", result: "na", observation: null },
        { item_code: "coil", result: "incident", observation: "Sucia" },
      ],
      supply_air_temp_c: 12.5,
      air_speed_ms: 0.4,
    });
  });

  test("medición con valor guardado y vaciada: se envía null; vacía que sigue vacía: no se envía", async () => {
    const user = userEvent.setup();
    const { bodies } = putReturns(200);
    renderSection(makeChecklist({ supply_air_temp_c: 12.5 }));
    await user.clear(field(es.measurements.supply_air_temp_c));
    await user.click(save());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(bodies[0]).toEqual({ answers: [], supply_air_temp_c: null });
    expect("return_air_temp_c" in (bodies[0] as object)).toBe(false);
    expect("air_speed_ms" in (bodies[0] as object)).toBe(false);
  });

  test("tras guardar un valor nuevo, vaciarlo después también envía null", async () => {
    const user = userEvent.setup();
    const { bodies } = putReturns(200);
    renderSection();
    await user.type(field(es.measurements.return_air_temp_c), "5");
    await user.click(save());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    await user.clear(field(es.measurements.return_air_temp_c));
    await user.click(save());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(2));
    expect(bodies[0]).toEqual({ answers: [], return_air_temp_c: 5 });
    expect(bodies[1]).toEqual({ answers: [], return_air_temp_c: null });
  });

  test("éxito: aviso de guardado (status), refresca y no hay alerta", async () => {
    const user = userEvent.setup();
    putReturns(200);
    renderSection();
    await user.click(save());
    expect((await screen.findByRole("status")).textContent).toContain(es.saved);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("sin doble envío: se bloquea mientras guarda", async () => {
    let calls = 0;
    server.use(
      http.put(PUT_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderSection();
    const btn = save();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(es.saving);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  test("409: «La OT ya no está en ejecución.» y refresca", async () => {
    const user = userEvent.setup();
    putReturns(409, { error: { code: "work_order_not_editable", message: "SECRETO-DE-LA-API" } });
    renderSection();
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("La OT ya no está en ejecución.");
    expect(alert.textContent).toContain(es.errors.conflict);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
  });

  const cases: Array<[number, "forbidden" | "server_error" | "unauthorized"]> = [
    [403, "forbidden"],
    [500, "server_error"],
    [502, "server_error"],
    [401, "unauthorized"],
  ];
  test.each(cases)("%i muestra su texto, no refresca y deja reintentar", async (status, key) => {
    const user = userEvent.setup();
    putReturns(status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderSection();
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(save().disabled).toBe(false);
  });

  test("401 y sin cookie CSRF ofrecen iniciar sesión (sin llamar a la API si falta la cookie)", async () => {
    const user = userEvent.setup();
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const { seen } = putReturns(200);
    renderSection();
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.errors.unauthorized);
    expect(within(alert).getByRole("link", { name: catalogs.es.Errors.signIn }).getAttribute("href")).toBe("/login");
    expect(seen).toHaveLength(0);
  });

  test("sin red: aviso de sin conexión y se conservan los datos escritos", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.put(PUT_URL, () => HttpResponse.error()));
    renderSection();
    await user.type(field(es.measurements.supply_air_temp_c), "9");
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.errors.offline);
    expect(field(es.measurements.supply_air_temp_c).value).toBe("9");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("422 de una medición: error junto a ese campo", async () => {
    const user = userEvent.setup();
    putReturns(422, {
      error: { code: "validation_error", message: "x", fields: [{ loc: ["body", "return_air_temp_c"], message: "x" }] },
    });
    renderSection();
    await user.click(save());
    await waitFor(() => expect(field(es.measurements.return_air_temp_c).getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByText(es.fieldErrors.invalid)).toBeTruthy();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("422 sin campo identificable (o de respuestas): mensaje general", async () => {
    const user = userEvent.setup();
    putReturns(422, { error: { code: "invalid_item_code", message: "x" } });
    renderSection();
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.errors.validation);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("ChecklistSection solo lectura", () => {
  test("fuera de ejecución: sin botones de elegir ni Guardar, con lo guardado y «—»", () => {
    const checklist = makeChecklist({ supply_air_temp_c: 12.5 });
    checklist.items[0]!.result = "ok";
    checklist.items[2]!.result = "incident";
    checklist.items[2]!.observation = "Muy sucia";
    renderSection(checklist, "pending_approval");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).toContain("Filtros limpios");
    expect(text).toContain(es.results.ok);
    expect(text).toContain(es.results.incident);
    expect(text).toContain("Muy sucia");
    expect(text).toContain("12,5");
    expect(text).toContain(es.empty);
  });

  test("estado asignada: también solo lectura", () => {
    renderSection(makeChecklist(), "assigned");
    expect(screen.queryByRole("button", { name: es.save })).toBeNull();
  });
});
