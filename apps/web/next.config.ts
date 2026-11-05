import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@aeris/api-client"],
  // Imagen de Docker (apps/web/Dockerfile): servidor autónomo. La raíz del monorepo permite que el
  // trazado incluya los paquetes del workspace (@aeris/tokens, @aeris/api-client).
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
};

export default withNextIntl(nextConfig);
