import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { UserMenu } from "./UserMenu";

// Menú de usuario con los selectores de idioma y tema (componentes de servidor) dentro.
export function UserMenuSlot({ name, tenantName }: Readonly<{ name: string; tenantName: string | null }>) {
  return (
    <UserMenu name={name} tenantName={tenantName}>
      <LocaleSwitcher />
      <ThemeSwitcher />
    </UserMenu>
  );
}
