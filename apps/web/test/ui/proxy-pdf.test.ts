// @vitest-environment node
// El proxy /api/* pasa el PDF del informe como binario: mismos bytes (SHA-256) y mismas cabeceras.
// Se ejecuta el handler real contra un servidor HTTP local que hace de API.
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { http, passthrough } from "msw";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { server } from "./server";
import { GET } from "@/app/api/[...path]/route";

const WO = "11111111-1111-4111-8111-111111111111";
const PATH = ["v1", "work-orders", WO, "report"];

// 3 MB con los 256 valores, incluidos NUL, CR LF y secuencias que no son UTF-8 válido.
const PDF = Buffer.alloc(3 * 1024 * 1024);
PDF.write("%PDF-1.7\r\n", 0, "latin1");
for (let i = 10; i < PDF.length; i += 1) PDF[i] = (i * 31 + (i >> 8)) % 256;

const HEADERS = {
  "content-type": "application/pdf",
  "content-disposition": 'attachment; filename="informe-1A2B3C4D.pdf"',
  "x-content-type-options": "nosniff",
  "cache-control": "private, no-store",
  "content-security-policy": "default-src 'none'",
};

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

let upstream: Server;
let origin: string;
let seenPath: string | undefined;

beforeAll(async () => {
  upstream = createServer((request, response) => {
    seenPath = request.url;
    const chunked = request.headers.cookie?.includes("chunked=1");
    response.writeHead(200, chunked ? HEADERS : { ...HEADERS, "content-length": PDF.length });
    // En trozos de tamaño irregular, como llegan por la red.
    for (let at = 0; at < PDF.length; at += 65_521) response.write(PDF.subarray(at, at + 65_521));
    response.end();
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
});

beforeEach(() => {
  vi.stubEnv("API_URL", origin);
  // MSW deja pasar solo las peticiones a este servidor local.
  server.use(http.get(`${origin}/*`, () => passthrough()));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => upstream.close(resolve));
});

describe("el proxy entrega el PDF del informe sin alterarlo", () => {
  test.each([
    ["con Content-Length", ""],
    ["por trozos, sin Content-Length", "chunked=1"],
  ])("%s: mismo SHA-256, mismo Content-Type y mismas cabeceras", async (_name, cookie) => {
    const request = new NextRequest(`http://web.test/api/${PATH.join("/")}`, { headers: { cookie } });
    const response = await GET(request, { params: Promise.resolve({ path: PATH }) });
    const received = new Uint8Array(await response.arrayBuffer());
    expect(response.status).toBe(200);
    expect(seenPath).toBe(`/api/${PATH.join("/")}`);
    expect(received.byteLength).toBe(PDF.length);
    expect(sha256(received)).toBe(sha256(PDF));
    for (const [name, value] of Object.entries(HEADERS)) {
      expect(response.headers.get(name), name).toBe(value);
    }
  });
});
