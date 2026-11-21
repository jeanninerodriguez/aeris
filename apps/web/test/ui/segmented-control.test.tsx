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
