import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { AddButtonLink } from "@/components/manager/AddButtonLink";
import { renderIntl } from "./helpers/intl";

// jsdom no calcula el CSS de Tailwind: el despliegue se comprueba por las clases.
const render = () => {
  renderIntl(<AddButtonLink href="/manager/customers/new" label="Nuevo cliente" />);
  const link = screen.getByRole("link", { name: "Nuevo cliente" });
  const reveal = link.querySelector<HTMLElement>("[data-reveal]")!;
  return { link, reveal, classes: (element: Element) => (element.getAttribute("class") ?? "").split(/\s+/) };
};

describe("botón «+»", () => {
  test("es un enlace con nombre accesible fijo, aunque el texto esté plegado", () => {
    const { link, reveal } = render();
    expect(link.getAttribute("href")).toBe("/manager/customers/new");
    expect(link.getAttribute("aria-label")).toBe("Nuevo cliente");
    expect(reveal.textContent).toBe("Nuevo cliente");
    expect(link.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
  });

  test("se alcanza con el teclado", async () => {
    const { link } = render();
    await userEvent.tab();
    expect(document.activeElement).toBe(link);
  });

  test("mide 44 px; plegado solo queda el «+»", () => {
    const { link, reveal, classes } = render();
    expect(classes(link)).toEqual(expect.arrayContaining(["touch-target", "h-11"]));
    expect(classes(link.querySelector("[data-plus]")!)).toContain("size-11");
    expect(classes(reveal)).toContain("grid-cols-[0fr]");
  });

  test("solo desde 768 px se despliega, con el ratón y con el foco del teclado", () => {
    const { reveal, classes } = render();
    expect(classes(reveal).filter((name) => name.includes("grid-cols-[1fr]")).sort()).toEqual([
      "md:group-focus-visible:grid-cols-[1fr]",
      "md:group-hover:grid-cols-[1fr]",
    ]);
  });

  test("solo anima si no se ha pedido reducir el movimiento", () => {
    const { link, classes } = render();
    const animated = [link, ...link.querySelectorAll("*")]
      .flatMap(classes)
      .filter((name) => /(^|:)(transition|animate|duration)/.test(name));
    expect(animated.length).toBeGreaterThan(0);
    for (const name of animated) expect(name.startsWith("motion-safe:")).toBe(true);
  });
});
