import Link from "next/link";
import { PlusIcon } from "@/components/icons";

type Props = Readonly<{ href: string; label: string }>;

// Botón «+» de alta en las listas. En móvil solo se ve el «+» (44 px). Desde 768 px el texto se
// despliega al pasar el ratón o al llegar con el teclado. El nombre accesible no depende de eso.
// La columna de 0fr a 1fr permite animar hasta el ancho real del texto, sea cual sea el idioma.
export function AddButtonLink({ href, label }: Props) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="group touch-target inline-flex h-11 shrink-0 items-center self-start rounded-md bg-action text-body font-semibold text-on-action sm:self-auto"
    >
      <span data-plus className="inline-flex size-11 items-center justify-center">
        <PlusIcon />
      </span>
      <span
        data-reveal
        aria-hidden="true"
        className="grid grid-cols-[0fr] md:group-hover:grid-cols-[1fr] md:group-focus-visible:grid-cols-[1fr] motion-safe:transition-[grid-template-columns] motion-safe:duration-200"
      >
        {/* El relleno va dentro: en la celda de la rejilla impediría plegarla del todo. */}
        <span className="min-w-0 overflow-hidden whitespace-nowrap">
          <span className="block pr-4">{label}</span>
        </span>
      </span>
    </Link>
  );
}
