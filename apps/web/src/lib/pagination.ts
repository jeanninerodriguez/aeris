export const PAGE_SIZE = 50;
// La API admite offset hasta 1 000 000: una página mayor daría 422.
const MAX_OFFSET = 1_000_000;
export const MAX_PAGE = Math.floor(MAX_OFFSET / PAGE_SIZE) + 1;

// ?page= → entero ≥ 1; cualquier otra cosa (abc, 0, -3, 2.5, repetido) es la página 1.
export function parsePage(raw: string | string[] | undefined): number {
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return 1;
  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page < 1) return 1;
  return Math.min(page, MAX_PAGE);
}

export function offsetFor(page: number): number {
  return (page - 1) * PAGE_SIZE;
}

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

export function clampPage(page: number, total: number): number {
  return Math.min(page, pageCount(total));
}
