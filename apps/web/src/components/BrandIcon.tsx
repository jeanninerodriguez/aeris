import Image from "next/image";
import iconDark from "@aeris/tokens/assets/Aeris_icono_D_oscuro.svg";
import iconLight from "@aeris/tokens/assets/Aeris_icono_C_claro.svg";

// Los SVG oficiales se importan desde packages/tokens/assets (sin copiarlos a apps/ ni editarlos).
// Next los publica desde su carpeta de compilación. En los tests el import es una URL (string).
type Asset = string | { src: string };
const srcOf = (asset: Asset): string => (typeof asset === "string" ? asset : asset.src);

// Icono C sobre fondo claro y D sobre oscuro, de 32 px. Decorativo: el nombre de la empresa va al
// lado. Qué icono se ve lo decide el CSS (globals.css) con data-theme o con el tema del sistema.
export function BrandIcon({ size = 32 }: Readonly<{ size?: number }>) {
  return (
    <>
      <Image
        src={srcOf(iconLight as Asset)}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="brand-icon-light shrink-0"
      />
      <Image
        src={srcOf(iconDark as Asset)}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="brand-icon-dark shrink-0"
      />
    </>
  );
}
