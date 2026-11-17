import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { TechnicianOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makeDetail } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/manager/work-orders",
}));

import { AssignWorkOrderForm } from "@/components/manager/AssignWorkOrderForm";
import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";

const es = catalogs.es;
const ORIGIN = "http://localhost:3000";
const ASSIGN_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/assign`;
const ANA: TechnicianOut = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ana Técnica" };
const LUIS: TechnicianOut = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Luis Técnico" };
const INACTIVE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

beforeEach(() => {
  nav.refresh.mockClear();
  nav.push.mockClear();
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

type Props = Partial<React.ComponentProps<typeof AssignWorkOrderForm>>;

function renderForm(props: Props = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <AssignWorkOrderForm
      workOrderId={WO_ID}
      currentTechnicianId={null}
      currentDate={null}
      technicians={[ANA, LUIS]}
      {...props}
    />,
    locale,
  );
}

const select = () => screen.getByLabelText(es.WorkOrders.assign.technician) as HTMLSelectElement;
const dateInput = () => screen.getByLabelText(es.WorkOrders.assign.date) as HTMLInputElement;
const submit = () => screen.getByRole("button", { name: es.WorkOrders.assign.submit }) as HTMLButtonElement;

function assignReturns(status: number, body: object = {}) {
  const seen: Array<{ request: Request; body: unknown }> = [];
  server.use(
    http.post(ASSIGN_URL, async ({ request }) => {
      seen.push({ request: request.clone(), body: await request.clone().json() });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

async function fill(technicianId: string, date: string) {
  await userEvent.selectOptions(select(), technicianId);
  fireEvent.change(dateInput(), { target: { value: date } });
}

describe("AssignWorkOrderForm", () => {
  test("envío correcto: cuerpo exacto con la fecha como texto, por el proxy y con CSRF", async () => {
    const seen = assignReturns(200, makeDetail({ status: "assigned" }));
    renderForm();
    await fill(LUIS.id, "2026-12-31");
    await userEvent.click(submit());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(seen).toHaveLength(1);
    const { request, body } = seen[0]!;
    expect(body).toEqual({ technician_id: LUIS.id, scheduled_date: "2026-12-31" });
    expect(await request.clone().text()).toBe(`{"technician_id":"${LUIS.id}","scheduled_date":"2026-12-31"}`);
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/transitions/assign`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("la fecha no se desplaza con la zona horaria (1 de enero a las 00:30 Madrid)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));
    const seen = assignReturns(200, makeDetail());
    renderForm();
    await fill(ANA.id, "2027-01-01");
    vi.useRealTimers();
    await userEvent.click(submit());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]!.body).toEqual({ technician_id: ANA.id, scheduled_date: "2027-01-01" });
  });

  test("sin fecha no se envía y se marca el campo", async () => {
    const seen = assignReturns(200);
    renderForm();
    await userEvent.selectOptions(select(), ANA.id);
    await userEvent.click(submit());
    expect(await screen.findByText(es.Forms.fieldErrors.required)).toBeTruthy();
    expect(dateInput().getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
  });

  test("sin técnico no se envía y se marca el campo", async () => {
    const seen = assignReturns(200);
    renderForm();
    fireEvent.change(dateInput(), { target: { value: "2026-12-31" } });
    await userEvent.click(submit());
    expect(await screen.findByText(es.Forms.fieldErrors.required)).toBeTruthy();
    expect(select().getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
  });

  test("la lista de técnicos es solo la que llega (activos): el inactivo no aparece", () => {
    renderForm();
    const names = Array.from(select().options).map((option) => option.textContent);
    expect(names).toEqual([es.Forms.choose, ANA.name, LUIS.name]);
    expect(Array.from(select().options).some((option) => option.value === INACTIVE_ID)).toBe(false);
  });

  test("reasignar: sale relleno con el técnico y la fecha actuales", () => {
    renderForm({ currentTechnicianId: LUIS.id, currentDate: "2026-07-14" });
    expect(select().value).toBe(LUIS.id);
    expect(dateInput().value).toBe("2026-07-14");
    expect(screen.queryByText(es.WorkOrders.manager.technician.unavailable)).toBeNull();
  });

  test("reasignar con técnico que ya no está en la lista: selector vacío, aviso y obliga a elegir otro", async () => {
    const seen = assignReturns(200);
    renderForm({ currentTechnicianId: INACTIVE_ID, currentDate: "2026-07-14" });
    expect(select().value).toBe("");
    expect(screen.getByText(es.WorkOrders.manager.technician.unavailable)).toBeTruthy();
    expect(dateInput().value).toBe("2026-07-14");
    await userEvent.click(submit());
    expect(await screen.findByText(es.Forms.fieldErrors.required)).toBeTruthy();
    expect(seen).toHaveLength(0);
    await userEvent.selectOptions(select(), ANA.id);
    await userEvent.click(submit());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(seen[0]!.body).toEqual({ technician_id: ANA.id, scheduled_date: "2026-07-14" });
  });

  test("OT sin asignar: selector y fecha vacíos y sin aviso de técnico no disponible", () => {
    renderForm();
    expect(select().value).toBe("");
    expect(dateInput().value).toBe("");
    expect(screen.queryByText(es.WorkOrders.manager.technician.unavailable)).toBeNull();
  });

  test("409: «La OT ha cambiado; recarga», no refresca solo y «Recargar» refresca", async () => {
    assignReturns(409, { error: { code: "invalid_transition", message: "SECRETO-DE-LA-API" } });
    renderForm();
    await fill(ANA.id, "2026-12-31");
    await userEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.WorkOrders.assign.errors.conflict);
    expect(es.WorkOrders.assign.errors.conflict).toBe("La OT ha cambiado; recarga.");
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: es.WorkOrders.assign.refresh }));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  test("422 con campos: error en cada campo, sin mostrar el texto de la API", async () => {
    assignReturns(422, {
      error: {
        code: "validation_error",
        message: "SECRETO-DE-LA-API",
        fields: [{ loc: ["body", "scheduled_date"], message: "SECRETO-DE-LA-API" }],
      },
    });
    renderForm();
    await fill(ANA.id, "2026-12-31");
    await userEvent.click(submit());
    expect(await screen.findByText(es.Forms.fieldErrors.invalid)).toBeTruthy();
    expect(dateInput().getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("422 invalid_technician: marca el técnico con su texto", async () => {
    assignReturns(422, { error: { code: "invalid_technician", message: "x" } });
    renderForm();
    await fill(ANA.id, "2026-12-31");
    await userEvent.click(submit());
    expect(await screen.findByText(es.WorkOrders.assign.errors.invalid_technician)).toBeTruthy();
    expect(select().getAttribute("aria-invalid")).toBe("true");
  });

  const cases: Array<[number, "forbidden" | "not_found" | "unauthorized" | "server_error"]> = [
    [403, "forbidden"],
    [404, "not_found"],
    [401, "unauthorized"],
    [500, "server_error"],
  ];
  test.each(cases)("%i muestra su aviso y no refresca", async (status, key) => {
    assignReturns(status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderForm();
    await fill(ANA.id, "2026-12-31");
    await userEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.WorkOrders.assign.errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(submit().disabled).toBe(false);
  });

  test("sin doble envío: el botón se desactiva mientras la petición está en curso", async () => {
    let calls = 0;
    server.use(
      http.post(ASSIGN_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail({ status: "assigned" }));
      }),
    );
    const user = userEvent.setup();
    renderForm();
    await fill(ANA.id, "2026-12-31");
    const btn = submit();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(es.WorkOrders.assign.submitting);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  test("sin cookie CSRF no llama a la API y pide entrar de nuevo", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = assignReturns(200);
    renderForm();
    await fill(ANA.id, "2026-12-31");
    await userEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.WorkOrders.assign.errors.unauthorized);
    expect(seen).toHaveLength(0);
  });

  test("en inglés usa los textos ingleses", () => {
    renderForm({}, "en");
    expect(screen.getByRole("button", { name: catalogs.en.WorkOrders.assign.submit })).toBeTruthy();
    expect(catalogs.en.WorkOrders.assign.submit).not.toBe(es.WorkOrders.assign.submit);
  });
});

describe("Asignar en el detalle del gerente", () => {
  const assignable = ["pending", "assigned"] as const;
  const notAssignable = ["in_progress", "pending_approval", "completed", "cancelled"] as const;

  test.each(assignable)("en %s sale el formulario con el botón Asignar", (status) => {
    renderIntl(<ManagerWorkOrderDetailView workOrder={makeDetail({ status })} technicians={[ANA]} />);
    expect(screen.getByRole("button", { name: es.WorkOrders.assign.submit })).toBeTruthy();
  });

  test.each(notAssignable)("en %s no hay botón Asignar ni formulario", (status) => {
    renderIntl(<ManagerWorkOrderDetailView workOrder={makeDetail({ status })} technicians={[ANA]} />);
    expect(screen.queryByRole("button", { name: es.WorkOrders.assign.submit })).toBeNull();
    expect(screen.queryByLabelText(es.WorkOrders.assign.technician)).toBeNull();
  });

  test("en assigned el formulario sale relleno con el técnico y la fecha de la OT", () => {
    renderIntl(
      <ManagerWorkOrderDetailView
        workOrder={makeDetail({ status: "assigned", assigned_technician_id: ANA.id, scheduled_date: "2026-07-14" })}
        technicians={[ANA, LUIS]}
      />,
    );
    expect((screen.getByLabelText(es.WorkOrders.assign.technician) as HTMLSelectElement).value).toBe(ANA.id);
    expect((screen.getByLabelText(es.WorkOrders.assign.date) as HTMLInputElement).value).toBe("2026-07-14");
  });

  test("en pending, sin técnico ni fecha, sale vacío", () => {
    renderIntl(
      <ManagerWorkOrderDetailView
        workOrder={makeDetail({ status: "pending", assigned_technician_id: null, scheduled_date: null })}
        technicians={[ANA]}
      />,
    );
    expect((screen.getByLabelText(es.WorkOrders.assign.technician) as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText(es.WorkOrders.assign.date) as HTMLInputElement).value).toBe("");
  });

  test("no aparecen botones de aprobar ni de subsanar (parte 3)", () => {
    renderIntl(<ManagerWorkOrderDetailView workOrder={makeDetail({ status: "pending_approval" })} technicians={[ANA]} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
