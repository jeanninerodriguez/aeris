import { describe, expect, test } from "vitest";
import { placeSubmenu } from "@/lib/submenu-position";

// Posición del submenú en escritorio. Es lógica pura: jsdom no calcula geometría.
const SUB = { width: 240, height: 130 };
const place = (menuLeft: number, menuTop: number, rowTop: number, width: number, height: number, sub = SUB) => {
  const result = placeSubmenu({
    menu: { left: menuLeft, right: menuLeft + 240, top: menuTop },
    rowTop,
    submenu: sub,
    viewport: { width, height },
  });
  // Coordenadas de pantalla, para comprobar que no se sale.
  return { ...result, screenLeft: menuLeft + result.left, screenTop: menuTop + result.top };
};

describe("placeSubmenu", () => {
  test("si cabe, se abre a la derecha del menú, alineado con su fila", () => {
    const r = place(16, 400, 480, 1280, 800);
    expect(r.side).toBe("right");
    expect(r.screenLeft).toBe(16 + 240 + 4);
    // Se sube el relleno del submenú para que la primera opción quede a la altura de la fila.
    expect(r.screenTop).toBe(480 - 9);
  });

  test("si no cabe a la derecha, se abre a la izquierda (menú del técnico arriba a la derecha)", () => {
    const r = place(768 - 32 - 240, 64, 150, 768, 1000);
    expect(r.side).toBe("left");
    expect(r.screenLeft + SUB.width).toBe(768 - 32 - 240 - 4);
    expect(r.screenLeft).toBeGreaterThanOrEqual(8);
  });

  test("anclado abajo (barra lateral): sube lo necesario para no salirse por abajo", () => {
    const r = place(16, 520, 640, 1024, 700);
    expect(r.screenTop + SUB.height).toBe(700 - 8);
  });

  test("nunca queda por encima de la pantalla, ni siquiera si es más alto que ella", () => {
    expect(place(16, 0, 2, 1024, 700).screenTop).toBe(8);
    expect(place(16, 10, 60, 1024, 100).screenTop).toBe(8);
  });

  test("si no cabe a ningún lado, se queda dentro de la pantalla", () => {
    for (const menuLeft of [8, 60, 112]) {
      const r = place(menuLeft, 60, 120, 360, 640);
      expect(r.screenLeft).toBeGreaterThanOrEqual(8);
      expect(r.screenLeft + SUB.width).toBeLessThanOrEqual(360 - 8);
    }
  });
});
