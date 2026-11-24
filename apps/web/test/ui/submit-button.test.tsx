import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ChecklistOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { USER_ID, WO_ID, makeChecklist, makeDetail } from "./helpers/fixtures";
import { installCanvas } from "./helpers/canvas";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

import { SubmitWorkOrderButton } from "@/components/technician/SubmitWorkOrderButton";
import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";

const es = catalogs.es;
const en = catalogs.en;
const submit = es.WorkOrders.submit;
const ORIGIN = "http://localhost:3000";
const SUBMIT_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/submit`;
const PUT_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/checklist`;

beforeEach(() => {
  installCanvas();
  nav.refresh.mockClear();
  const patched = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  document.cookie = "aeris_csrf=csrf-tok; path=/";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

type Props = Partial<React.ComponentProps<typeof SubmitWorkOrderButton>>;

function renderButton(props: Props = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <SubmitWorkOrderButton workOrderId={WO_ID} status="in_progress" checklist={makeChecklist()} {...props} />,
    locale,
  );
}

const sendButton = (label = submit.label) => screen.getByRole("button", { name: label }) as HTMLButtonElement;

function submitReturns(status: number, body: object = {}) {
  const seen: Array<{ request: Request; text: string }> = [];
  server.use(
    http.post(SUBMIT_URL, async ({ request }) => {
      seen.push({ request: request.clone(), text: await request.clone().text() });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("visibilidad", () => {
  test("solo hay botón con la OT en ejecución", () => {
    const { unmount } = renderButton({ status: "in_progress" });
    expect(sendButton()).toBeTruthy();
    unmount();
    for (const status of ["assigned", "pending_approval", "pending", "finalized"]) {
      const view = renderButton({ status: status as never });
      expect(screen.queryByRole("button", { name: submit.label })).toBeNull();
      view.unmount();
    }
  });

  test("botón grande y táctil: w-full y min-h-11", () => {
    renderButton();
    expect(sendButton().className).toContain("w-full");
    expect(sendButton().className).toMatch(/min-h-11|touch-target/);
  });
});

describe("envío", () => {
  test("POST a la transición submit con CSRF y sin cuerpo", async () => {
    const seen = submitReturns(200, makeDetail({ status: "pending_approval" }));
    renderButton();
    await userEvent.click(sendButton());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(seen).toHaveLength(1);
    const { request, text } = seen[0]!;
    expect(request.method).toBe("POST");
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/transitions/submit`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
    expect(text).toBe("");
  });

  test("éxito: aviso «Enviada a aprobación» y refresh", async () => {
    submitReturns(200, makeDetail({ status: "pending_approval" }));
    renderButton();
    await userEvent.click(sendButton());
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toBe(submit.success);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("sin doble envío: dos clics = un POST", async () => {
    let calls = 0;
    server.use(
      http.post(SUBMIT_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail({ status: "pending_approval" }));
      }),
    );
    const user = userEvent.setup();
    renderButton();
    const btn = sendButton();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(submit.submitting);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  test("OT sin checklist (checklist null): el botón aparece y envía", async () => {
    const seen = submitReturns(200, makeDetail({ status: "pending_approval" }));
    renderButton({ checklist: null });
    await userEvent.click(sendButton());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(seen).toHaveLength(1);
  });
});

describe("422 checklist_incomplete", () => {
  const incomplete = (items: string[], measurements: string[]) => ({
    error: {
      code: "checklist_incomplete",
      message: "SECRETO-DE-LA-API",
      missing_items: items,
      missing_measurements: measurements,
    },
  });

  test("lista etiquetas de ítems y nombres de mediciones en español, nunca códigos", async () => {
    submitReturns(422, incomplete(["filters", "coil"], ["supply_air_temp_c", "air_speed_ms"]));
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    const items = within(alert).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "Filtros limpios",
      "Batería limpia",
      es.Checklist.measurements.supply_air_temp_c,
      es.Checklist.measurements.air_speed_ms,
    ]);
    const text = document.body.textContent ?? "";
    for (const code of ["filters", "coil", "supply_air_temp_c", "air_speed_ms", "checklist_incomplete"]) {
      expect(text).not.toContain(code);
    }
    expect(text).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("en inglés usa las etiquetas y mediciones en inglés", async () => {
    submitReturns(422, incomplete(["pump"], ["return_air_temp_c"]));
    renderButton({}, "en");
    await userEvent.click(sendButton(en.WorkOrders.submit.label));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Condensate pump",
      en.Checklist.measurements.return_air_temp_c,
    ]);
  });

  test("ítem que no está en la plantilla cargada: texto genérico, nunca el código", async () => {
    submitReturns(422, incomplete(["codigo_raro"], ["medicion_rara"]));
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("codigo_raro");
    expect(alert.textContent).not.toContain("medicion_rara");
    expect(alert.textContent).toContain(submit.unknownItem);
  });

  test("sin checklist cargado, todo ítem pendiente sale como texto genérico", async () => {
    submitReturns(422, incomplete(["filters"], []));
    renderButton({ checklist: null });
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("filters");
    expect(alert.textContent).toContain(submit.unknownItem);
  });
});

describe("errores", () => {
  test("409: «La OT ya no está en ejecución.» y refresh", async () => {
    submitReturns(409);
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("La OT ya no está en ejecución.");
    expect(alert.textContent).toContain(submit.errors.conflict);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
  });

  test("403 muestra el mensaje estándar y no refresca", async () => {
    submitReturns(403, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.Errors.forbidden);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("401 ofrece iniciar sesión", async () => {
    submitReturns(401);
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.Errors.session);
    expect(screen.getByRole("link", { name: es.Errors.signIn }).getAttribute("href")).toBe("/login");
  });

  test("500 muestra error de servidor y deja reintentar", async () => {
    submitReturns(500);
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(submit.errors.server_error);
    expect(sendButton().disabled).toBe(false);
  });

  test("sin red: aviso de sin conexión", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.post(SUBMIT_URL, () => HttpResponse.error()));
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(submit.errors.offline);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("sin cookie CSRF no llama a la API", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = submitReturns(200);
    renderButton();
    await userEvent.click(sendButton());
    await screen.findByRole("alert");
    expect(seen).toHaveLength(0);
  });
});

describe("cambios sin guardar", () => {
  test("con hasUnsavedChanges avisa y no hace POST", async () => {
    const seen = submitReturns(200);
    renderButton({ hasUnsavedChanges: true });
    await userEvent.click(sendButton());
    expect(await screen.findByText(submit.unsaved)).toBeTruthy();
    expect(submit.unsaved).toBe("Guarda el checklist antes de enviar");
    expect(seen).toHaveLength(0);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("integrado en el detalle de la OT", () => {
  const detail = (status: "in_progress" | "assigned" | "pending_approval") =>
    makeDetail({ status, assigned_technician_id: USER_ID });

  function wrap(status: "in_progress" | "assigned" | "pending_approval", checklist: ChecklistOut | null) {
    return (
      <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
        <WorkOrderDetailView workOrder={detail(status)} userId={USER_ID} checklist={checklist} />
      </NextIntlClientProvider>
    );
  }

  test("botón solo en in_progress (no en assigned ni pending_approval)", () => {
    const a = render(wrap("assigned", makeChecklist()));
    expect(screen.queryByRole("button", { name: submit.label })).toBeNull();
    a.unmount();
    const p = render(wrap("pending_approval", makeChecklist()));
    expect(screen.queryByRole("button", { name: submit.label })).toBeNull();
    p.unmount();
    render(wrap("in_progress", makeChecklist()));
    expect(sendButton()).toBeTruthy();
  });

  test("el aviso sigue visible tras el refresh y el cambio de estado, sin botón", async () => {
    submitReturns(200, makeDetail({ status: "pending_approval" }));
    const view = render(wrap("in_progress", null));
    await userEvent.click(sendButton());
    await screen.findByText(submit.success);
    // El servidor devuelve la OT ya en pending_approval tras el refresh.
    view.rerender(wrap("pending_approval", null));
    expect(screen.getByRole("status").textContent).toBe(submit.success);
    expect(screen.queryByRole("button", { name: submit.label })).toBeNull();
  });

  test("con checklist: el aviso persiste aunque el formulario pase a solo lectura", async () => {
    putOk();
    submitReturns(200, makeDetail({ status: "pending_approval" }));
    const view = render(wrap("in_progress", makeChecklist()));
    await userEvent.click(sendButton());
    await screen.findByText(submit.success);
    view.rerender(wrap("pending_approval", makeChecklist()));
    expect(screen.getByRole("status").textContent).toBe(submit.success);
    expect(screen.queryByRole("button", { name: submit.label })).toBeNull();
  });

  function putOk() {
    const puts: unknown[] = [];
    server.use(
      http.put(PUT_URL, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json({});
      }),
    );
    return puts;
  }

  test("tras cambiar una respuesta avisa sin POST; tras guardar, envía", async () => {
    const user = userEvent.setup();
    const seen = submitReturns(200, makeDetail({ status: "pending_approval" }));
    const puts = putOk();
    render(wrap("in_progress", makeChecklist()));

    // Sin cambios: no hay aviso y se envía.
    await user.click(within(screen.getByRole("group", { name: "Filtros limpios" })).getByRole("button", { name: es.Checklist.results.ok }));
    await user.click(sendButton());
    expect(await screen.findByText(submit.unsaved)).toBeTruthy();
    expect(seen).toHaveLength(0);

    // Guardar cambia la referencia: ya no hay cambios pendientes.
    await user.click(screen.getByRole("button", { name: es.Checklist.save }));
    await waitFor(() => expect(puts).toHaveLength(1));
    await screen.findByText(es.Checklist.saved);
    await user.click(sendButton());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(screen.queryByText(submit.unsaved)).toBeNull();
  });

  test("sin tocar nada el checklist no cuenta como cambiado", async () => {
    const seen = submitReturns(200, makeDetail({ status: "pending_approval" }));
    render(wrap("in_progress", makeChecklist()));
    await userEvent.click(sendButton());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(screen.queryByText(submit.unsaved)).toBeNull();
  });

  test("escribir una medición cuenta como cambio sin guardar", async () => {
    const seen = submitReturns(200);
    render(wrap("in_progress", makeChecklist()));
    await userEvent.type(screen.getByLabelText(es.Checklist.measurements.supply_air_temp_c), "12");
    await userEvent.click(sendButton());
    expect(await screen.findByText(submit.unsaved)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });
});

describe("422 photos_missing", () => {
  const missing = (count: number, required = 3) => ({
    error: {
      code: "photos_missing",
      message: "SECRETO-DE-LA-API",
      photos_count: count,
      photos_required: required,
    },
  });

  test("muestra el mismo mensaje que la sección de fotos, con las cifras del servidor", async () => {
    submitReturns(422, missing(1));
    renderButton();
    await userEvent.click(sendButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Faltan fotos: tienes 1 de 3 mínimas.");
    expect(es.Photos.errors.photos_missing).toBe("Faltan fotos: tienes {count} de {required} mínimas.");
    expect(document.body.textContent).not.toMatch(/SECRETO-DE-LA-API|photos_missing|photos_count/);
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("en inglés, con 0 fotos", async () => {
    submitReturns(422, missing(0));
    renderButton({}, "en");
    await userEvent.click(sendButton(en.WorkOrders.submit.label));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Photos missing: you have 0 of the 3 minimum.",
    );
  });

  test("el botón sigue disponible para reintentar tras subir más fotos", async () => {
    submitReturns(422, missing(2));
    renderButton();
    await userEvent.click(sendButton());
    await screen.findByRole("alert");
    expect((sendButton() as HTMLButtonElement).disabled).toBe(false);
  });

  test("un 422 photos_missing con cifras inválidas es un error genérico, no inventa cifras", async () => {
    submitReturns(422, { error: { code: "photos_missing", message: "x", photos_count: "uno" } });
    renderButton();
    await userEvent.click(sendButton());
    expect((await screen.findByRole("alert")).textContent).toBe(es.WorkOrders.submit.errors.server_error);
  });
});
