import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makeDetail } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/manager/work-orders",
}));

import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";
import { ReviewActions } from "@/components/manager/ReviewActions";

const es = catalogs.es;
const en = catalogs.en;
const review = es.WorkOrders.review;
const ORIGIN = "http://localhost:3000";
const APPROVE_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/approve`;
const FIX_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/request-fix`;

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
  vi.restoreAllMocks();
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

type Props = Partial<React.ComponentProps<typeof ReviewActions>>;

function renderActions(props: Props = {}, locale: "es" | "en" = "es") {
  return renderIntl(<ReviewActions id={WO_ID} status="pending_approval" canReview {...props} />, locale);
}

const approveButton = () => screen.getByRole("button", { name: review.approve }) as HTMLButtonElement;
const openFixButton = () => screen.getByRole("button", { name: review.requestFix }) as HTMLButtonElement;
const reasonField = () => screen.getByLabelText(review.fix.reason) as HTMLTextAreaElement;
const sendFixButton = () => screen.getByRole("button", { name: review.fix.submit }) as HTMLButtonElement;
const block = (key: keyof typeof review.fix.blocks) =>
  screen.getByRole("checkbox", { name: review.fix.blocks[key] }) as HTMLInputElement;

function endpointReturns(url: string, status: number, body: object = {}) {
  const seen: Array<{ request: Request; text: string }> = [];
  server.use(
    http.post(url, async ({ request }) => {
      seen.push({ request: request.clone(), text: await request.clone().text() });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

async function openFixForm() {
  await userEvent.click(openFixButton());
  return reasonField();
}

async function fillFix(reason: string, blocks: Array<keyof typeof review.fix.blocks>) {
  fireEvent.change(reasonField(), { target: { value: reason } });
  for (const key of blocks) await userEvent.click(block(key));
}

describe("visibilidad de las acciones de revisión", () => {
  test("en pending_approval y con canReview salen exactamente Aprobar y Pedir subsanación", () => {
    renderActions();
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual([review.approve, review.requestFix]);
  });

  test.each(["pending", "assigned", "in_progress", "completed", "cancelled"])(
    "en %s no sale ningún botón de revisión",
    (status) => {
      renderActions({ status });
      expect(screen.queryAllByRole("button")).toHaveLength(0);
    },
  );

  test("con canReview=false (sin rol de gestión o técnico asignado) no sale ningún botón", () => {
    renderActions({ canReview: false });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("visibilidad en el detalle del gerente", () => {
  // Traslado del test de assign-work-order.test.tsx («no aparecen botones de aprobar ni de
  // subsanar (parte 3)»): la comprobación de «cero botones» en pending_approval se mantiene,
  // ahora condicionada a canReview=false.
  test("pending_approval con canReview=false: ningún botón en toda la vista", () => {
    renderIntl(
      <ManagerWorkOrderDetailView workOrder={makeDetail({ status: "pending_approval" })} technicians={[]} photos={[]} canReview={false} />,
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  test("pending_approval con canReview=true: exactamente Aprobar y Pedir subsanación", () => {
    renderIntl(
      <ManagerWorkOrderDetailView workOrder={makeDetail({ status: "pending_approval" })} technicians={[]} photos={[]} canReview />,
    );
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual([review.approve, review.requestFix]);
  });

  test.each(["pending", "assigned", "in_progress", "completed", "cancelled"] as const)(
    "%s con canReview=true: ni Aprobar ni Pedir subsanación",
    (status) => {
      renderIntl(<ManagerWorkOrderDetailView workOrder={makeDetail({ status })} technicians={[]} photos={[]} canReview />);
      expect(screen.queryByRole("button", { name: review.approve })).toBeNull();
      expect(screen.queryByRole("button", { name: review.requestFix })).toBeNull();
    },
  );

  test.each(["in_progress", "completed", "cancelled"] as const)(
    "%s: no hay ningún botón en la vista (asignar tampoco sale)",
    (status) => {
      renderIntl(<ManagerWorkOrderDetailView workOrder={makeDetail({ status })} technicians={[]} photos={[]} canReview />);
      expect(screen.queryAllByRole("button")).toHaveLength(0);
    },
  );
});

describe("Aprobar", () => {
  test("POST a /transitions/approve por el proxy, con CSRF y sin cuerpo; aviso y refresh", async () => {
    const seen = endpointReturns(APPROVE_URL, 200, makeDetail({ status: "completed" }));
    renderActions();
    await userEvent.click(approveButton());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(seen).toHaveLength(1);
    const { request, text } = seen[0]!;
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/transitions/approve`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
    expect(text).toBe("");
    expect(request.headers.get("content-type")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(review.success.approved);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Pedir subsanación", () => {
  test("el formulario sale cerrado, se abre con el botón y no hay ninguna casilla marcada", async () => {
    renderActions();
    expect(screen.queryByLabelText(review.fix.reason)).toBeNull();
    expect(openFixButton().getAttribute("aria-expanded")).toBe("false");
    await openFixForm();
    expect(openFixButton().getAttribute("aria-expanded")).toBe("true");
    expect(reasonField().value).toBe("");
    for (const key of ["photos", "measurements", "observations", "materials"] as const) {
      expect(block(key).checked).toBe(false);
    }
  });

  test("envío sin tocar nada: no hay petición y se marcan motivo y bloques", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await userEvent.click(sendFixButton());
    expect(await screen.findByText(es.Forms.fieldErrors.required)).toBeTruthy();
    expect(screen.getByText(review.fix.errors.blocks_required)).toBeTruthy();
    expect(reasonField().getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("envío correcto: cuerpo exacto (motivo recortado, bloques en orden), CSRF, aviso y refresh", async () => {
    const seen = endpointReturns(FIX_URL, 200, makeDetail({ status: "in_progress" }));
    renderActions();
    await openFixForm();
    await fillFix("  Faltan fotos del filtro  ", ["materials", "photos"]);
    await userEvent.click(sendFixButton());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(seen).toHaveLength(1);
    const { request, text } = seen[0]!;
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/transitions/request-fix`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.headers.get("content-type")).toContain("application/json");
    expect(text).toBe('{"reason":"Faltan fotos del filtro","unlocked_blocks":["photos","materials"]}');
    expect(screen.getByRole("status").textContent).toBe(review.success.fix_requested);
    expect(screen.queryByLabelText(review.fix.reason)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test.each([
    ["motivo vacío", ""],
    ["motivo solo espacios", "   \n  "],
  ])("%s: no hay petición", async (_name, reason) => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await fillFix(reason, ["photos"]);
    await userEvent.click(sendFixButton());
    expect(await screen.findByText(es.Forms.fieldErrors.required)).toBeTruthy();
    expect(reasonField().getAttribute("aria-invalid")).toBe("true");
    expect(seen).toHaveLength(0);
  });

  test("motivo de más de 2000 caracteres: no hay petición y se explica", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await fillFix("a".repeat(2001), ["photos"]);
    await userEvent.click(sendFixButton());
    expect(await screen.findByText(review.fix.errors.reason_too_long)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  test("motivo de exactamente 2000 caracteres sí se envía", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await fillFix("a".repeat(2000), ["photos"]);
    await userEvent.click(sendFixButton());
    await waitFor(() => expect(seen).toHaveLength(1));
  });

  test("ninguna casilla marcada: no hay petición y se pide elegir una", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await fillFix("Motivo", []);
    await userEvent.click(sendFixButton());
    expect(await screen.findByText(review.fix.errors.blocks_required)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  test("Cancelar cierra el formulario sin enviar nada", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions();
    await openFixForm();
    await userEvent.click(screen.getByRole("button", { name: review.fix.cancel }));
    expect(screen.queryByLabelText(review.fix.reason)).toBeNull();
    expect(seen).toHaveLength(0);
  });
});

describe("409: la OT ha cambiado", () => {
  const CONFLICT = "La OT ha cambiado. Te mostramos su estado actual.";

  test("el texto del catálogo es el aprobado", () => {
    expect(review.errors.conflict).toBe(CONFLICT);
  });

  test("al aprobar: mensaje exacto, refresh automático y sin botón Recargar", async () => {
    endpointReturns(APPROVE_URL, 409, { error: { code: "invalid_transition", message: "SECRETO-DE-LA-API" } });
    renderActions();
    await userEvent.click(approveButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(CONFLICT);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: es.WorkOrders.assign.refresh })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("al pedir subsanación: mensaje exacto y refresh automático", async () => {
    endpointReturns(FIX_URL, 409, { error: { code: "invalid_transition", message: "SECRETO-DE-LA-API" } });
    renderActions();
    await openFixForm();
    await fillFix("Motivo", ["photos"]);
    await userEvent.click(sendFixButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(CONFLICT);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: es.WorkOrders.assign.refresh })).toBeNull();
  });

  test("el aviso sigue aunque tras el refresh la OT ya no sea revisable", async () => {
    endpointReturns(APPROVE_URL, 409, {});
    const view = renderActions();
    await userEvent.click(approveButton());
    await screen.findByRole("alert");
    view.rerender(
      <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
        <ReviewActions id={WO_ID} status="completed" canReview />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert").textContent).toContain(CONFLICT);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("errores estándar", () => {
  const cases: Array<[number, "forbidden" | "not_found" | "session" | "server_error"]> = [
    [403, "forbidden"],
    [404, "not_found"],
    [401, "session"],
    [500, "server_error"],
  ];

  test.each(cases)("aprobar con %i: error estándar, sin refresh y botón libre", async (status, key) => {
    endpointReturns(APPROVE_URL, status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderActions();
    await userEvent.click(approveButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.Errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(approveButton().disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  test.each(cases)("pedir subsanación con %i: error estándar y el formulario conserva lo escrito", async (status, key) => {
    endpointReturns(FIX_URL, status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderActions();
    await openFixForm();
    await fillFix("Motivo escrito", ["photos"]);
    await userEvent.click(sendFixButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.Errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
    expect(reasonField().value).toBe("Motivo escrito");
    expect(block("photos").checked).toBe(true);
    expect(sendFixButton().disabled).toBe(false);
  });

  test("422 al aprobar o subsanar: aviso de revisar los datos", async () => {
    endpointReturns(FIX_URL, 422, { error: { code: "validation_error", message: "SECRETO-DE-LA-API" } });
    renderActions();
    await openFixForm();
    await fillFix("Motivo", ["photos"]);
    await userEvent.click(sendFixButton());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.validation);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
  });

  test("error de red: error estándar de servidor", async () => {
    server.use(http.post(APPROVE_URL, () => HttpResponse.error()));
    renderActions();
    await userEvent.click(approveButton());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.server_error);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("error de red sin conexión: aviso de sin conexión", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.post(FIX_URL, () => HttpResponse.error()));
    renderActions();
    await openFixForm();
    await fillFix("Motivo", ["photos"]);
    await userEvent.click(sendFixButton());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.offline);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("sin cookie CSRF no se llama a la API y se pide entrar de nuevo (aprobar y subsanar)", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const approve = endpointReturns(APPROVE_URL, 200);
    const fix = endpointReturns(FIX_URL, 200);
    renderActions();
    await userEvent.click(approveButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(es.Errors.session);
    expect(screen.getByRole("link", { name: es.Errors.signIn }).getAttribute("href")).toBe("/login");

    await openFixForm();
    await fillFix("Motivo", ["photos"]);
    await userEvent.click(sendFixButton());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(es.Errors.session));
    expect(approve).toHaveLength(0);
    expect(fix).toHaveLength(0);
  });
});

describe("sin doble envío", () => {
  test("aprobar: botones desactivados y una sola petición con varios clics", async () => {
    let calls = 0;
    server.use(
      http.post(APPROVE_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail({ status: "completed" }));
      }),
    );
    const user = userEvent.setup();
    renderActions();
    const btn = approveButton();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(review.approving);
    expect(openFixButton().disabled).toBe(true);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  test("subsanar: una sola petición con varios envíos seguidos", async () => {
    let calls = 0;
    server.use(
      http.post(FIX_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail({ status: "in_progress" }));
      }),
    );
    const user = userEvent.setup();
    renderActions();
    await openFixForm();
    await fillFix("Motivo", ["photos"]);
    const btn = sendFixButton();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(review.fix.submitting);
    expect(approveButton().disabled).toBe(true);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });
});

describe("en inglés", () => {
  test("botones, formulario, validación y error con los textos ingleses", async () => {
    const seen = endpointReturns(FIX_URL, 200);
    renderActions({}, "en");
    expect(en.WorkOrders.review.approve).not.toBe(review.approve);
    expect(screen.getByRole("button", { name: en.WorkOrders.review.approve })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.WorkOrders.review.requestFix }));
    expect(screen.getByLabelText(en.WorkOrders.review.fix.reason)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: en.WorkOrders.review.fix.blocks.photos })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.WorkOrders.review.fix.submit }));
    expect(await screen.findByText(en.WorkOrders.review.fix.errors.blocks_required)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  test("el 409 sale en inglés", async () => {
    endpointReturns(APPROVE_URL, 409, {});
    renderActions({}, "en");
    await userEvent.click(screen.getByRole("button", { name: en.WorkOrders.review.approve }));
    expect((await screen.findByRole("alert")).textContent).toContain(en.WorkOrders.review.errors.conflict);
  });
});
