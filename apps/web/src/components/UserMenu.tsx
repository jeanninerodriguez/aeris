"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Theme } from "@/i18n/config";
import type { Role } from "@/lib/access";
import { UserMenuPanel } from "./user-menu/UserMenuPanel";

type UserMenuProps = {
  name: string;
  tenantName: string | null;
  roles: readonly Role[];
  // Preferencia de tema guardada (la lee el servidor). El idioma sale de next-intl.
  theme: Theme;
  // «header»: botón redondo (cabeceras). «sidebar»: fila con avatar, nombre y rol, al pie del menú
  // lateral (oscuro en los dos temas); el menú se abre hacia arriba.
  variant?: "header" | "sidebar";
};

// Botón de usuario (44 px) que abre el menú. Patrón de botón de menú: aria-haspopup y aria-expanded;
// Enter, Espacio o las flechas lo abren; Esc y Tab lo cierran, igual que un clic fuera.
export function UserMenu({ name, tenantName, roles, theme, variant = "header" }: Readonly<UserMenuProps>) {
  const t = useTranslations("UserMenu");
  // null: cerrado. El valor indica qué fila recibe el foco al abrir.
  const [open, setOpen] = useState<"first" | "last" | null>(null);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isOpen = open !== null;

  const close = useCallback(() => {
    buttonRef.current?.focus();
    setOpen(null);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen]);

  function onButtonKeyDown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setOpen(event.key === "ArrowDown" ? "first" : "last");
  }

  const initial = name.trim().charAt(0).toUpperCase();
  const roleText = roles.map((role) => t(`roles.${role}`)).join(" / ");
  const sidebar = variant === "sidebar";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={t("open", { name })}
        onClick={() => setOpen((value) => (value === null ? "first" : null))}
        onKeyDown={onButtonKeyDown}
        className={
          sidebar
            ? "touch-target flex w-full items-center gap-3 rounded-md px-2 py-1 text-left text-hielo hover:bg-hielo/10 focus-visible:outline-cian-claro"
            : "touch-target inline-flex items-center justify-center rounded-pill bg-action text-body-sm font-semibold text-on-action"
        }
      >
        {sidebar ? (
          <>
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-pill bg-cian-claro text-body-sm font-semibold text-carbon"
            >
              {initial}
            </span>
            <span aria-hidden="true" className="hidden min-w-0 lg:block">
              <span className="block truncate text-body-sm font-semibold text-hielo">{name}</span>
              <span className="block truncate text-label text-hielo/80">{roleText}</span>
            </span>
          </>
        ) : (
          <span aria-hidden="true">{initial}</span>
        )}
      </button>
      {open !== null && (
        <UserMenuPanel
          id={panelId}
          name={name}
          tenantName={tenantName}
          roles={roles}
          theme={theme}
          anchorClassName={sidebar ? "bottom-full left-2 mb-2" : "top-full right-0 mt-2"}
          initialFocus={open}
          onClose={close}
        />
      )}
    </div>
  );
}
