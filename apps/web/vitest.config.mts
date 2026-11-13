import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests de componentes y pantallas (jsdom + Testing Library + MSW). Los tests de lógica pura siguen
// en `test/*.test.mjs` con `node --test`; los dos conjuntos no se solapan (extensiones distintas).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "jsdom",
    include: ["test/ui/**/*.test.{ts,tsx}"],
    setupFiles: ["test/ui/setup.ts"],
    restoreMocks: true,
  },
});
