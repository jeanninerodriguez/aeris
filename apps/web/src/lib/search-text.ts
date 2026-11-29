// Reglas comunes del texto de búsqueda de las listas del gerente. Puro: sin Next ni DOM.

// La API rechaza el NUL, y el resto los recorta de otra forma que el navegador (daría 422).
export const CONTROL_CHARS = /\p{Cc}/u;

// Texto ya recortado: de 2 a 100 caracteres. La API cuenta caracteres, no unidades UTF-16.
export function isSearchableText(value: string): boolean {
  const length = [...value].length;
  return length >= 2 && length <= 100 && !CONTROL_CHARS.test(value);
}
