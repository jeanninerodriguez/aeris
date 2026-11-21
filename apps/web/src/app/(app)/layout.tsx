import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Capa autenticada mínima: la sesión se resuelve en el servidor antes de pintar nada. La cabecera de
// cada área vive en su propio layout (técnico: TechnicianHeader; panel: AreaBar).
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireSession();
  return children;
}
