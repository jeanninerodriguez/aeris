import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { OTHER_USER_ID, USER_ID, WO_ID, makeChecklist, makeDetail } from "./helpers/fixtures";
import { drawStroke, installCanvas } from "./helpers/canvas";
import { apiError, makeSignature } from "./helpers/signature";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";

// Contrato nuevo de WorkOrderDetailView: props opcionales `signature` (SignatureOut | null, del GET de
// la página) y `technicianName`. La sección de conformidad va entre el checklist y «Enviar a aprobación»,
// también cuando la OT no tiene checklist. Con firma y sin subsanación abierta (unlocked_blocks vacío),
// el checklist se pinta en solo lectura.

const ORIGIN = "http://localhost:3000";
const es = catalogs.es;
const TITLE = "Conformidad con la intervención";

beforeEach(() => {
  installCanvas();
  // jsdom no trae createImageBitmap: sin él la sección de fotos pinta su aviso de HTTPS (otro alert).
  vi.stubGlobal("createImageBitmap", vi.fn());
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

type ViewProps = Partial<React.ComponentProps<typeof WorkOrderDetailView>>;

function renderView(props: ViewProps = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <WorkOrderDetailView
      workOrder={makeDetail({ status: "in_progress", assigned_technician_id: USER_ID })}
      userId={USER_ID}
      checklist={makeChecklist()}
      signature={null}
      technicianName="Ana Técnica"
      {...props}
    />,
    locale,
  );
}

const submitButton = () => screen.queryByRole("button", { name: es.WorkOrders.submit.label });
const acceptance = () => screen.queryByRole("region", { name: TITLE });
const checklistRegion = () => screen.getByRole("region", { name: es.Checklist.title });

function follows(a: Element, b: Element) {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("colocación", () => {
  test("OT en ejecución y asignada a mí: checklist → conformidad → Enviar a aprobación", () => {
    renderView();
    const checklistTitle = screen.getByRole("heading", { name: es.Checklist.title });
    const acceptanceTitle = screen.getByRole("heading", { name: TITLE });
    expect(follows(checklistTitle, acceptanceTitle)).toBe(true);
    expect(follows(acceptanceTitle, submitButton()!)).toBe(true);
    expect(screen.getByTestId("signature-canvas")).toBeTruthy();
  });

  test("sin checklist en la OT: la conformidad sigue yendo antes de Enviar a aprobación", () => {
    renderView({ checklist: null });
    expect(follows(screen.getByRole("heading", { name: TITLE }), submitButton()!)).toBe(true);
  });

  test("OT asignada (aún sin iniciar): no hay conformidad", () => {
    renderView({ workOrder: makeDetail({ status: "assigned", assigned_technician_id: USER_ID }) });
    expect(acceptance()).toBeNull();
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
  });

  test("OT en ejecución pero de otro técnico: no hay canvas", () => {
    renderView({ workOrder: makeDetail({ status: "in_progress", assigned_technician_id: OTHER_USER_ID }) });
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
  });

  test("OT pendiente de aprobación con firma: resumen, sin canvas ni botón de enviar", () => {
    renderView({
      workOrder: makeDetail({ status: "pending_approval", assigned_technician_id: USER_ID }),
      signature: makeSignature(),
    });
    expect(acceptance()).toBeTruthy();
    expect(within(acceptance()!).getByText("Marta Ruiz", { exact: false })).toBeTruthy();
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(submitButton()).toBeNull();
  });

  test("con firma y la OT en ejecución: resumen de solo lectura y sigue disponible Enviar a aprobación", () => {
    renderView({ signature: makeSignature() });
    expect(screen.queryByTestId("signature-canvas")).toBeNull();
    expect(within(acceptance()!).getByText("Marta Ruiz", { exact: false })).toBeTruthy();
    expect(submitButton()).toBeTruthy();
  });

  test("textos prohibidos fuera de la pantalla en es y en en", () => {
    for (const locale of ["es", "en"] as const) {
      const { unmount } = renderView({}, locale);
      expect(document.body.textContent).not.toMatch(/firma (digital|electr[oó]nica)|(digital|electronic) signature/i);
      unmount();
    }
  });
});

describe("checklist tras firmar", () => {
  test("firmada y sin subsanación abierta: solo lectura (sin botones de resultado ni Guardar)", () => {
    renderView({ signature: makeSignature(), workOrder: makeDetail({ status: "in_progress", assigned_technician_id: USER_ID, unlocked_blocks: [] }) });
    const region = checklistRegion();
    expect(within(region).queryAllByRole("button", { pressed: false })).toHaveLength(0);
    expect(within(region).queryByRole("button", { name: es.Checklist.save })).toBeNull();
    expect(within(region).queryByRole("textbox")).toBeNull();
    expect(within(region).getByText("Filtros limpios")).toBeTruthy();
  });

  test("sin firma y en ejecución: el checklist sigue editable", () => {
    renderView();
    expect(within(checklistRegion()).getByRole("button", { name: es.Checklist.save })).toBeTruthy();
  });

  test("firmada con subsanación abierta: el formulario sigue disponible (el desbloqueo parcial queda fuera)", () => {
    renderView({
      signature: makeSignature(),
      workOrder: makeDetail({ status: "in_progress", assigned_technician_id: USER_ID, unlocked_blocks: ["observations"] }),
    });
    expect(within(checklistRegion()).getByRole("button", { name: es.Checklist.save })).toBeTruthy();
  });

  test("si llega 409 checklist_locked: mensaje claro y distinto del de «OT ya no está en ejecución»", async () => {
    const checklist = makeChecklist();
    checklist.items[0]!.result = "incident";
    checklist.items[0]!.observation = "Sucia";
    server.use(
      http.put(`${ORIGIN}/api/v1/work-orders/${WO_ID}/checklist`, () =>
        HttpResponse.json(apiError("checklist_locked"), { status: 409 }),
      ),
    );
    renderView({
      checklist,
      signature: makeSignature(),
      workOrder: makeDetail({ status: "in_progress", assigned_technician_id: USER_ID, unlocked_blocks: ["observations"] }),
    });
    const box = within(checklistRegion()).getByLabelText(es.Checklist.observation);
    await userEvent.clear(box);
    await userEvent.type(box, "Muy sucia");
    await userEvent.click(within(checklistRegion()).getByRole("button", { name: es.Checklist.save }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/conformidad/i);
    expect(alert.textContent).not.toBe(es.Checklist.errors.conflict);
    expect(alert.textContent).not.toMatch(/checklist_locked|409/);
  });
});

describe("Enviar a aprobación sin conformidad", () => {
  test("422 signature_missing: «Falta la conformidad del cliente», sin códigos", async () => {
    server.use(
      http.post(`${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/submit`, () =>
        HttpResponse.json(apiError("signature_missing"), { status: 422 }),
      ),
    );
    renderView();
    await userEvent.click(submitButton()!);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Falta la conformidad del cliente");
    expect(alert.textContent).not.toMatch(/signature_missing|422|mensaje técnico/);
  });

  test("en inglés el aviso sale del catálogo en inglés", async () => {
    server.use(
      http.post(`${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/submit`, () =>
        HttpResponse.json(apiError("signature_missing"), { status: 422 }),
      ),
    );
    renderView({}, "en");
    await userEvent.click(screen.getByRole("button", { name: catalogs.en.WorkOrders.submit.label }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("Falta la conformidad");
    expect(alert.textContent).toBe(catalogs.en.WorkOrders.submit.errors.signature_missing);
  });

  test("tras guardar la conformidad ya se puede enviar y el envío no se bloquea en cliente", async () => {
    server.use(
      http.post(`${ORIGIN}/api/v1/work-orders/${WO_ID}/signature`, () =>
        HttpResponse.json(makeSignature(), { status: 201 }),
      ),
      http.post(`${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/submit`, () =>
        HttpResponse.json(makeDetail({ status: "pending_approval" }), { status: 200 }),
      ),
    );
    renderView();
    drawStroke(screen.getByTestId("signature-canvas"));
    fireEvent.change(screen.getByLabelText(/nombre del firmante/i), { target: { value: "Marta Ruiz" } });
    fireEvent.change(screen.getByLabelText(/cargo del firmante/i), { target: { value: "Titular" } });
    await userEvent.click(screen.getByRole("button", { name: /guardar conformidad/i }));
    await screen.findByText("Marta Ruiz", { exact: false });
    await userEvent.click(submitButton()!);
    await waitFor(() => expect(screen.getByText(es.WorkOrders.submit.success)).toBeTruthy());
  });
});
