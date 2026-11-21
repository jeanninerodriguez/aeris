import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { UserMenu } from "./UserMenu";

// Menú de usuario con los selectores de idioma y tema (componentes de servidor) dentro.
type Props = Readonly<{
  name: string;
  tenantName: string | null;
  roles: readonly ("admin" | "manager" | "technician")[];
}>;

export function UserMenuSlot({ name, tenantName, roles }: Props) {
  return (
    <UserMenu name={name} tenantName={tenantName} roles={roles}>
      <LocaleSwitcher />
      <ThemeSwitcher />
    </UserMenu>
  );
}
