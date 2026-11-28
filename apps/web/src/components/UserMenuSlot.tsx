import { getCurrentTheme } from "@/i18n/theme";
import type { Role } from "@/lib/access";
import { UserMenu } from "./UserMenu";

// Hueco de servidor del menú de usuario: lee la preferencia de tema guardada y se la pasa al menú.
type Props = Readonly<{
  name: string;
  tenantName: string | null;
  roles: readonly Role[];
  variant?: "header" | "sidebar";
}>;

export async function UserMenuSlot({ name, tenantName, roles, variant }: Props) {
  const theme = await getCurrentTheme();
  return (
    <UserMenu name={name} tenantName={tenantName} roles={roles} variant={variant} theme={theme} />
  );
}
