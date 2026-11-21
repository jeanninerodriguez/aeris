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

// S7-B fase 1 (rojo). Contrato nuevo de ManagerWorkOrderDetailView: props opcionales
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
      technicians={[ANA]}
      canReview
      checklist={filled()}
      signature={makeSignature()}
      {...over}
    />,
    locale,
  );
}

const summary = () => screen.getByRole("region", { name: TITLE });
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
    expect(within(summary()).queryAllByRole("button")).toHaveLength(0);
    expect(within(summary()).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(summary()).queryAllByRole("combobox")).toHaveLength(0);
  });
});

describe("checklist", () => {
  test("cada punto con su resultado: OK, Incidencia, No aplica", () => {
    renderView();
    const items = within(summary()).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("Filtros limpios")).toBeTruthy();
    expect(within(items[0]).getByText("OK")).toBeTruthy();
    expect(within(items[1]).getByText("No aplica")).toBeTruthy();
    expect(within(items[2]).getByText("Incidencia")).toBeTruthy();
  });

  test("la incidencia se destaca (data-result=\"incident\") y muestra su observación; el resto no", () => {
    renderView();
    const items = within(summary()).getAllByRole("listitem");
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
    expect(within(summary()).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(summary()).getByText("Marta Ruiz")).toBeTruthy();
  });
});

describe("mediciones", () => {
  test("valores con coma decimal y unidades °C y m/s en las etiquetas", () => {
    renderView();
    const box = within(summary());
    expect(box.getByText("Temperatura de inyección (°C)").parentElement?.textContent).toContain("12,5");
    expect(box.getByText("Temperatura de retorno (°C)").parentElement?.textContent).toContain("24");
    expect(box.getByText("Velocidad del aire (m/s)").parentElement?.textContent).toContain("2,3");
  });

  test("medición sin valor: «—»", () => {
    renderView({ checklist: makeChecklist({ air_speed_ms: null }) });
    expect(within(summary()).getByText("Velocidad del aire (m/s)").parentElement?.textContent).toContain("—");
  });
});

describe("conformidad", () => {
  test("firmante, cargo, fecha y hora en Europe/Madrid, técnico y huella de 12 caracteres", () => {
    renderView();
    const box = within(summary());
    expect(box.getByText("Marta Ruiz")).toBeTruthy();
    expect(box.getByText("Responsable de mantenimiento")).toBeTruthy();
    expect(box.getByText(/14 de julio de 2026.*10:30/)).toBeTruthy(); // 08:30 UTC = 10:30 Madrid
    expect(box.getByText("Ana Técnica")).toBeTruthy();
    expect(box.getByText(SIGNATURE_HASH.slice(0, 12))).toBeTruthy();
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
    expect(within(summary()).getAllByRole("listitem")).toHaveLength(3);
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
    expect(box.getByText(/14 July 2026.*10:30/)).toBeTruthy();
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
