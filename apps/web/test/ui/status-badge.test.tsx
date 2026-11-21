import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { StatusBadge } from "@/components/StatusBadge";

const TONES = ["ok", "aviso", "alerta", "info", "neutro"] as const;

test("cada tono lleva un icono decorativo propio: el estado no depende solo del color", () => {
  const shapes = new Set<string>();
  for (const tone of TONES) {
    const { container, unmount } = render(<StatusBadge tone={tone}>Texto</StatusBadge>);
    const svg = container.querySelector("svg");
    expect(svg, tone).toBeTruthy();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    shapes.add(svg!.innerHTML);
    unmount();
  }
  expect(shapes.size).toBe(TONES.length);
});

test("el texto sigue siendo el nombre accesible y el chip alinea icono y texto", () => {
  render(<StatusBadge tone="ok">Finalizada</StatusBadge>);
  const chip = screen.getByText("Finalizada").parentElement!;
  expect(chip.textContent).toBe("Finalizada");
  expect(chip.className).toContain("inline-flex");
  expect(chip.className).toContain("items-center");
  expect(chip.className).toContain("gap-1");
  expect(chip.className).toContain("rounded-pill");
});
