import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { SegmentedControl } from "@/components/SegmentedControl";

function setup(current: string) {
  return render(
    <SegmentedControl
      name="theme"
      legend="Tema"
      current={current}
      action={() => {}}
      options={[
        { value: "system", label: "Sistema" },
        { value: "light", label: "Claro" },
        { value: "dark", label: "Oscuro" },
      ]}
    />,
  );
}

test("solo la opción actual está pulsada y no lleva ✓ ni borde grueso", () => {
  const { container } = setup("light");
  const pressed = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true");
  expect(pressed.map((b) => b.textContent)).toEqual(["Claro"]);
  expect(pressed[0].className).toContain("bg-estado-info-fondo");
  expect(pressed[0].className).toContain("text-estado-info");
  expect(pressed[0].className).not.toMatch(/border-\d/);
  expect(container.textContent).not.toContain("✓");
});

test("cada opción envía su valor con el nombre del grupo y mide 44 px", () => {
  setup("system");
  const dark = screen.getByRole("button", { name: "Oscuro" }) as HTMLButtonElement;
  expect(dark.name).toBe("theme");
  expect(dark.value).toBe("dark");
  expect(dark.className).toContain("touch-target");
  expect(screen.getByRole("group", { name: "Tema" })).toBeTruthy();
});

test("variante de iconos: cada botón lleva aria-label y tooltip con su nombre y mide 44 px", () => {
  render(
    <SegmentedControl
      name="theme"
      legend="Tema"
      current="dark"
      action={() => {}}
      options={[
        { value: "system", label: "Sistema", icon: <svg data-testid="i-system" />, iconOnly: true },
        { value: "dark", label: "Oscuro", icon: <svg data-testid="i-dark" />, iconOnly: true },
      ]}
    />,
  );
  const dark = screen.getByRole("button", { name: "Oscuro" });
  expect(dark.getAttribute("aria-label")).toBe("Oscuro");
  expect(dark.getAttribute("title")).toBe("Oscuro");
  expect(dark.getAttribute("aria-pressed")).toBe("true");
  expect(dark.className).toContain("touch-target");
  expect(dark.textContent).toBe("");
  expect(screen.getByRole("button", { name: "Sistema" }).getAttribute("title")).toBe("Sistema");
});

test("variante icono + texto: muestra ambos", () => {
  render(
    <SegmentedControl
      name="theme"
      legend="Tema"
      current="system"
      action={() => {}}
      options={[{ value: "system", label: "Sistema", icon: <svg data-testid="i-system" /> }]}
    />,
  );
  const button = screen.getByRole("button", { name: "Sistema" });
  expect(button.textContent).toBe("Sistema");
  expect(button.querySelector("[data-testid='i-system']")).toBeTruthy();
});

const ICON_OPTIONS = [
  { value: "system", label: "Sistema", icon: <svg />, iconOnly: true },
  { value: "light", label: "Claro", icon: <svg />, iconOnly: true },
  { value: "dark", label: "Oscuro", icon: <svg />, iconOnly: true },
];

test("variante en línea: etiqueta visible en la misma fila y el grupo conserva su nombre", () => {
  const { container } = render(
    <SegmentedControl name="theme" legend="Tema" current="system" action={() => {}} options={ICON_OPTIONS} inline />,
  );
  const group = screen.getByRole("group", { name: "Tema" });
  expect(group.tagName).toBe("FIELDSET");
  for (const name of ["flex", "items-center", "justify-between"]) expect(group.classList.contains(name), name).toBe(true);
  // La leyenda sigue dando el nombre, oculta a la vista (un <legend> no se puede colocar en fila).
  expect(container.querySelector("legend")!.classList.contains("sr-only")).toBe(true);
  const visible = container.querySelector("span[aria-hidden='true']")!;
  expect(visible.textContent).toBe("Tema");
  expect(visible.parentElement).toBe(group);
  for (const button of screen.getAllByRole("button")) {
    // Sin texto, el fondo solo no basta para ver cuál está elegida: la pulsada lleva además anillo.
    const pressed = button.getAttribute("aria-pressed") === "true";
    expect(button.classList.contains("ring-estado-info")).toBe(pressed);
    expect(button.classList.contains("ring-inset")).toBe(pressed);
    expect(button.classList.contains("touch-target")).toBe(true);
    // No se estiran: tres botones de 44 px caben junto a la etiqueta en 240 px.
    expect(button.classList.contains("flex-1")).toBe(false);
  }
});

test("sin «inline», la leyenda se ve encima y los botones se reparten el ancho", () => {
  const { container } = setup("system");
  expect(container.querySelector("legend")!.classList.contains("sr-only")).toBe(false);
  expect(container.querySelector("span[aria-hidden='true']")).toBeNull();
  for (const button of screen.getAllByRole("button")) expect(button.classList.contains("flex-1")).toBe(true);
});
