// Firma SigV4 de URLs prefirmadas (S3, estilo de ruta) con node:crypto. SOLO PROTOTIPO:
// en la API real se usa boto3 en FastAPI (no se mantiene criptografía propia).
// Se importa también desde scripts/verify.mjs (Node 24), así que solo sintaxis borrable.
import { createHash, createHmac } from "node:crypto";

export interface PresignInput {
  method: "GET" | "PUT";
  /** Origen público de S3, p. ej. https://xxx.trycloudflare.com o http://localhost:3900. */
  endpoint: string;
  bucket: string;
  key: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSeconds: number;
  /** Cabeceras que se firman además de host (nombres en minúsculas). */
  headers?: Record<string, string>;
  now?: Date;
}

const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
// RFC 3986: encodeURIComponent deja sin escapar ! ' ( ) *
const enc = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

export function presign(i: PresignInput): string {
  const url = new URL(i.endpoint);
  const now = i.now ?? new Date();
  const amzDate = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${i.region}/s3/aws4_request`;

  const headers: Record<string, string> = { host: url.host, ...(i.headers ?? {}) };
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(";");

  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${i.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(i.expiresSeconds),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${enc(k)}=${enc(query[k])}`)
    .join("&");

  const path = "/" + [i.bucket, ...i.key.split("/")].map(enc).join("/");
  const canonicalHeaders = names.map((n) => `${n}:${headers[n].trim()}\n`).join("");
  const canonicalRequest = [
    i.method, path, canonicalQuery, canonicalHeaders, signedHeaders, "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canonicalRequest)].join("\n");

  const kDate = hmac("AWS4" + i.secretAccessKey, day);
  const kSigning = hmac(hmac(hmac(kDate, i.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  return `${url.origin}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
