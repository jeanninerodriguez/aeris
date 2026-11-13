import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makeDetail } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

import { StartWorkOrderButton } from "@/components/technician/StartWorkOrderButton";

const ORIGIN = "http://localhost:3000";
const START_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/transitions/start`;

beforeEach(() => {
  nav.refresh.mockClear();
  nav.push.mockClear();
  nav.replace.mockClear();
  // El fetch de Node no resuelve rutas relativas como el navegador: se resuelven contra el origen
  // de jsdom y la petición sigue pasando por MSW.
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

function button() {
  return screen.getByRole("button", { name: catalogs.es.WorkOrders.start.label }) as HTMLButtonElement;
}

function startReturns(status: number, body: Record<string, unknown> = {}) {
  const seen: Request[] = [];
  server.use(
    http.post(START_URL, ({ request }) => {
      seen.push(request.clone());
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("StartWorkOrderButton", () => {
  test("POST a la transición start por el proxy con CSRF y same-origin", async () => {
    const seen = startReturns(200, { ...makeDetail({ status: "in_progress" }) });
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(seen).toHaveLength(1);
    const request = seen[0]!;
    expect(request.method).toBe("POST");
    expect(new URL(request.url).pathname).toBe(`/api/v1/work-orders/${WO_ID}/transitions/start`);
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.credentials).toBe("same-origin");
  });

  test("éxito: refresca con datos del servidor y no cambia el estado en el cliente", async () => {
    startReturns(200, { ...makeDetail({ status: "in_progress" }) });
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    // Ningún texto de «iniciada» o «en ejecución» sale del cliente; solo el servidor lo decide.
    expect(screen.queryByText(catalogs.es.WorkOrders.status.in_progress)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    // El texto `message` de la API no se muestra nunca.
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
  });

  test("no hay doble envío: se bloquea mientras envía", async () => {
    let calls = 0;
    server.use(
      http.post(START_URL, async () => {
        calls += 1;
        await delay(150);
        return HttpResponse.json(makeDetail({ status: "in_progress" }));
      }),
    );
    const user = userEvent.setup();
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    const btn = button();
    await user.click(btn);
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe(catalogs.es.WorkOrders.start.starting);
    await user.click(btn);
    await user.dblClick(btn);
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  const cases: Array<[number, "forbidden" | "not_found" | "conflict" | "unauthorized" | "server_error"]> = [
    [403, "forbidden"],
    [404, "not_found"],
    [409, "conflict"],
    [401, "unauthorized"],
    [500, "server_error"],
  ];

  test.each(cases)("%i muestra su texto en español y no refresca", async (status, key) => {
    startReturns(status, { error: { code: "x", message: "SECRETO-DE-LA-API" } });
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(catalogs.es.WorkOrders.start.errors[key]);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("5xx deja volver a intentarlo", async () => {
    startReturns(502);
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    await screen.findByRole("alert");
    expect(button().disabled).toBe(false);
  });

  test("409 ofrece «Actualizar», que refresca desde el servidor", async () => {
    startReturns(409);
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    await screen.findByRole("alert");
    expect(nav.refresh).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: catalogs.es.WorkOrders.start.refresh }));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  test("401 ofrece iniciar sesión", async () => {
    startReturns(401);
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    await screen.findByRole("alert");
    const link = screen.getByRole("link", { name: catalogs.es.Errors.signIn });
    expect(link.getAttribute("href")).toBe("/login");
  });

  test("sin cookie CSRF no llama a la API y pide entrar de nuevo", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = startReturns(200);
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(catalogs.es.WorkOrders.start.errors.unauthorized);
    expect(seen).toHaveLength(0);
  });

  test("sin red muestra el aviso de sin conexión", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.post(START_URL, () => HttpResponse.error()));
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />);
    await userEvent.click(button());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(catalogs.es.WorkOrders.start.errors.offline);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  test("en inglés muestra los textos en inglés británico", async () => {
    startReturns(403);
    renderIntl(<StartWorkOrderButton workOrderId={WO_ID} />, "en");
    await userEvent.click(screen.getByRole("button", { name: catalogs.en.WorkOrders.start.label }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(catalogs.en.WorkOrders.start.errors.forbidden);
    expect(catalogs.en.WorkOrders.start.errors.forbidden).not.toBe(
      catalogs.es.WorkOrders.start.errors.forbidden,
    );
  });
});
