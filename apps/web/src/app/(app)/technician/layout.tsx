import { requireArea } from "@/lib/session";

export default async function TechnicianLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireArea("technician");
  return children;
}
