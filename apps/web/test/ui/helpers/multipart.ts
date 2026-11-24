// El fetch de Node (undici) no reconoce el FormData ni el File de jsdom y corta la subida con
// «Premature close». Solo pasa en los tests: el navegador real serializa su FormData sin problema.
// Este envoltorio serializa a mano el multipart antes de llamar al fetch de Node.

export function withMultipartBodies(nodeFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    if (!(init?.body instanceof FormData)) return nodeFetch(input, init);

    const boundary = `----aeris-test-${Math.random().toString(16).slice(2)}`;
    const encoder = new TextEncoder();
    const parts: Uint8Array[] = [];
    for (const [name, value] of init.body.entries()) {
      if (typeof value === "string") {
        parts.push(
          encoder.encode(
            `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
          ),
        );
      } else {
        parts.push(
          encoder.encode(
            `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${value.name}"\r\nContent-Type: ${value.type || "application/octet-stream"}\r\n\r\n`,
          ),
          new Uint8Array(await value.arrayBuffer()),
          encoder.encode("\r\n"),
        );
      }
    }
    parts.push(encoder.encode(`--${boundary}--\r\n`));
    const body = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
      body.set(part, offset);
      offset += part.byteLength;
    }

    const headers = new Headers(init.headers);
    headers.set("content-type", `multipart/form-data; boundary=${boundary}`);
    return nodeFetch(input, { ...init, headers, body });
  };
}

export type MultipartFile = { filename: string; type: string; bytes: Uint8Array };
export type MultipartBody = { fields: Record<string, string>; files: Record<string, MultipartFile> };

// Lee un multipart a mano: `request.formData()` de Node crea File de undici y en jsdom (donde File es
// el de jsdom) falla una aserción interna. Solo sirve para los cuerpos que genera withMultipartBodies.
export async function readMultipart(request: Request): Promise<MultipartBody> {
  const boundary = /boundary=(.+)$/.exec(request.headers.get("content-type") ?? "")?.[1];
  if (!boundary) throw new Error("not_multipart");
  const raw = new Uint8Array(await request.arrayBuffer());
  const text = Array.from(raw, (byte) => String.fromCharCode(byte)).join(""); // latin1: 1 byte = 1 carácter
  const out: MultipartBody = { fields: {}, files: {} };
  for (const part of text.split(`--${boundary}`).slice(1)) {
    if (part.startsWith("--")) break;
    const split = part.indexOf("\r\n\r\n");
    const head = part.slice(2, split);
    const content = part.slice(split + 4, part.length - 2); // sin el CRLF final
    const name = /name="([^"]*)"/.exec(head)?.[1] ?? "";
    const filename = /filename="([^"]*)"/.exec(head)?.[1];
    if (filename === undefined) {
      out.fields[name] = content;
    } else {
      out.files[name] = {
        filename,
        type: /Content-Type: (.+)/i.exec(head)?.[1]?.trim() ?? "",
        bytes: Uint8Array.from(content, (char) => char.charCodeAt(0)),
      };
    }
  }
  return out;
}
