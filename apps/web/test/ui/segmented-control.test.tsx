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
