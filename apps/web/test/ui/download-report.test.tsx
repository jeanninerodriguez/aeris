import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { USER_ID, WO_ID, makeDetail } from "./helpers/fixtures";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/manager/work-orders",
}));

import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";
import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";

const es = catalogs.es;
const en = catalogs.en;
const download = es.WorkOrders.report.download;
const ORIGIN = "http://localhost:3000";
const REPORT_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/report`;
const PDF = new Uint8Array([37, 80, 68, 70, 0, 255, 128, 13, 10, 200]);
const NAME = "informe-1A2B3C4D.pdf";
const BLOB_URL = "blob:informe";

let saved: Array<{ href: string; download: string }>;
let blobs: Blob[];
let revoked: string[];

beforeEach(() => {
  saved = [];
  blobs = [];
  revoked = [];
  const patched = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  // jsdom no implementa las URL de objeto ni las descargas.
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    blobs.push(blob as Blob);
    return BLOB_URL;
  };
  URL.revokeObjectURL = (url: string) => void revoked.push(url);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ href: this.href, download: this.download });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Status = "pending" | "assigned" | "in_progress" | "pending_approval" | "completed" | "cancelled";

function renderDetail(status: Status = "completed", hasReport = true, locale: "es" | "en" = "es") {
  return renderIntl(
    <ManagerWorkOrderDetailView
      workOrder={makeDetail({ status, has_report: hasReport })}
      technicians={[]}
      photos={[]}
      canReview={false}
    />,
    locale,
  );
}

const button = (name: string = download.label) => screen.getByRole("button", { name }) as HTMLButtonElement;

function pdfResponse(headers: Record<string, string> = {}) {
  return new HttpResponse(PDF, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${NAME}"`,
      ...headers,
    },
  });
}

describe("cuándo sale «Descargar informe»", () => {
  test("finalizada y con informe: sale el botón, con objetivo táctil de 44 px", () => {
    renderDetail();
    expect(button().className).toContain("touch-target");
  });

  test("finalizada sin informe: no sale", () => {
    renderDetail("completed", false);
    expect(screen.queryByRole("button", { name: download.label })).toBeNull();
  });

  test.each(["pending", "assigned", "in_progress", "pending_approval", "cancelled"] as const)(
    "%s: no sale aunque dijera que hay informe",
    (status) => {
      renderDetail(status);
      expect(screen.queryByRole("button", { name: download.label })).toBeNull();
    },
  );

  test("en el detalle del técnico no sale", () => {
    renderIntl(
      <WorkOrderDetailView
        workOrder={makeDetail({ status: "completed", has_report: true })}
        userId={USER_ID}
        checklist={null}
      />,
    );
    expect(screen.queryByRole("button", { name: download.label })).toBeNull();
  });
});

describe("descargar", () => {
  test("pide el PDF al proxy con la sesión y lo guarda con el nombre de la API, sin cambiar bytes", async () => {
    const seen: Request[] = [];
    server.use(
      http.get(REPORT_URL, ({ request }) => {
        seen.push(request);
        return pdfResponse();
      }),
    );
    renderDetail();
    await userEvent.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.credentials).toBe("same-origin");
    expect(saved[0]).toEqual({ href: BLOB_URL, download: NAME });
    expect(blobs).toHaveLength(1);
    expect(new Uint8Array(await blobs[0]!.arrayBuffer())).toEqual(PDF);
    await waitFor(() => expect(revoked).toEqual([BLOB_URL]));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button().disabled).toBe(false);
  });

  test.each([
    ["sin cabecera", ""],
    ["con un nombre que no es el esperado", 'attachment; filename="../cliente.exe"'],
  ])("%s: usa el nombre con el número de la OT", async (_name, disposition) => {
    server.use(http.get(REPORT_URL, () => pdfResponse({ "content-disposition": disposition })));
    renderDetail();
    await userEvent.click(button());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.download).toBe(`informe-${WO_ID.slice(0, 8).toUpperCase()}.pdf`);
  });

  test("mientras descarga el botón está desactivado y solo hay una petición", async () => {
    let calls = 0;
    server.use(
      http.get(REPORT_URL, async () => {
        calls += 1;
        await delay(150);
        return pdfResponse();
      }),
    );
    const user = userEvent.setup();
    renderDetail();
    const node = button();
    await user.click(node);
    expect(node.disabled).toBe(true);
    expect(node.textContent).toBe(download.downloading);
    await user.dblClick(node);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(calls).toBe(1);
  });
});

describe("errores al descargar: mensaje claro y no se guarda nada", () => {
  const cases = [
    [404, "report_not_found", download.errors.not_found],
    [404, "work_order_not_found", es.Errors.not_found],
    [500, "report_integrity_error", download.errors.integrity],
    [503, "storage_unavailable", download.errors.unavailable],
    [504, "api_timeout", download.errors.unavailable],
    [502, "response_too_large", download.errors.failed],
    [500, "internal_error", download.errors.failed],
    [403, "forbidden", es.Errors.forbidden],
  ] as const;

  test.each(cases)("%i %s", async (status, code, expected) => {
    server.use(
      http.get(REPORT_URL, () =>
        HttpResponse.json({ error: { code, message: "SECRETO-DE-LA-API" } }, { status }),
      ),
    );
    renderDetail();
    await userEvent.click(button());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(expected);
    expect(document.body.textContent).not.toContain("SECRETO-DE-LA-API");
    expect(saved).toHaveLength(0);
    expect(blobs).toHaveLength(0);
    expect(button().disabled).toBe(false);
  });

  test("401: pide entrar de nuevo", async () => {
    server.use(http.get(REPORT_URL, () => HttpResponse.json({}, { status: 401 })));
    renderDetail();
    await userEvent.click(button());
    expect((await screen.findByRole("alert")).textContent).toContain(es.Errors.session);
    expect(screen.getByRole("link", { name: es.Errors.signIn }).getAttribute("href")).toBe("/login");
  });

  test("un 200 que no es un PDF no se guarda", async () => {
    server.use(http.get(REPORT_URL, () => HttpResponse.html("<p>hola</p>")));
    renderDetail();
    await userEvent.click(button());
    expect((await screen.findByRole("alert")).textContent).toContain(download.errors.failed);
    expect(saved).toHaveLength(0);
  });

  test.each([
    [true, download.errors.failed],
    [false, download.errors.offline],
  ])("error de red (con conexión: %s)", async (online, expected) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
    server.use(http.get(REPORT_URL, () => HttpResponse.error()));
    renderDetail();
    await userEvent.click(button());
    expect((await screen.findByRole("alert")).textContent).toContain(expected);
  });

  test("en inglés: botón y error", async () => {
    server.use(
      http.get(REPORT_URL, () =>
        HttpResponse.json({ error: { code: "storage_unavailable" } }, { status: 503 }),
      ),
    );
    renderDetail("completed", true, "en");
    expect(en.WorkOrders.report.download.label).not.toBe(download.label);
    await userEvent.click(button(en.WorkOrders.report.download.label));
    expect((await screen.findByRole("alert")).textContent).toContain(
      en.WorkOrders.report.download.errors.unavailable,
    );
  });
});
