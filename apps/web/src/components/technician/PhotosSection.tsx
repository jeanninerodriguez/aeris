"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import type { PhotoOut } from "@aeris/api-client/model";
import { FormAlert } from "@/components/forms/FormAlert";
import { ActionNotice } from "@/components/forms/ActionNotice";
import { SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import { deletePhoto, uploadPhoto } from "@/lib/photo-api";
import { PhotoCompressError, compressPhoto } from "@/lib/photo-compress";
import {
  MAX_PHOTOS,
  MIN_PHOTOS,
  canAddPhoto,
  classifyPhotoResponse,
  isPhotoCaptureSupported,
  sha256Hex,
  type PhotoOutcome,
} from "@/lib/photos";
import type { RawPostOutcome, SubmitDeps } from "@/lib/submit";

type Props = {
  workOrderId: string;
  // Solo el técnico asignado, con la OT en ejecución y sin firmar, puede añadir y borrar fotos.
  canEdit: boolean;
  initialPhotos: PhotoOut[];
};

// Claves de Photos.errors; unauthorized, forbidden y not_found usan los textos comunes (Errors).
type ErrorKind =
  | "limit_reached"
  | "locked"
  | "not_editable"
  | "too_large"
  | "invalid_image"
  | "hash_mismatch"
  | "storage_unavailable"
  | "server_error"
  | "offline"
  | "insecure"
  | "decode_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found";

const THUMB_PX = 96;
// Plazo para el segundo toque antes de que «¿Borrar?» vuelva a «Borrar foto».
const CONFIRM_DELETE_MS = 5000;
const OUTCOME_ERRORS: ReadonlySet<string> = new Set<ErrorKind>([
  "limit_reached",
  "locked",
  "not_editable",
  "too_large",
  "invalid_image",
  "hash_mismatch",
  "storage_unavailable",
  "unauthorized",
  "forbidden",
  "not_found",
]);
// La pantalla se refresca para ver el estado real cuando la OT ha cambiado por debajo.
const REFRESH_ON: ReadonlySet<ErrorKind> = new Set<ErrorKind>(["locked", "not_editable"]);

const deps: SubmitDeps = {
  fetch: (url, init) => fetch(url, init),
  readCookie: () => document.cookie,
  isOnline: () => navigator.onLine,
};

function captureSupported(): boolean {
  return isPhotoCaptureSupported({
    subtle: globalThis.crypto?.subtle,
    createImageBitmap: globalThis.createImageBitmap,
  });
}
function isPhotoOut(value: unknown): value is PhotoOut {
  return typeof (value as { id?: unknown } | null)?.id === "string";
}
const subscribeNever = () => () => undefined;

// Mantener Enter pulsado repite el clic del botón: la repetición no cuenta como segundo toque.
function ignoreKeyRepeat(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.repeat && event.key === "Enter") event.preventDefault();
}

function errorFromRaw(raw: RawPostOutcome, operation: "upload" | "delete"): {
  outcome: PhotoOutcome | null;
  error: ErrorKind | null;
} {
  if (raw.kind === "no_session") return { outcome: null, error: "unauthorized" };
  if (raw.kind === "offline") return { outcome: null, error: "offline" };
  if (raw.kind === "network_error") return { outcome: null, error: "server_error" };
  const outcome = classifyPhotoResponse(raw.status, raw.body, operation);
  return {
    outcome,
    error: OUTCOME_ERRORS.has(outcome.kind) ? (outcome.kind as ErrorKind) : null,
  };
}

// Fotos de la intervención: cámara trasera, galería con miniaturas y borrado en dos toques mientras
// la OT no esté firmada. Una foto cada vez; la compresión y el SHA-256 se hacen en el móvil.
export function PhotosSection({ workOrderId, canEdit, initialPhotos }: Readonly<Props>) {
  const t = useTranslations("Photos");
  const common = useTranslations("Errors");
  const router = useRouter();
  const supported = useSyncExternalStore(subscribeNever, captureSupported, () => true);
  const inFlight = useRef(false);
  const [photos, setPhotos] = useState<PhotoOut[]>(initialPhotos);
  const [busy, setBusy] = useState<"upload" | "delete" | null>(null);
  const [error, setError] = useState<ErrorKind | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  // Cambiar de foto reinicia el plazo; al desmontar se limpia el temporizador.
  useEffect(() => {
    if (confirmingId === null) return;
    const timer = setTimeout(() => setConfirmingId(null), CONFIRM_DELETE_MS);
    return () => clearTimeout(timer);
  }, [confirmingId]);

  if (!canEdit && photos.length === 0) return null;

  const shownError: ErrorKind | null = canEdit && !supported ? "insecure" : error;
  const canAdd = canAddPhoto(photos.length, canEdit) && supported && busy === null;
  const confirmingIndex = photos.findIndex((photo) => photo.id === confirmingId);
  const confirmText =
    confirmingIndex >= 0 ? t("confirmDeleteLabel", { n: confirmingIndex + 1 }) : "";

  function fail(kind: ErrorKind) {
    setError(kind);
    if (REFRESH_ON.has(kind)) router.refresh();
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // permite volver a elegir el mismo archivo
    if (!file || inFlight.current || !canAddPhoto(photos.length, canEdit)) return;
    setError(null);
    setSaved(false);
    if (!captureSupported()) {
      setError("insecure");
      return;
    }

    inFlight.current = true;
    setBusy("upload");
    try {
      const blob = await compressPhoto(file);
      const sha256 = await sha256Hex(blob);
      const capturedAt = Number.isFinite(file.lastModified) && file.lastModified > 0
        ? new Date(file.lastModified).toISOString()
        : undefined;
      const raw = await uploadPhoto(workOrderId, { file: blob, sha256, capturedAt }, deps);
      const { outcome, error: next } = errorFromRaw(raw, "upload");
      if (next) fail(next);
      else if (
        (outcome?.kind === "created" || outcome?.kind === "existing") &&
        raw.kind === "response" &&
        isPhotoOut(raw.body)
      ) {
        const created = raw.body;
        setPhotos((current) => (current.some((p) => p.id === created.id) ? current : [...current, created]));
        setSaved(true);
      } else fail("server_error");
    } catch (caught) {
      if (caught instanceof PhotoCompressError) {
        fail(caught.code === "too_large" ? "too_large" : "decode_failed");
      } else fail("server_error");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  function onDeleteClick(photo: PhotoOut) {
    if (inFlight.current || !canEdit) return;
    if (confirmingId !== photo.id) {
      setConfirmingId(photo.id);
      return;
    }
    setConfirmingId(null);
    void onDelete(photo);
  }

  async function onDelete(photo: PhotoOut) {
    if (inFlight.current || !canEdit) return;
    inFlight.current = true;
    setError(null);
    setSaved(false);
    setBusy("delete");
    try {
      const raw = await deletePhoto(workOrderId, photo.id, deps);
      const { outcome, error: next } = errorFromRaw(raw, "delete");
      if (next) fail(next);
      else if (outcome?.kind === "deleted") {
        setPhotos((current) => current.filter((p) => p.id !== photo.id));
      } else fail("server_error");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  const errorText =
    shownError === "unauthorized"
      ? common("session")
      : shownError === "forbidden" || shownError === "not_found"
        ? common(shownError)
        : shownError && t(`errors.${shownError}`);

  return (
    <section className="mt-8" aria-labelledby="photos-title">
      <h2 id="photos-title" className="font-heading text-lg font-semibold">
        {t("title")}
      </h2>
      {canEdit && <p className="mt-1 text-body-sm text-ink-muted">{t("hint", { min: MIN_PHOTOS })}</p>}
      <p data-testid="photos-counter" className="mt-2 text-body tabular-nums">
        {t("counter", { count: photos.length, min: MIN_PHOTOS, max: MAX_PHOTOS })}
      </p>

      {photos.length === 0 ? (
        <p className="mt-3 text-body-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col items-start gap-1">
              {/* La miniatura es la propia foto (≤512 KB) a tamaño fijo; el proxy la sirve con la sesión. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/v1/work-orders/${workOrderId}/photos/${photo.id}/content`}
                alt={t("alt", { n: index + 1 })}
                width={THUMB_PX}
                height={THUMB_PX}
                loading="lazy"
                className="h-24 w-24 rounded-md border border-line object-cover"
              />
              {canEdit && (
                // Ancho de la columna: el botón no encoge al cambiar de texto y el segundo toque
                // cae en el mismo sitio.
                <button
                  type="button"
                  aria-label={
                    index === confirmingIndex ? confirmText : `${t("delete")} ${index + 1}`
                  }
                  disabled={busy !== null}
                  onClick={() => onDeleteClick(photo)}
                  onKeyDown={ignoreKeyRepeat}
                  className={`touch-target self-stretch rounded-md px-3 text-body-sm disabled:opacity-60 ${
                    index === confirmingIndex
                      ? "border-2 border-ink font-semibold"
                      : "border border-line"
                  }`}
                >
                  {index === confirmingIndex ? t("confirmDelete") : t("delete")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Siempre en el DOM mientras se puede editar, para que el lector anuncie el cambio. */}
      {canEdit && (
        <p className="sr-only" aria-live="polite">
          {confirmText}
        </p>
      )}

      {canEdit && (
        <div className="mt-4">
          <input
            id="photo-input"
            type="file"
            accept="image/*"
            capture="environment"
            className="peer sr-only"
            disabled={!canAdd}
            onChange={(event) => void onPick(event)}
          />
          <label
            htmlFor="photo-input"
            className={`touch-target inline-flex w-full items-center justify-center rounded-md bg-action px-4 text-body font-semibold text-on-action peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 ${
              canAdd ? "cursor-pointer" : "opacity-60"
            }`}
          >
            {t("add")}
          </label>
          {photos.length >= MAX_PHOTOS && (
            <p className="mt-2 text-body-sm text-ink-muted">{t("limitReached")}</p>
          )}
        </div>
      )}

      {busy === "upload" && <p className="mt-2 text-body-sm text-ink-muted">{t("adding")}</p>}
      {saved && canEdit && (
        <div className="mt-3">
          <ActionNotice>{t("saved")}</ActionNotice>
        </div>
      )}
      {errorText && (
        <div className="mt-3">
          <FormAlert>
            <p>{errorText}</p>
            {shownError === "unauthorized" && (
              <Link href="/login" className={`${SECONDARY_LINK_CLASS} mt-2`}>
                {common("signIn")}
              </Link>
            )}
          </FormAlert>
        </div>
      )}
    </section>
  );
}
