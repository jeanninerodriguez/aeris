"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import type { SignatureOut, WorkOrderDetail } from "@aeris/api-client/model";
import { Button } from "@/components/Button";
import { ActionNotice } from "@/components/forms/ActionNotice";
import { FormAlert } from "@/components/forms/FormAlert";
import { FormField } from "@/components/forms/FormField";
import { FIELD_CLASS, SECONDARY_LINK_CLASS } from "@/components/forms/styles";
import {
  MAX_SIGNATURE_BYTES,
  MAX_SIGNER_LENGTH,
  bytesToBase64,
  classifySignatureResponse,
  isValidSigner,
  shortHash,
} from "@/lib/signature";
import { formatDateTime } from "@/lib/format-date";
import { postRaw } from "@/lib/submit";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";

type Props = {
  workOrderId: string;
  status: WorkOrderDetail["status"];
  // Solo el técnico asignado, con la OT en ejecución y sin firma, puede recoger la conformidad.
  canSign: boolean;
  signature: SignatureOut | null;
  technicianName: string;
};

type ErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "server_error"
  | "offline"
  | "too_large"
  | "export_failed"
  | "invalid_image"
  | "validation"
  | "checklist_incomplete"
  | "photos_missing"
  | "summary_failed";

function isSignatureOut(value: unknown): value is SignatureOut {
  const v = value as Record<string, unknown> | null;
  return (
    !!v &&
    typeof v.signed_at === "string" &&
    typeof v.signer_name === "string" &&
    typeof v.signer_role === "string" &&
    typeof v.snapshot_sha256 === "string"
  );
}

// Conformidad del cliente con la intervención: formulario con firma en el lienzo o, si ya está
// guardada, resumen de solo lectura. La fecha y hora se muestran siempre en Europe/Madrid.
export function ClientAcceptanceSection({
  workOrderId,
  canSign,
  signature,
  technicianName,
}: Readonly<Props>) {
  const t = useTranslations("Signature");
  const common = useTranslations("Errors");
  const photos = useTranslations("Photos.errors");
  const router = useRouter();
  const pad = useRef<SignaturePadHandle>(null);
  const inFlight = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [saved, setSaved] = useState<SignatureOut | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<ErrorKind | null>(null);
  const [photoCounts, setPhotoCounts] = useState<{ count: number; required: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  const shown = saved ?? signature;
  if (!shown && !canSign) return null;

  const busy = submitting || refreshing;
  const ready = hasStroke && isValidSigner(name) && isValidSigner(role);

  async function readExisting(): Promise<SignatureOut | null> {
    try {
      const response = await fetch(`/api/v1/work-orders/${workOrderId}/signature`, {
        credentials: "same-origin",
      });
      if (!response.ok) return null;
      const body: unknown = await response.json().catch(() => undefined);
      return isSignatureOut(body) ? body : null;
    } catch {
      return null;
    }
  }

  async function save() {
    if (inFlight.current || !ready) return; // sin doble envío, aunque dos clics lleguen antes del render
    inFlight.current = true;
    setError(null);
    setSubmitting(true);
    let next: ErrorKind | null = null;
    let refresh = false;

    const blob = await pad.current?.exportPng();
    if (!blob) next = "export_failed";
    else if (blob.size > MAX_SIGNATURE_BYTES) next = "too_large";
    else {
      const png = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
      const raw = await postRaw(
        `/api/v1/work-orders/${workOrderId}/signature`,
        { signer_name: name.trim(), signer_role: role.trim(), signature_png: png },
        {
          fetch: (url, init) => fetch(url, init),
          readCookie: () => document.cookie,
          isOnline: () => navigator.onLine,
        },
      );
      if (raw.kind === "no_session") next = "unauthorized";
      else if (raw.kind === "offline") next = "offline";
      else if (raw.kind === "network_error") next = "server_error";
      else {
        const outcome = classifySignatureResponse(raw.status, raw.body);
        switch (outcome.kind) {
          case "created": {
            const result = isSignatureOut(raw.body) ? raw.body : await readExisting();
            if (result) {
              setSaved(result);
              setJustSaved(true);
            } else next = "summary_failed";
            refresh = true;
            break;
          }
          case "already_signed": {
            const existing = await readExisting();
            if (existing) setSaved(existing);
            else next = "summary_failed";
            refresh = true;
            break;
          }
          case "not_editable":
            next = "conflict";
            refresh = true;
            break;
          case "photos_missing":
            setPhotoCounts({ count: outcome.count, required: outcome.required });
            next = "photos_missing";
            break;
          case "invalid_image":
          case "validation":
          case "checklist_incomplete":
          case "unauthorized":
          case "forbidden":
          case "not_found":
            next = outcome.kind;
            break;
          default:
            next = "server_error";
        }
      }
    }

    setError(next);
    if (refresh) startRefresh(() => router.refresh());
    inFlight.current = false;
    setSubmitting(false);
  }

  const errorText =
    error === "unauthorized"
      ? common("session")
      : error === "forbidden" || error === "not_found"
        ? common(error)
        : error === "photos_missing"
          ? photoCounts && photos("photos_missing", photoCounts)
          : error && t(`errors.${error}`);

  return (
    <section className="mt-8" aria-labelledby="acceptance-title">
      <h2 id="acceptance-title" className="font-heading text-lg font-semibold">
        {t("title")}
      </h2>
      {shown ? (
        <Summary signature={shown} technicianName={technicianName} justSaved={justSaved} />
      ) : (
        <form
          noValidate
          className="mt-3 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-body-sm text-ink-muted">{t("hint")}</p>
          <SignaturePad ref={pad} onStrokeChange={setHasStroke} />
          <FormField id="signer-name" label={t("nameLabel")}>
            {(control) => (
              <input
                {...control}
                type="text"
                required
                maxLength={MAX_SIGNER_LENGTH}
                autoComplete="off"
                className={FIELD_CLASS}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </FormField>
          <FormField id="signer-role" label={t("roleLabel")}>
            {(control) => (
              <input
                {...control}
                type="text"
                required
                maxLength={MAX_SIGNER_LENGTH}
                autoComplete="off"
                className={FIELD_CLASS}
                value={role}
                onChange={(event) => setRole(event.target.value)}
              />
            )}
          </FormField>
          {errorText && (
            <FormAlert>
              <p>{errorText}</p>
              {error === "unauthorized" && (
                <Link href="/login" className={`${SECONDARY_LINK_CLASS} mt-2`}>
                  {common("signIn")}
                </Link>
              )}
            </FormAlert>
          )}
          <Button type="submit" disabled={!ready || busy} className="w-full disabled:opacity-60">
            {busy ? t("saving") : t("save")}
          </Button>
        </form>
      )}
      {shown && error && errorText && (
        <div className="mt-3">
          <FormAlert>
            <p>{errorText}</p>
          </FormAlert>
        </div>
      )}
    </section>
  );
}

function Summary({
  signature,
  technicianName,
  justSaved,
}: Readonly<{ signature: SignatureOut; technicianName: string; justSaved: boolean }>) {
  const t = useTranslations("Signature");
  const when = formatDateTime(signature.signed_at);
  const items = [
    { label: t("signer"), value: signature.signer_name },
    { label: t("signerRole"), value: signature.signer_role },
    { label: t("signedAt"), value: when },
    { label: t("technician"), value: technicianName },
    { label: t("fingerprint"), value: shortHash(signature.snapshot_sha256) },
  ];
  return (
    <div className="mt-3 space-y-3">
      {justSaved && <ActionNotice>{t("saved")}</ActionNotice>}
      <dl className="space-y-2">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-body-sm font-semibold">{item.label}</dt>
            <dd className="break-words tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-body-sm text-ink-muted">{t("fingerprintHint")}</p>
    </div>
  );
}
