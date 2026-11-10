import { requireArea } from "@/lib/session";

export default async function ManagerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireArea("manager");
  return children;
}
