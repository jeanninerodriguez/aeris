import { TechnicianNav } from "@/components/technician/TechnicianNav";
import { requireArea } from "@/lib/session";

export default async function TechnicianLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireArea("technician");
  return (
    <>
      {/* Margen inferior para que la barra fija no tape el final del contenido. */}
      <main className="mx-auto max-w-3xl px-4 pt-6 pb-28 md:px-8">{children}</main>
      <TechnicianNav />
    </>
  );
}
