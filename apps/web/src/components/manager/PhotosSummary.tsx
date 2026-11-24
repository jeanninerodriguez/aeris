import { useTranslations } from "next-intl";
import type { PhotoOut, WorkOrderDetail } from "@aeris/api-client/model";
import { FormAlert } from "@/components/forms/FormAlert";
import { formatDateTime } from "@/lib/format-date";
import { missingPhotos } from "@/lib/photos";

type Props = {
  workOrderId: string;
  status: WorkOrderDetail["status"];
  photos: readonly PhotoOut[];
};

const THUMB_PX = 96;

// Resumen de fotos para el gerente: solo lectura (sin subir ni borrar). Las miniaturas son la propia
// foto (≤512 KB) a tamaño fijo y las sirve el proxy con la sesión.
export function PhotosSummary({ workOrderId, status, photos }: Readonly<Props>) {
  const t = useTranslations("Photos");
  const missing = missingPhotos(status, photos.length);

  return (
    <section className="mt-6" aria-labelledby="photos-summary-title">
      <h2 id="photos-summary-title" className="font-heading text-lg font-semibold">
        {t("title")}
      </h2>
      <p data-testid="photos-total" className="mt-2 text-body tabular-nums">
        {t("manager.total", { count: photos.length })}
      </p>
      {missing && (
        <div className="mt-3">
          <FormAlert>{t("manager.missing", missing)}</FormAlert>
        </div>
      )}

      {photos.length === 0 ? (
        <p className="mt-3 text-body-sm text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col items-start gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/v1/work-orders/${workOrderId}/photos/${photo.id}/content`}
                alt={t("alt", { n: index + 1 })}
                width={THUMB_PX}
                height={THUMB_PX}
                loading="lazy"
                className="h-24 w-24 rounded-md border border-line object-cover"
              />
              {photo.captured_at?.trim() && (
                <p className="text-body-sm text-ink-muted tabular-nums">
                  {t("manager.capturedAt", { date: formatDateTime(photo.captured_at) })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
