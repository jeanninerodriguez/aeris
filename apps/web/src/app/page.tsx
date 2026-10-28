import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";

// TODO(T08): estos textos en español son provisionales; se sustituyen por los catálogos es / en
// con next-intl antes de cerrar T08.
export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold md:text-4xl">Base de la web</h1>
      <p className="mt-2 text-body-sm text-ink-muted">
        Página provisional de desarrollo para comprobar tipografías, tokens y tema.
      </p>

      <section className="mt-8 rounded-lg border border-line bg-surface-raised p-4 md:p-6">
        <h2 className="font-heading text-xl font-semibold">Tipografías</h2>
        <p className="mt-3 font-heading text-lg font-semibold">Títulos en Montserrat 600</p>
        <p className="font-heading text-lg font-bold">Títulos en Montserrat 700</p>
        <p className="mt-3 text-body">Texto en Inter 400</p>
        <p className="text-body font-semibold">Texto en Inter 600</p>
        <p className="text-body font-bold">Texto en Inter 700</p>
        <p className="text-body-sm">Texto pequeño, 14 px</p>
        <p className="text-caption text-ink-muted">Apoyo, 12 px</p>
      </section>

      <section className="mt-6 rounded-lg border border-line bg-surface-raised p-4 md:p-6">
        <h2 className="font-heading text-xl font-semibold">Componentes de muestra</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <StatusBadge tone="ok">Correcto</StatusBadge>
          <StatusBadge tone="aviso">Aviso</StatusBadge>
          <StatusBadge tone="alerta">Alerta</StatusBadge>
          <StatusBadge tone="info">Información</StatusBadge>
          <StatusBadge tone="neutro">Neutro</StatusBadge>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button>Botón principal</Button>
          <a href="#" className="touch-target inline-flex items-center text-link underline">
            Enlace de muestra
          </a>
        </div>
      </section>
    </main>
  );
}
