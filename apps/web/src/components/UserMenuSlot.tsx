import { useTranslations } from "next-intl";
import { LocaleSwitch } from "./LocaleSwitch";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { UserMenu } from "./UserMenu";

// Menú de usuario con las preferencias de idioma y tema (componentes de servidor) dentro: una fila
// para cada una. El idioma usa el interruptor ES · EN del login.
type Props = Readonly<{
  name: string;
  tenantName: string | null;
  roles: readonly ("admin" | "manager" | "technician")[];
  variant?: "header" | "sidebar";
}>;

export function UserMenuSlot({ name, tenantName, roles, variant }: Props) {
  const t = useTranslations("Header.language");
  return (
    <UserMenu name={name} tenantName={tenantName} roles={roles} variant={variant}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink-muted">{t("legend")}</span>
        {/* El margen compensa el relleno del interruptor: queda alineado con el borde derecho. */}
        <div className="-mr-2">
          <LocaleSwitch />
        </div>
      </div>
      <ThemeSwitcher />
    </UserMenu>
  );
}
