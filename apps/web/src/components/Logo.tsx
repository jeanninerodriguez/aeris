// PLACEHOLDER del logo A horizontal (Manual de marca v1.3, sección 2).
// El SVG oficial solo existe en prototypes/pdf-weasyprint/assets/logo-a.svg y contiene el naranja
// del logo, que el test de packages/tokens prohíbe en apps/ y packages/. Mientras la fundadora decide
// dónde vive el activo, se usa este texto en Montserrat. No es el logo ni lo imita: al sustituirlo
// basta con cambiar este componente (incluida la versión negativa para el tema oscuro).
export function Logo({ label, className = "" }: { label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} className={`inline-flex items-baseline gap-2 ${className}`}>
      <span aria-hidden="true" className="font-heading text-3xl font-bold text-ink">
        Aeris
      </span>
      <span aria-hidden="true" className="font-heading text-body font-semibold text-link">
        HVAC
      </span>
    </span>
  );
}
