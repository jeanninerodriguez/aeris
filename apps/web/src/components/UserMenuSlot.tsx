import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { UserMenu } from "./UserMenu";

// Menú de usuario con los selectores de idioma y tema (componentes de servidor) dentro.
type Props = Readonly<{
  name: string;
  tenantName: string | null;
  roles: readonly ("admin" | "manager" | "technician")[];
  variant?: "header" | "sidebar";
}>;

export function UserMenuSlot({ name, tenantName, roles, variant }: Props) {
  return (
    <UserMenu name={name} tenantName={tenantName} roles={roles} variant={variant}>
      <LocaleSwitcher />
      <ThemeSwitcher />
    </UserMenu>
  );
}
