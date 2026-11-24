import { screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { ChecklistOut } from "@aeris/api-client/model";
import { catalogs, renderIntl } from "./helpers/intl";
import { USER_ID, makeChecklist, makeDetail } from "./helpers/fixtures";
import { SIGNATURE_HASH, makeSignature } from "./helpers/signature";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

import { ManagerWorkOrderDetailView } from "@/components/manager/ManagerWorkOrderDetailView";

// S7-B fase 1. Contrato nuevo de ManagerWorkOrderDetailView: props opcionales
// `checklist` (ChecklistOut | null) y `signature` (SignatureOut | null) que lee la página con los
// GET existentes. `undefined` = no cargado (no se pinta el resumen). Bloque
// <section aria-labelledby> «Resumen del parte», de solo lectura, ANTES de «Revisar el parte».
// Reutiliza ChecklistReadOnly. jsdom no calcula layout: la vista a 360 px y escritorio solo se
// comprueba por clases y estructura (ver último describe).

const es = catalogs.es;
const TITLE = "Resumen del parte";
const ANA = { id: USER_ID, name: "Ana Técnica" };

function filled(): ChecklistOut {
  const base = makeChecklist();
  return makeChecklist({
    supply_air_temp_c: 12.5,
    return_air_temp_c: 24,
    air_speed_ms: 2.3,
    items: [
      { ...base.items[0], result: "ok", observation: null },
      { ...base.items[1], result: "na", observation: null },
      { ...base.items[2], result: "incident", observation: "Serpentín obstruido, hay que cambiarlo" },
    ],
  });
}

type Props = Partial<React.ComponentProps<typeof ManagerWorkOrderDetailView>>;

function renderView(over: Props = {}, status: Parameters<typeof makeDetail>[0] = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <ManagerWorkOrderDetailView
      workOrder={makeDetail({ status: "pending_approval", assigned_technician_id: ANA.id, ...status })}
      technicians={[ANA]} photos={[]}
      canReview
      checklist={filled()}
      signature={makeSignature()}
      {...over}
    />,
    locale,
  );
}

// S7-B2 fase 1 (rojo): contrato de marcado del panel de salud (data-testid estables):
//   health-strip (4 tarjetas con data-card = checklist | incidents | measurements | acceptance),
//   incidents-block, measurement-<campo> (3 grandes) + thermal-delta (informativa),
//   checklist-grid (<ul> con un <li data-result> por punto, dentro de <details>), acceptance-card.
const summary = () => screen.getByRole("region", { name: TITLE });
const tid = (id: string) => within(summary()).getByTestId(id);
const card = (name: string) => tid("health-strip").querySelector(`[data-card="${name}"]`) as HTMLElement;
const grid = () => within(tid("checklist-grid"));
const allOk = () => {
  const base = makeChecklist();
  return makeChecklist({
    supply_air_temp_c: 12,
    return_air_temp_c: 24,
    air_speed_ms: 3.5,
    items: base.items.map((i) => ({ ...i, result: "ok" as const })),
  });
};
const queryIn = () => screen.queryByRole("region", { name: TITLE });

describe("visibilidad por estado", () => {
  test.each(["pending_approval", "completed"] as const)("%s: se muestra", (status) => {
    renderView({}, { status });
    expect(summary()).toBeTruthy();
  });

  test("subsanación (in_progress con unlocked_blocks): se muestra", () => {
    renderView({}, { status: "in_progress", unlocked_blocks: ["photos"] });
    expect(summary()).toBeTruthy();
  });

  test.each(["pending", "assigned", "in_progress", "cancelled"] as const)("%s sin subsanación: no se muestra", (status) => {
    renderView({}, { status, unlocked_blocks: [] });
    expect(queryIn()).toBeNull();
  });

  test("sin datos cargados (checklist y firma undefined): no se muestra", () => {
    renderView({ checklist: undefined, signature: undefined });
    expect(queryIn()).toBeNull();
  });
});

describe("colocación", () => {
  test("va encima de «Revisar el parte»", () => {
    renderView();
    const resumen = screen.getByRole("heading", { name: TITLE });
    const revisar = screen.getByRole("heading", { name: es.WorkOrders.review.title });
    expect(Boolean(resumen.compareDocumentPosition(revisar) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  test("es de solo lectura: ningún campo ni botón dentro del bloque", () => {
    renderView();
    // Único control permitido: el <summary> del checklist (rol button en jsdom).
    const buttons = within(summary()).queryAllByRole("button");
    expect(buttons.filter((b) => b.tagName !== "SUMMARY")).toHaveLength(0);
    expect(buttons.length).toBeLessThanOrEqual(1);
    expect(within(summary()).queryAllByRole("link")).toHaveLength(0);
    expect(within(summary()).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(summary()).queryAllByRole("combobox")).toHaveLength(0);
  });
});

describe("checklist", () => {
  test("cada punto con su resultado: OK, Incidencia, No aplica", () => {
    renderView();
    const items = grid().getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("Filtros limpios")).toBeTruthy();
    expect(within(items[0]).getByText("OK")).toBeTruthy();
    expect(within(items[1]).getByText("No aplica")).toBeTruthy();
    expect(within(items[2]).getByText("Incidencia")).toBeTruthy();
  });

  test("la incidencia se destaca (data-result=\"incident\") y muestra su observación; el resto no", () => {
    renderView();
    const items = grid().getAllByRole("listitem");
    expect(items[2].getAttribute("data-result")).toBe("incident");
    expect(within(items[2]).getByText("Serpentín obstruido, hay que cambiarlo")).toBeTruthy();
    expect(items[0].getAttribute("data-result")).not.toBe("incident");
    expect(items[1].getAttribute("data-result")).not.toBe("incident");
  });

  test("etiquetas del punto en inglés cuando el idioma es en", () => {
    renderView({}, {}, "en");
    expect(within(screen.getByRole("region", { name: "Report summary" })).getByText("Filters clean")).toBeTruthy();
  });

  test("no aparece el aviso del técnico «Solo se puede editar mientras la orden está en ejecución»", () => {
    renderView();
    expect(within(summary()).queryByText(es.Checklist.readOnlyHint)).toBeNull();
  });

  test("OT sin plantilla (checklist null): «Sin checklist» y la conformidad sigue visible", () => {
    renderView({ checklist: null });
    expect(within(summary()).getByText("Sin checklist")).toBeTruthy();
    expect(within(summary()).queryByTestId("checklist-grid")).toBeNull();
    expect(within(summary()).getByText("Marta Ruiz")).toBeTruthy();
  });
});

describe("mediciones", () => {
  // Cambio de formato (decisión 4 del plan): ahora 1 decimal fijo y unidad aparte, p. ej. «24,0 °C».
  test("valores grandes con coma decimal, 1 decimal y unidad (°C, m/s) en su tarjeta", () => {
    renderView();
    const box = within(summary());
    const cardOf = (label: string) => box.getByText(label).closest("[data-testid^='measurement-']") as HTMLElement;
    expect(cardOf("Temperatura de inyección (°C)").textContent).toContain("12,5");
    expect(cardOf("Temperatura de inyección (°C)").textContent).toContain("°C");
    expect(cardOf("Temperatura de retorno (°C)").textContent).toContain("24,0");
    expect(cardOf("Velocidad del aire (m/s)").textContent).toContain("2,3");
    expect(cardOf("Velocidad del aire (m/s)").textContent).toContain("m/s");
  });

  test("redondeo half-away a 1 decimal: 2,25 -> 2,3 m/s", () => {
    renderView({ checklist: makeChecklist({ air_speed_ms: 2.25 }) });
    expect(tid("measurement-air_speed_ms").textContent).toContain("2,3");
  });

  test("medición sin valor: «—» y sin unidad inventada", () => {
    renderView({ checklist: makeChecklist({ air_speed_ms: null }) });
    expect(within(summary()).getByText("Velocidad del aire (m/s)").closest("[data-testid^='measurement-']")?.textContent).toContain("—");
    expect(tid("measurement-air_speed_ms").textContent).not.toMatch(/\d/);
  });

  test("ΔT: tarjeta informativa «Salto térmico (ΔT)» = retorno − inyección (24 − 12,5 = 11,5)", () => {
    renderView();
    const dt = tid("thermal-delta");
    expect(within(dt).getByText("Salto térmico (ΔT)")).toBeTruthy();
    expect(dt.textContent).toContain("11,5");
    expect(dt.textContent).toContain("°C");
  });

  test("ΔT sin colores de alerta (ni ok, ni aviso, ni alerta), con o sin cálculo", () => {
    for (const checklist of [filled(), makeChecklist({ return_air_temp_c: 24 })]) {
      const { unmount } = renderView({ checklist });
      expect(tid("thermal-delta").outerHTML).not.toMatch(/estado-(ok|aviso|alerta)/);
      unmount();
    }
  });

  test("ΔT con una medición ausente: «—» + «Falta una medición» y ningún número", () => {
    renderView({ checklist: makeChecklist({ return_air_temp_c: 24 }) });
    const dt = tid("thermal-delta");
    expect(dt.textContent).toContain("—");
    expect(within(dt).getByText("Falta una medición")).toBeTruthy();
    expect(dt.textContent).not.toMatch(/\d/);
  });

  test("ΔT en inglés", () => {
    renderView({}, {}, "en");
    const box = within(screen.getByRole("region", { name: catalogs.en.ReportSummary.title }));
    expect(within(box.getByTestId("thermal-delta")).getByText(catalogs.en.ReportSummary.deltaTitle)).toBeTruthy();
  });
});

describe("franja de salud (4 tarjetas)", () => {
  test("hay exactamente 4 tarjetas, en orden: Checklist, Incidencias, Mediciones, Conformidad", () => {
    renderView();
    const names = [...tid("health-strip").querySelectorAll("[data-card]")].map((n) => n.getAttribute("data-card"));
    expect(names).toEqual(["checklist", "incidents", "measurements", "acceptance"]);
  });

  test("la franja va antes que incidencias, mediciones, checklist y conformidad", () => {
    renderView();
    const strip = tid("health-strip");
    for (const id of ["incidents-block", "measurement-supply_air_temp_c", "checklist-grid", "acceptance-card"]) {
      expect(Boolean(strip.compareDocumentPosition(tid(id)) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    }
  });

  test("valores: Checklist 1/2 OK (la «No aplica» no cuenta), Incidencias 1, Mediciones 3/3, Conformidad Firmada", () => {
    renderView();
    expect(card("checklist").textContent).toContain("1/2 OK");
    expect(card("incidents").textContent).toContain("1");
    expect(card("measurements").textContent).toContain("3/3");
    expect(card("acceptance").textContent).toContain("Firmada");
  });

  test("etiquetas de las tarjetas", () => {
    renderView();
    expect(within(card("checklist")).getByText("Checklist")).toBeTruthy();
    expect(within(card("incidents")).getByText("Incidencias")).toBeTruthy();
    expect(within(card("measurements")).getByText("Mediciones")).toBeTruthy();
    expect(within(card("acceptance")).getByText("Conformidad")).toBeTruthy();
  });

  test("estado = icono + texto + color en cada tarjeta (no solo color)", () => {
    renderView();
    for (const name of ["checklist", "incidents", "measurements", "acceptance"]) {
      const c = card(name);
      expect(c.querySelector("svg[aria-hidden='true']")).toBeTruthy();
      expect((c.textContent ?? "").trim().length).toBeGreaterThan(3);
      expect(c.className).toMatch(/estado-(ok|aviso|alerta|info|neutro)/);
    }
  });

  test("colores: incidencias > 0 rojo; 0 verde", () => {
    renderView();
    expect(card("incidents").className).toMatch(/estado-alerta/);
    renderView({ checklist: allOk() });
    const all = screen.getAllByTestId("health-strip");
    expect(all[1].querySelector('[data-card="incidents"]')?.className).toMatch(/estado-ok/);
    expect(all[1].querySelector('[data-card="incidents"]')?.className).not.toMatch(/estado-alerta/);
  });

  test("colores: mediciones incompletas ámbar, completas verde; sin conformidad ámbar, firmada verde", () => {
    const a = renderView({ checklist: makeChecklist({ supply_air_temp_c: 12 }), signature: null });
    expect(card("measurements").textContent).toContain("1/3");
    expect(card("measurements").className).toMatch(/estado-aviso/);
    expect(card("acceptance").textContent).toContain("Sin conformidad");
    expect(card("acceptance").className).toMatch(/estado-aviso/);
    a.unmount();
    renderView({ checklist: allOk() });
    expect(card("measurements").className).toMatch(/estado-ok/);
    expect(card("acceptance").className).toMatch(/estado-ok/);
  });

  test("en inglés: etiquetas de la franja traducidas", () => {
    renderView({}, {}, "en");
    const strip = within(within(screen.getByRole("region", { name: catalogs.en.ReportSummary.title })).getByTestId("health-strip"));
    expect(strip.getByText(catalogs.en.ReportSummary.acceptanceSigned)).toBeTruthy();
    expect(strip.getByText(catalogs.en.ReportSummary.cardMeasurements)).toBeTruthy();
  });
});

describe("incidencias", () => {
  test("con incidencias: el bloque las lista con su punto y su observación", () => {
    renderView();
    const box = within(tid("incidents-block"));
    expect(box.getByText("Batería limpia")).toBeTruthy();
    expect(box.getByText("Serpentín obstruido, hay que cambiarlo")).toBeTruthy();
    expect(box.queryByText("Sin incidencias")).toBeNull();
  });

  test("0 incidencias: «Sin incidencias»", () => {
    renderView({ checklist: allOk() });
    expect(within(tid("incidents-block")).getByText("Sin incidencias")).toBeTruthy();
  });

  test("incidencia sin observación: se muestra el punto igualmente", () => {
    const base = makeChecklist();
    renderView({ checklist: makeChecklist({ items: [{ ...base.items[0], result: "incident", observation: null }] }) });
    expect(within(tid("incidents-block")).getByText("Filtros limpios")).toBeTruthy();
  });
});

describe("checklist plegable", () => {
  const details = () => tid("checklist-grid").closest("details") as HTMLDetailsElement;

  test("todo OK: <details> cerrado con «Ver los 3 puntos»", () => {
    renderView({ checklist: allOk() });
    expect(details().open).toBe(false);
    expect(details().querySelector("summary")?.textContent).toContain("Ver los 3 puntos");
  });

  test("con incidencias: <details> abierto", () => {
    renderView();
    expect(details().open).toBe(true);
  });

  test("con puntos sin responder: abierto", () => {
    renderView({ checklist: makeChecklist() });
    expect(details().open).toBe(true);
  });

  test("el <summary> es una zona táctil de al menos 44 px (min-h-11)", () => {
    renderView({ checklist: allOk() });
    expect(details().querySelector("summary")?.className).toMatch(/\bmin-h-(11|12)\b/);
  });

  test("cuadrícula de 1 columna a 360 px y 2 desde sm", () => {
    renderView();
    const cls = tid("checklist-grid").className;
    expect(cls).toMatch(/\bgrid-cols-1\b/);
    expect(cls).toMatch(/\bsm:grid-cols-2\b/);
  });

  test("cada punto con icono (✓ / ⚠ / —) aria-hidden y su texto de resultado", () => {
    renderView();
    for (const li of grid().getAllByRole("listitem")) {
      expect(li.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    }
  });

  test("punto sin responder: data-result=\"empty\" y «—»", () => {
    renderView({ checklist: makeChecklist() });
    const li = grid().getAllByRole("listitem")[0];
    expect(li.getAttribute("data-result")).toBe("empty");
    expect(li.textContent).toContain("—");
  });
});

describe("conformidad", () => {
  test("firmante, cargo, fecha y hora en Europe/Madrid, técnico y huella de 12 caracteres", () => {
    renderView();
    const box = within(summary());
    expect(box.getByText("Marta Ruiz")).toBeTruthy();
    expect(box.getByText("Responsable de mantenimiento")).toBeTruthy();
    expect(box.getByText("14/07/2026 · 10:30")).toBeTruthy(); // 08:30 UTC = 10:30 Madrid
    expect(box.getByText("Ana Técnica")).toBeTruthy();
    expect(box.getByText(SIGNATURE_HASH.slice(0, 12))).toBeTruthy();
  });

  test("los datos van en la tarjeta de conformidad y la huella en monoespaciada de 14 px", () => {
    renderView();
    const acc = within(tid("acceptance-card"));
    expect(acc.getByText("Marta Ruiz")).toBeTruthy();
    expect(acc.getByText("Ana Técnica")).toBeTruthy();
    const hash = acc.getByText(SIGNATURE_HASH.slice(0, 12));
    expect(hash.className).toMatch(/\bfont-mono\b/);
    expect(hash.className).toMatch(/\btext-body-sm\b/); // A5: la huella es un dato, mínimo 14 px
    expect(hash.className).toMatch(/\btabular-nums\b/);
  });

  test("la huella completa no se muestra en ningún sitio", () => {
    renderView();
    expect(summary().textContent).not.toContain(SIGNATURE_HASH);
    expect(summary().textContent).not.toContain(SIGNATURE_HASH.slice(0, 13));
  });

  test("etiquetas reutilizadas del catálogo Signature", () => {
    renderView();
    const box = within(summary());
    for (const key of ["signer", "signerRole", "signedAt", "technician", "fingerprint"] as const) {
      expect(box.getByText(es.Signature[key])).toBeTruthy();
    }
  });

  test("sin imagen de la firma: ni <img> ni canvas ni data:image", () => {
    renderView();
    expect(summary().querySelector("img, canvas, svg image")).toBeNull();
    expect(summary().innerHTML).not.toContain("data:image");
  });

  test("sin firma (null): «Sin conformidad del cliente»; el checklist sigue visible", () => {
    renderView({ signature: null });
    expect(within(summary()).getByText("Sin conformidad del cliente")).toBeTruthy();
    expect(within(summary()).queryByTestId("acceptance-card")).toBeNull();
    expect(grid().getAllByRole("listitem")).toHaveLength(3);
  });

  test("técnico desactivado: «Técnico no disponible»; sin técnico: «Sin asignar»", () => {
    const { unmount } = renderView({ technicians: [] });
    expect(within(summary()).getByText(/Técnico no disponible/)).toBeTruthy();
    unmount();
    renderView({}, { assigned_technician_id: null });
    expect(within(summary()).getByText(/Sin asignar/)).toBeTruthy();
  });

  test("en inglés: formato británico y etiquetas en inglés", () => {
    renderView({}, {}, "en");
    const box = within(screen.getByRole("region", { name: "Report summary" }));
    expect(box.getByText("14/07/2026 · 10:30")).toBeTruthy();
    expect(box.getByText("Marta Ruiz")).toBeTruthy();
  });
});

describe("fotos (S6)", () => {
  test("hasta S6 no aparece nada de fotos: ni encabezado, ni texto de pendiente, ni imágenes", () => {
    renderView();
    expect(within(summary()).queryByRole("heading", { name: /fotos|photos/i })).toBeNull();
    expect(summary().textContent).not.toMatch(/fotos|photos/i);
    expect(summary().querySelector("img")).toBeNull();
  });
});

describe("microcopy", () => {
  test("nunca «firma digital» ni «firma electrónica»", () => {
    renderView();
    expect(document.body.textContent).not.toMatch(/firma\s+(digital|electr[oó]nica)/i);
    renderView({ checklist: null, signature: null });
    expect(document.body.textContent).not.toMatch(/firma\s+(digital|electr[oó]nica)/i);
  });
});

describe("responsive (solo clases y estructura: jsdom no calcula layout)", () => {
  test("el bloque no fija anchos en píxeles ni desborda: sin w-[..px] ni overflow-x", () => {
    renderView();
    const html = summary().outerHTML;
    expect(html).not.toMatch(/\bw-\[\d+px\]/);
    expect(html).not.toMatch(/\bmin-w-\[\d+px\]/);
  });

  test("textos largos se parten (break-words) y el contenedor es una columna simple en móvil", () => {
    renderView({ signature: makeSignature({ signer_name: "N".repeat(120) }) });
    const long = within(summary()).getByText("N".repeat(120));
    expect(long.className).toMatch(/break-words/);
    expect(summary().className).not.toMatch(/\bgrid-cols-[2-9]\b/); // sin columnas fijas a 360 px
  });
});
