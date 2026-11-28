type Input = {
  menu: { left: number; right: number; top: number };
  // Borde superior de la fila que abre el submenú.
  rowTop: number;
  submenu: { width: number; height: number };
  viewport: { width: number; height: number };
};

export type SubmenuPosition = { side: "left" | "right"; left: number; top: number };

const GAP = 4;
const MARGIN = 8;
// Borde y relleno del submenú: se restan para que la primera opción quede a la altura de su fila.
const INSET = 9;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

// Posición del submenú lateral: a la derecha del menú; si no cabe, a la izquierda. Siempre dentro de
// la pantalla. Recibe coordenadas de pantalla y devuelve left y top relativos al menú.
export function placeSubmenu({ menu, rowTop, submenu, viewport }: Input): SubmenuPosition {
  const maxLeft = viewport.width - MARGIN - submenu.width;
  const right = menu.right + GAP;
  const left = menu.left - GAP - submenu.width;
  const useRight =
    right <= maxLeft || (left < MARGIN && viewport.width - menu.right >= menu.left);
  const screenLeft = clamp(useRight ? right : left, MARGIN, maxLeft);
  const screenTop = clamp(rowTop - INSET, MARGIN, viewport.height - MARGIN - submenu.height);
  return {
    side: useRight ? "right" : "left",
    left: screenLeft - menu.left,
    top: screenTop - menu.top,
  };
}
