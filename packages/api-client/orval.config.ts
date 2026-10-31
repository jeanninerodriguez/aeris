import { defineConfig } from "orval";

const input = "./openapi.json";

// Todo lo de src/generated se regenera con `pnpm generate`: no se edita a mano.
export default defineConfig({
  // Tipos y funciones fetch simples (llamables desde un Server Component).
  fetch: {
    input,
    output: {
      client: "fetch",
      mode: "tags-split",
      target: "src/generated/fetch",
      schemas: "src/generated/model",
      // API_URL es solo de servidor (sin NEXT_PUBLIC_): estas funciones se llaman desde Server Components.
      baseUrl: { runtime: "process.env.API_URL" },
      clean: true,
    },
  },
  // Esquemas Zod.
  zod: {
    input,
    output: {
      client: "zod",
      mode: "tags-split",
      target: "src/generated/zod",
      fileExtension: ".zod.ts",
      clean: true,
    },
  },
  // Hooks de TanStack Query (solo se generan; el uso llega en E1).
  query: {
    input,
    output: {
      client: "react-query",
      httpClient: "fetch",
      mode: "tags-split",
      target: "src/generated/query",
      schemas: "src/generated/model",
      clean: true,
    },
  },
});
