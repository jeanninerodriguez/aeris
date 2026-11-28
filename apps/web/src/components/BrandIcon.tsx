import Image from "next/image";
import iconDark from "@aeris/tokens/assets/Aeris_icono_D_oscuro.svg";
import iconLight from "@aeris/tokens/assets/Aeris_icono_C_claro.svg";
import logoLight from "@aeris/tokens/assets/Aeris_logo_A_horizontal.svg";
import logoDark from "@aeris/tokens/assets/Aeris_logo_B_horizontal_oscuro.svg";

// Los SVG oficiales se importan desde packages/tokens/assets (sin copiarlos a apps/ ni editarlos).
// Next los publica desde su carpeta de compilación. En los tests el import es una URL (string).
type Asset = string | { src: string };
const srcOf = (asset: Asset): string => (typeof asset === "string" ? asset : asset.src);

// Icono de 32 px. «auto»: C sobre fondo claro y D sobre oscuro; qué icono se ve lo decide el CSS
// (globals.css) con data-theme o con el tema del sistema. «dark»: siempre D (sobre fondos carbon
// fijos, como el menú lateral). Decorativo: el nombre de la empresa va al lado.
export function BrandIcon({ size = 32, variant = "auto" }: Readonly<{ size?: number; variant?: "auto" | "dark" }>) {
  return (
    <>
      {variant === "auto" && (
        <Image
          src={srcOf(iconLight as Asset)}
          alt=""
          width={size}
          height={size}
          unoptimized
          className="brand-icon-light shrink-0"
        />
      )}
      <Image
        src={srcOf(iconDark as Asset)}
        alt=""
        width={size}
        height={size}
        unoptimized
        className={`${variant === "auto" ? "brand-icon-dark " : ""}shrink-0`}
      />
    </>
  );
}

// Logo B horizontal (fondo oscuro). Proporción del SVG oficial: 1697 × 666.
export function BrandLogoDark({ width = 168, label, className = "" }: Readonly<{ width?: number; label: string; className?: string }>) {
  return (
    <Image
      src={srcOf(logoDark as Asset)}
      alt={label}
      width={width}
      height={Math.round((width * 666) / 1697)}
      unoptimized
      className={className}
    />
  );
}

// Logo horizontal del login: A sobre fondo claro (hielo) y B sobre fondo oscuro (carbon), según el
// tema (globals.css). Va dentro de la tarjeta del login; el SVG B lleva un fondo carbon incrustado, por
// eso en oscuro la tarjeta es carbon (.login-card en globals.css). Proporción 1697 × 666.
// Área de seguridad = altura de «HVAC» (152 unidades de 1697 de ancho), como padding proporcional.
export function BrandLogo({ width = 160, label }: Readonly<{ width?: number; label: string }>) {
  const height = Math.round((width * 666) / 1697);
  const safeArea = Math.round((width * 152) / 1697);
  return (
    <div className="flex justify-center" style={{ padding: `${safeArea}px` }}>
      <Image src={srcOf(logoLight as Asset)} alt={label} width={width} height={height} unoptimized className="brand-logo-light" />
      <Image src={srcOf(logoDark as Asset)} alt={label} width={width} height={height} unoptimized className="brand-logo-dark" />
    </div>
  );
}
