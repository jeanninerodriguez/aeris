import { screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { WorkOrderDetail } from "@aeris/api-client/model";
import { catalogs, renderIntl } from "./helpers/intl";
import { WO_ID, makePhoto, makePhotos } from "./helpers/fixtures";
import { PhotosSummary } from "@/components/manager/PhotosSummary";
import { missingPhotos, showsPhotosSummary } from "@/lib/photos";

type Status = WorkOrderDetail["status"];
const es = catalogs.es.Photos;
const en = catalogs.en.Photos;

function view(count: number, status: Status = "pending_approval", locale: "es" | "en" = "es") {
  return renderIntl(
    <PhotosSummary workOrderId={WO_ID} status={status} photos={makePhotos(count)} />,
    locale,
  );
}
const section = () => screen.getByRole("region", { name: es.title });

describe("PhotosSummary: número de fotos", () => {
  test("0 fotos: total, mensaje de vacío y aviso (0 de 3), sin imágenes", () => {
    view(0);
    expect(within(section()).getByText("0 fotos")).toBeTruthy();
    expect(within(section()).getByText("Faltan fotos (0 de 3)")).toBeTruthy();
    expect(within(section()).getByText(es.empty)).toBeTruthy();
    expect(section().querySelectorAll("img")).toHaveLength(0);
  });

  test("2 fotos: dos miniaturas, total y aviso (2 de 3)", () => {
    view(2);
    expect(within(section()).getByText("2 fotos")).toBeTruthy();
    expect(within(section()).getByText("Faltan fotos (2 de 3)")).toBeTruthy();
    expect(section().querySelectorAll("img")).toHaveLength(2);
  });

  test.each([3, 10])("%i fotos: sin aviso", (count) => {
    view(count);
    expect(within(section()).getByText(`${count} fotos`)).toBeTruthy();
    expect(screen.queryByText(/Faltan fotos/)).toBeNull();
    expect(section().querySelectorAll("img")).toHaveLength(count);
  });

  test("singular: 1 foto", () => {
    view(1);
    expect(within(section()).getByText("1 foto")).toBeTruthy();
  });
});

describe("PhotosSummary: miniaturas", () => {
  test("lazy, tamaño fijo, por el proxy y con alt numerado", () => {
    view(2);
    const images = Array.from(section().querySelectorAll("img"));
    expect(images.map((img) => img.getAttribute("src"))).toEqual([
      `/api/v1/work-orders/${WO_ID}/photos/${makePhoto(1).id}/content`,
      `/api/v1/work-orders/${WO_ID}/photos/${makePhoto(2).id}/content`,
    ]);
    for (const img of images) {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("width")).toBe("96");
      expect(img.getAttribute("height")).toBe("96");
    }
    expect(images.map((img) => img.getAttribute("alt"))).toEqual(["Foto 1", "Foto 2"]);
  });

  test("fecha de captura de cada foto, en Europe/Madrid", () => {
    renderIntl(
      <PhotosSummary
        workOrderId={WO_ID}
        status="completed"
        photos={[
          makePhoto(1, { captured_at: "2026-11-24T09:05:00Z" }),
          makePhoto(2, { captured_at: "2026-07-01T10:00:00Z" }),
        ]}
      />,
    );
    expect(within(section()).getByText("Capturada el 24/11/2026 · 10:05")).toBeTruthy();
    expect(within(section()).getByText("Capturada el 01/07/2026 · 12:00")).toBeTruthy();
  });

  test("captured_at vacío: se omite la línea de esa foto y las demás la conservan", () => {
    renderIntl(
      <PhotosSummary
        workOrderId={WO_ID}
        status="completed"
        photos={[
          makePhoto(1, { captured_at: "" }),
          makePhoto(2, { captured_at: "   " }),
          makePhoto(3),
        ]}
      />,
    );
    expect(within(section()).getAllByText(/Capturada el/)).toHaveLength(1);
    expect(section().textContent).not.toMatch(/Invalid|NaN/);
  });
});

describe("PhotosSummary: solo lectura", () => {
  test("ningún botón, ningún input y ningún «Borrar»", () => {
    view(5, "in_progress");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(section().querySelectorAll("input, button, label, form")).toHaveLength(0);
    expect(section().textContent).not.toMatch(/Borrar|Hacer foto|Delete|Take photo/);
  });
});

describe("PhotosSummary: aviso según el estado", () => {
  test.each(["in_progress", "pending_approval"] as const)("%s con 2 fotos: aviso", (status) => {
    view(2, status);
    expect(screen.getByText("Faltan fotos (2 de 3)")).toBeTruthy();
  });

  test.each(["completed", "cancelled"] as const)("%s con 2 fotos: sin aviso", (status) => {
    view(2, status);
    expect(screen.queryByText(/Faltan fotos/)).toBeNull();
    expect(within(section()).getByText("2 fotos")).toBeTruthy();
  });

  test("finalizada con 0 fotos: se ve la sección, sin aviso", () => {
    view(0, "completed");
    expect(within(section()).getByText("0 fotos")).toBeTruthy();
    expect(screen.queryByText(/Faltan fotos/)).toBeNull();
  });
});

describe("PhotosSummary: inglés", () => {
  test("textos en inglés con las mismas cifras", () => {
    renderIntl(
      <PhotosSummary workOrderId={WO_ID} status="in_progress" photos={makePhotos(2)} />,
      "en",
    );
    const box = screen.getByRole("region", { name: en.title });
    expect(within(box).getByText("2 photos")).toBeTruthy();
    expect(within(box).getByText("Photos missing (2 of 3)")).toBeTruthy();
    expect(within(box).getAllByText("Taken on 24/11/2026 · 10:00")).toHaveLength(2);
    expect(box.querySelector("img")?.getAttribute("alt")).toBe("Photo 1");
  });

  test("singular en inglés", () => {
    renderIntl(<PhotosSummary workOrderId={WO_ID} status="completed" photos={makePhotos(1)} />, "en");
    expect(screen.getByText("1 photo")).toBeTruthy();
  });
});

describe("lib/photos: reglas del resumen", () => {
  const statuses: Status[] = ["pending", "assigned", "in_progress", "pending_approval", "completed", "cancelled"];

  test("showsPhotosSummary: estados de trabajo siempre; el resto solo si hay fotos", () => {
    const always = statuses.filter((s) => showsPhotosSummary(s, 0));
    expect(always).toEqual(["in_progress", "pending_approval", "completed"]);
    for (const status of statuses) expect(showsPhotosSummary(status, 1)).toBe(true);
  });

  test("missingPhotos: solo en ejecución y pendiente de aprobación, y solo con menos de 3", () => {
    expect(missingPhotos("in_progress", 0)).toEqual({ count: 0, required: 3 });
    expect(missingPhotos("pending_approval", 2)).toEqual({ count: 2, required: 3 });
    expect(missingPhotos("in_progress", 3)).toBeNull();
    expect(missingPhotos("completed", 0)).toBeNull();
    expect(missingPhotos("cancelled", 0)).toBeNull();
    expect(missingPhotos("assigned", 0)).toBeNull();
  });
});
