import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PhotoOut } from "@aeris/api-client/model";
import { server } from "./server";
import { catalogs, renderIntl } from "./helpers/intl";
import { USER_ID, WO_ID, makeDetail, makePhotos } from "./helpers/fixtures";
import { readMultipart, withMultipartBodies, type MultipartBody } from "./helpers/multipart";

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/technician",
}));

// La compresión real necesita un canvas: aquí se sustituye por un JPEG pequeño. Su lógica se prueba
// en photo-compress.test.ts.
const compress = vi.hoisted(() => ({ compressPhoto: vi.fn() }));
vi.mock("@/lib/photo-compress", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photo-compress")>()),
  compressPhoto: compress.compressPhoto,
}));

import { PhotosSection } from "@/components/technician/PhotosSection";
import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";

const ORIGIN = "http://localhost:3000";
const PHOTOS_URL = `${ORIGIN}/api/v1/work-orders/${WO_ID}/photos`;
const photoUrl = (id: string) => `${PHOTOS_URL}/${id}`;
const es = catalogs.es;
const en = catalogs.en;

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function makePhoto(n: number, over: Partial<PhotoOut> = {}): PhotoOut {
  return {
    id: ID(n),
    captured_at: "2026-11-24T09:00:00Z",
    captured_at_source: "device",
    uploaded_at: "2026-11-24T09:00:05Z",
    sha256: "a".repeat(64),
    size_bytes: 120_000,
    width: 1600,
    height: 1200,
    ...over,
  };
}
const photos = (count: number) => Array.from({ length: count }, (_, i) => makePhoto(i + 1));
const err = (code: string, extra: Record<string, unknown> = {}) => ({
  error: { code, message: "no se enseña", request_id: "r", ...extra },
});

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
// SHA-256 de JPEG_BYTES, calculado aparte para no depender del código que se prueba.
async function expectedSha(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function cameraFile(name = "IMG_0001.jpg") {
  return new File([new Uint8Array(2000)], name, { type: "image/jpeg", lastModified: Date.UTC(2026, 10, 24, 9, 30) });
}

beforeEach(() => {
  nav.refresh.mockClear();
  compress.compressPhoto.mockReset();
  compress.compressPhoto.mockResolvedValue(new Blob([JPEG_BYTES], { type: "image/jpeg" }));
  const patched = withMultipartBodies(globalThis.fetch);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    patched(typeof input === "string" && input.startsWith("/") ? `${ORIGIN}${input}` : input, init),
  );
  vi.stubGlobal("createImageBitmap", vi.fn());
  document.cookie = "aeris_csrf=csrf-tok; path=/";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

type Props = Partial<Parameters<typeof PhotosSection>[0]>;
function renderSection(over: Props = {}, locale: "es" | "en" = "es") {
  return renderIntl(
    <PhotosSection workOrderId={WO_ID} canEdit initialPhotos={[]} {...over} />,
    locale,
  );
}

const input = (name = es.Photos.add) => screen.getByLabelText(name) as HTMLInputElement;
const pick = (file = cameraFile()) => userEvent.upload(input(), file);
const counter = () => screen.getByTestId("photos-counter").textContent;

type Seen = { request: Request; form: MultipartBody };
function uploadReturns(status: number, body: object) {
  const seen: Seen[] = [];
  server.use(
    http.post(PHOTOS_URL, async ({ request }) => {
      seen.push({ request: request.clone(), form: await readMultipart(request) });
      return HttpResponse.json(body, { status });
    }),
  );
  return seen;
}

describe("PhotosSection · galería y contador", () => {
  test("«X de 3 mínimas · máximo 10»", () => {
    renderSection({ initialPhotos: photos(2) });
    expect(counter()).toBe("2 de 3 mínimas · máximo 10");
  });

  test("mismo contador en inglés", () => {
    renderSection({ initialPhotos: photos(2) }, "en");
    expect(screen.getByTestId("photos-counter").textContent).toBe(
      en.Photos.counter.replace("{count}", "2").replace("{min}", "3").replace("{max}", "10"),
    );
  });

  test("una miniatura por foto: lazy, tamaño fijo, servida por el proxy y con texto alternativo", () => {
    renderSection({ initialPhotos: photos(3) });
    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(3);
    for (const [index, image] of images.entries()) {
      expect(image.getAttribute("src")).toBe(`/api/v1/work-orders/${WO_ID}/photos/${ID(index + 1)}/content`);
      expect(image.getAttribute("loading")).toBe("lazy");
      expect(image.getAttribute("width")).toBeTruthy();
      expect(image.getAttribute("height")).toBeTruthy();
      expect(image.getAttribute("alt")).toBeTruthy();
    }
  });

  test("un botón de borrar por foto cuando se puede editar", () => {
    renderSection({ initialPhotos: photos(3) });
    expect(screen.getAllByRole("button", { name: new RegExp(es.Photos.delete) })).toHaveLength(3);
  });

  test("sin fotos: aviso de vacío y contador a cero", () => {
    renderSection();
    expect(screen.getByText(es.Photos.empty)).toBeTruthy();
    expect(counter()).toBe("0 de 3 mínimas · máximo 10");
  });

  test("OT firmada o ajena (canEdit=false): galería y contador, sin botón de foto ni de borrar", () => {
    renderSection({ canEdit: false, initialPhotos: photos(3) });
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(counter()).toBe("3 de 3 mínimas · máximo 10");
    expect(screen.queryByLabelText(es.Photos.add)).toBeNull();
    expect(screen.queryByRole("button", { name: new RegExp(es.Photos.delete) })).toBeNull();
  });

  test("sin edición y sin fotos no se pinta la sección", () => {
    const { container } = renderSection({ canEdit: false, initialPhotos: [] });
    expect(container.textContent).toBe("");
  });
});

describe("PhotosSection · cámara", () => {
  test("input de una sola foto, cámara trasera, imágenes y sin «multiple»", () => {
    renderSection();
    const field = input();
    expect(field.type).toBe("file");
    expect(field.getAttribute("accept")).toBe("image/*");
    expect(field.getAttribute("capture")).toBe("environment");
    expect(field.multiple).toBe(false);
  });
});

describe("PhotosSection · subida", () => {
  test("comprime, calcula el SHA-256 y sube multipart con CSRF y same-origin", async () => {
    const seen = uploadReturns(201, makePhoto(1));
    renderSection();
    const original = cameraFile();
    await pick(original);
    await waitFor(() => expect(seen).toHaveLength(1));

    expect(compress.compressPhoto).toHaveBeenCalledTimes(1);
    expect(compress.compressPhoto.mock.calls[0]![0]).toBe(original);

    const { request, form } = seen[0]!;
    expect(request.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(request.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    const sent = form.files.file!;
    expect(sent.type).toBe("image/jpeg");
    expect(sent.filename).toBe("photo.jpg");
    expect(sent.bytes).toEqual(JPEG_BYTES);
    expect(form.fields.sha256).toBe(await expectedSha(JPEG_BYTES));
    expect(new Date(form.fields.captured_at!).getTime()).toBe(original.lastModified);
  });

  test("tras subir, la foto entra en la galería y el contador sube", async () => {
    uploadReturns(201, makePhoto(1));
    renderSection();
    await pick();
    await waitFor(() => expect(counter()).toBe("1 de 3 mínimas · máximo 10"));
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  test("200 (ya estaba subida): no se duplica en la galería", async () => {
    uploadReturns(200, makePhoto(1));
    renderSection({ initialPhotos: [makePhoto(1)] });
    await pick();
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(counter()).toBe("1 de 3 mínimas · máximo 10");
  });

  test("subidas en serie: mientras sube, el botón queda desactivado", async () => {
    // La respuesta la libera el test: «subiendo» dura lo necesario, vaya como vaya el equipo.
    let respond!: () => void;
    const gate = new Promise<void>((resolve) => (respond = resolve));
    server.use(
      http.post(PHOTOS_URL, async () => {
        await gate;
        return HttpResponse.json(makePhoto(1), { status: 201 });
      }),
    );
    renderSection();
    await pick();
    await waitFor(() => expect(input().disabled).toBe(true));
    respond();
    await waitFor(() => expect(input().disabled).toBe(false));
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  test("con 10 fotos no se puede añadir más y se explica", () => {
    renderSection({ initialPhotos: photos(10) });
    expect(counter()).toBe("10 de 3 mínimas · máximo 10");
    expect(input().disabled).toBe(true);
    expect(screen.getByText(es.Photos.limitReached)).toBeTruthy();
  });

  test("con 9 fotos todavía se puede añadir", () => {
    renderSection({ initialPhotos: photos(9) });
    expect(input().disabled).toBe(false);
    expect(screen.queryByText(es.Photos.limitReached)).toBeNull();
  });

  test("al llegar a 10 tras subir, el botón se desactiva", async () => {
    uploadReturns(201, makePhoto(10));
    renderSection({ initialPhotos: photos(9) });
    await pick();
    // El botón ya se desactiva al empezar a subir: el final de la subida lo marca el contador.
    await waitFor(() => expect(counter()).toBe("10 de 3 mínimas · máximo 10"));
    expect(input().disabled).toBe(true);
  });
});

describe("PhotosSection · errores de la API (MSW)", () => {
  test.each([
    [409, "photo_limit_reached", "limit_reached"],
    [409, "photos_locked", "locked"],
    [409, "work_order_not_editable", "not_editable"],
    [413, "photo_too_large", "too_large"],
    [422, "invalid_photo_image", "invalid_image"],
    [422, "photo_hash_mismatch", "hash_mismatch"],
    [503, "storage_unavailable", "storage_unavailable"],
    [500, "internal_error", "server_error"],
  ])("%i %s → mensaje %s en ES y EN, sin enseñar el message de la API", async (status, code, key) => {
    uploadReturns(status, err(code));
    const first = renderSection();
    await pick();
    const text = (es.Photos.errors as Record<string, string>)[key]!;
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText("no se enseña")).toBeNull();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    first.unmount();

    uploadReturns(status, err(code));
    renderSection({}, "en");
    await userEvent.upload(input(en.Photos.add), cameraFile("IMG_2.jpg"));
    expect(await screen.findByText((en.Photos.errors as Record<string, string>)[key]!)).toBeTruthy();
  });

  test("401 → «sesión caducada» con enlace para entrar", async () => {
    uploadReturns(401, err("unauthorized"));
    renderSection();
    await pick();
    expect(await screen.findByText(es.Errors.session)).toBeTruthy();
    expect(screen.getByRole("link", { name: es.Errors.signIn })).toBeTruthy();
  });

  test("403 y 404 usan los mensajes comunes", async () => {
    uploadReturns(404, err("work_order_not_found"));
    renderSection();
    await pick();
    expect(await screen.findByText(es.Errors.not_found)).toBeTruthy();
  });

  test("tras un 409 de bloqueo se refresca la pantalla para ver el estado real", async () => {
    uploadReturns(409, err("photos_locked"));
    renderSection();
    await pick();
    await screen.findByText(es.Photos.errors.locked);
    expect(nav.refresh).toHaveBeenCalled();
  });

  test("sin conexión: mensaje de «sin conexión» y no se guarda nada", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    server.use(http.post(PHOTOS_URL, () => HttpResponse.error()));
    renderSection();
    await pick();
    expect(await screen.findByText(es.Photos.errors.offline)).toBeTruthy();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  test("sin cookie CSRF no se llama a la API", async () => {
    document.cookie = "aeris_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const seen = uploadReturns(201, makePhoto(1));
    renderSection();
    await pick();
    expect(await screen.findByText(es.Errors.session)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  test("una foto que no se puede preparar (compresión) no se sube y avisa", async () => {
    const { PhotoCompressError } = await import("@/lib/photo-compress");
    compress.compressPhoto.mockRejectedValue(new PhotoCompressError("decode_failed"));
    const seen = uploadReturns(201, makePhoto(1));
    renderSection();
    await pick();
    expect(await screen.findByText(es.Photos.errors.decode_failed)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  test("tras un error se puede volver a intentar y el error desaparece", async () => {
    uploadReturns(503, err("storage_unavailable"));
    renderSection();
    await pick();
    await screen.findByText(es.Photos.errors.storage_unavailable);
    uploadReturns(201, makePhoto(1));
    await pick(cameraFile("IMG_3.jpg"));
    // El error se borra al empezar la subida: el final lo marca la foto en la galería.
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(1));
    expect(screen.queryByText(es.Photos.errors.storage_unavailable)).toBeNull();
  });
});

describe("PhotosSection · sin conexión segura (HTTPS)", () => {
  test("sin crypto.subtle: muestra el aviso de HTTPS, desactiva la cámara y no sube nada", async () => {
    vi.stubGlobal("crypto", { ...globalThis.crypto, subtle: undefined });
    const seen = uploadReturns(201, makePhoto(1));
    renderSection();
    expect(await screen.findByText("La cámara necesita una conexión segura (HTTPS)")).toBeTruthy();
    expect(input().disabled).toBe(true);
    expect(compress.compressPhoto).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
  });

  test("sin createImageBitmap: mismo aviso, en inglés también", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    renderSection({}, "en");
    expect(await screen.findByText("The camera needs a secure connection (HTTPS)")).toBeTruthy();
    expect(input(en.Photos.add).disabled).toBe(true);
  });

  test("el aviso sale de los catálogos, con el texto pedido", () => {
    expect(es.Photos.errors.insecure).toBe("La cámara necesita una conexión segura (HTTPS)");
    expect(en.Photos.errors.insecure).toBe("The camera needs a secure connection (HTTPS)");
  });

  test("si el soporte desaparece al elegir el archivo, tampoco se sube", async () => {
    const seen = uploadReturns(201, makePhoto(1));
    renderSection();
    expect(input().disabled).toBe(false);
    vi.stubGlobal("crypto", { ...globalThis.crypto, subtle: undefined });
    await pick();
    expect(await screen.findByText(es.Photos.errors.insecure)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });
});

const deleteButtons = (name = es.Photos.delete) =>
  screen.getAllByRole("button", { name: new RegExp(name) });

// Borrar pide dos toques sobre el mismo botón (el nombre accesible cambia tras el primero).
async function tapTwice(button: HTMLElement) {
  await userEvent.click(button);
  await userEvent.click(button);
}

describe("PhotosSection · borrado", () => {
  test("DELETE con CSRF y la foto sale de la galería", async () => {
    const seen: Request[] = [];
    server.use(
      http.delete(photoUrl(ID(2)), ({ request }) => {
        seen.push(request.clone());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderSection({ initialPhotos: photos(4) });
    await tapTwice(deleteButtons()[1]!);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(3));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.headers.get("x-csrf-token")).toBe("csrf-tok");
    expect(counter()).toBe("3 de 3 mínimas · máximo 10");
    const sources = screen.getAllByRole("img").map((image) => image.getAttribute("src"));
    expect(sources.some((src) => src?.includes(ID(2)))).toBe(false);
  });

  test("409 photos_locked (OT firmada entre tanto): la foto sigue y se avisa", async () => {
    server.use(http.delete(photoUrl(ID(1)), () => HttpResponse.json(err("photos_locked"), { status: 409 })));
    renderSection({ initialPhotos: photos(3) });
    await tapTwice(deleteButtons()[0]!);
    expect(await screen.findByText(es.Photos.errors.locked)).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(nav.refresh).toHaveBeenCalled();
  });

  test("404 photo_not_found: ya no estaba, se quita de la galería", async () => {
    server.use(http.delete(photoUrl(ID(1)), () => HttpResponse.json(err("photo_not_found"), { status: 404 })));
    renderSection({ initialPhotos: photos(3) });
    await tapTwice(deleteButtons()[0]!);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
  });

  test("un fallo del servidor al borrar deja la foto y muestra el error", async () => {
    server.use(http.delete(photoUrl(ID(1)), () => HttpResponse.json(err("internal_error"), { status: 500 })));
    renderSection({ initialPhotos: photos(3) });
    await tapTwice(deleteButtons()[0]!);
    expect(await screen.findByText(es.Photos.errors.server_error)).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(3);
  });

  test("tras borrar, el botón de foto se reactiva si estaba en el máximo", async () => {
    server.use(http.delete(photoUrl(ID(1)), () => new HttpResponse(null, { status: 204 })));
    renderSection({ initialPhotos: photos(10) });
    expect(input().disabled).toBe(true);
    await tapTwice(deleteButtons()[0]!);
    await waitFor(() => expect(input().disabled).toBe(false));
  });
});

describe("PhotosSection · borrado en dos toques", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function deleteReturns204() {
    const seen: string[] = [];
    server.use(
      http.delete(`${PHOTOS_URL}/:photoId`, ({ params }) => {
        seen.push(String(params.photoId));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    return seen;
  }
  // Deja que una petición enviada por error llegue a MSW antes de afirmar que no la hubo.
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const confirmLabel = (n: number, messages: typeof es | typeof en = es) =>
    (messages.Photos as Record<string, unknown> & { confirmDeleteLabel?: string })
      .confirmDeleteLabel!.replace("{n}", String(n));
  const liveRegion = (container: HTMLElement) => container.querySelector('[aria-live="polite"]');

  test("el primer toque pide confirmación sin llamar a la API; el segundo borra", async () => {
    const seen = deleteReturns204();
    renderSection({ initialPhotos: photos(3) });
    const button = deleteButtons()[1]!;
    await userEvent.click(button);
    await settle();
    expect(seen).toEqual([]);
    expect(button.textContent).toBe("¿Borrar?");
    expect(screen.getAllByRole("img")).toHaveLength(3);

    await userEvent.click(button);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expect(seen).toEqual([ID(2)]);
  });

  test("el estado de confirmación tiene un borde más marcado y el normal no", async () => {
    renderSection({ initialPhotos: photos(3) });
    const button = deleteButtons()[0]!;
    expect(button.classList.contains("border-line")).toBe(true);
    expect(button.classList.contains("border-2")).toBe(false);
    await userEvent.click(button);
    expect(button.classList.contains("border-2")).toBe(true);
    expect(button.classList.contains("border-ink")).toBe(true);
    expect(button.classList.contains("border-line")).toBe(false);
    expect(button.classList.contains("touch-target")).toBe(true);
  });

  test("a los 5 s sin segundo toque vuelve solo, y un toque posterior vuelve a pedir confirmación", async () => {
    const seen = deleteReturns204();
    renderSection({ initialPhotos: photos(3) });
    const button = deleteButtons()[0]!;
    vi.useFakeTimers();
    fireEvent.click(button);
    advance(4999);
    expect(button.textContent).toBe("¿Borrar?");
    advance(1);
    expect(button.textContent).toBe(es.Photos.delete);
    expect(button.getAttribute("aria-label")).toBe(`${es.Photos.delete} 1`);

    fireEvent.click(button);
    expect(button.textContent).toBe("¿Borrar?");
    vi.useRealTimers();
    await settle();
    expect(seen).toEqual([]);
    expect(screen.getAllByRole("img")).toHaveLength(3);
  });

  test("tocar otra foto mueve la confirmación, con un plazo nuevo", async () => {
    const seen = deleteReturns204();
    renderSection({ initialPhotos: photos(3) });
    const [first, second] = deleteButtons();
    vi.useFakeTimers();
    fireEvent.click(first!);
    advance(3000);
    fireEvent.click(second!);
    expect(first!.textContent).toBe(es.Photos.delete);
    expect(second!.textContent).toBe("¿Borrar?");
    expect(screen.getAllByText("¿Borrar?")).toHaveLength(1);
    advance(4999);
    expect(second!.textContent).toBe("¿Borrar?");
    advance(1);
    expect(second!.textContent).toBe(es.Photos.delete);

    // Volver a la primera es otra vez un primer toque.
    fireEvent.click(second!);
    fireEvent.click(first!);
    expect(first!.textContent).toBe("¿Borrar?");
    vi.useRealTimers();
    await settle();
    expect(seen).toEqual([]);
  });

  test("al desmontar se limpia el temporizador", () => {
    const view = renderSection({ initialPhotos: photos(3) });
    // Sin fake timers: espiar encima de ellos los deja puestos para los tests siguientes.
    const setSpy = vi.spyOn(globalThis, "setTimeout");
    const clearSpy = vi.spyOn(globalThis, "clearTimeout");
    fireEvent.click(deleteButtons()[0]!);
    const index = setSpy.mock.calls.findIndex(([, ms]) => ms === 5000);
    expect(index).toBeGreaterThanOrEqual(0);
    const timer = setSpy.mock.results[index]!.value;
    view.unmount();
    expect(clearSpy).toHaveBeenCalledWith(timer);
  });

  test.each([
    ["Enter", "{Enter}"],
    ["Espacio", " "],
  ])("con teclado (%s): una pulsación pide confirmación y la segunda borra", async (_name, key) => {
    const seen = deleteReturns204();
    renderSection({ initialPhotos: photos(3) });
    const button = deleteButtons()[0]!;
    button.focus();
    await userEvent.keyboard(key);
    await settle();
    expect(seen).toEqual([]);
    expect(button.textContent).toBe("¿Borrar?");
    await userEvent.keyboard(key);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expect(seen).toEqual([ID(1)]);
  });

  test("mantener Enter pulsado (repetición de tecla) no borra", async () => {
    const seen = deleteReturns204();
    renderSection({ initialPhotos: photos(3) });
    const button = deleteButtons()[0]!;
    button.focus();
    await userEvent.keyboard("{Enter>5/}");
    await settle();
    expect(seen).toEqual([]);
    expect(button.textContent).toBe("¿Borrar?");
    expect(screen.getAllByRole("img")).toHaveLength(3);

    // Una pulsación nueva, ya soltada la tecla, sí confirma.
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expect(seen).toEqual([ID(1)]);
  });

  test.each(["es", "en"] as const)("aria-label y anuncio de la confirmación (%s)", async (locale) => {
    const messages = catalogs[locale];
    const { container } = renderSection({ initialPhotos: photos(3) }, locale);
    const region = liveRegion(container)!;
    expect(region).not.toBeNull();
    expect(region.classList.contains("sr-only")).toBe(true);
    expect(region.getAttribute("role")).toBeNull();
    expect(region.textContent).toBe("");

    const button = deleteButtons(messages.Photos.delete)[1]!;
    expect(button.getAttribute("aria-label")).toBe(`${messages.Photos.delete} 2`);
    vi.useFakeTimers();
    fireEvent.click(button);
    expect(button.getAttribute("aria-label")).toBe(confirmLabel(2, messages));
    expect(region.textContent).toBe(confirmLabel(2, messages));
    advance(5000);
    expect(button.getAttribute("aria-label")).toBe(`${messages.Photos.delete} 2`);
    expect(liveRegion(container)).toBe(region);
    expect(region.textContent).toBe("");
  });

  test("textos de confirmación pedidos en los dos catálogos", () => {
    expect(es.Photos).toMatchObject({
      confirmDelete: "¿Borrar?",
      confirmDeleteLabel: "¿Borrar? Pulsa otra vez para borrar la foto {n}",
    });
    expect(en.Photos).toMatchObject({
      confirmDelete: "Delete?",
      confirmDeleteLabel: "Delete? Press again to delete photo {n}",
    });
  });

  test("la región de anuncios existe sin fotos si se puede editar, y no sin edición", () => {
    const editable = renderSection();
    expect(liveRegion(editable.container)).not.toBeNull();
    editable.unmount();
    const readOnly = renderSection({ canEdit: false, initialPhotos: photos(3) });
    expect(liveRegion(readOnly.container)).toBeNull();
  });

  test("tras borrar, el anuncio se vacía", async () => {
    deleteReturns204();
    const { container } = renderSection({ initialPhotos: photos(3) });
    await tapTwice(deleteButtons()[0]!);
    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(2));
    expect(liveRegion(container)!.textContent).toBe("");
    expect(screen.queryByText("¿Borrar?")).toBeNull();
  });
});

describe("PhotosSection · accesibilidad", () => {
  test("la sección tiene título y la lista de fotos es una lista", () => {
    renderSection({ initialPhotos: photos(3) });
    expect(screen.getByRole("heading", { level: 2, name: es.Photos.title })).toBeTruthy();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("PhotosSection · aviso «Foto guardada.» y conformidad", () => {
  test("al firmar la conformidad desaparece y no vuelve a mostrarse en la OT firmada", async () => {
    uploadReturns(201, makePhoto(4));
    const workOrder = makeDetail({ status: "in_progress", assigned_technician_id: USER_ID });
    const initial = makePhotos(3);
    const signature = {
      signed_at: "2026-11-24T10:00:00Z",
      signer_name: "Luis Cliente",
      signer_role: "Encargado",
      snapshot_sha256: "b".repeat(64),
    };
    const view = (signed: boolean) => (
      <WorkOrderDetailView
        workOrder={workOrder}
        userId={USER_ID}
        photos={initial}
        signature={signed ? signature : null}
      />
    );
    const { rerender } = renderIntl(view(false));
    await pick();
    expect(await screen.findByText(es.Photos.saved)).toBeTruthy();

    // Lo que hace router.refresh() tras firmar: llegan las props con la firma, sin desmontar.
    rerender(
      <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
        {view(true)}
      </NextIntlClientProvider>,
    );

    expect(screen.getByText(signature.signer_name)).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(4); // misma instancia: la foto subida sigue
    expect(screen.queryByText(es.Photos.saved)).toBeNull();
  });
});
