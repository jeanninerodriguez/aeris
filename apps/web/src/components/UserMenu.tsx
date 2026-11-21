"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "./LogoutButton";

type UserMenuProps = {
  name: string;
  tenantName: string | null;
  roles: readonly ("admin" | "manager" | "technician")[];
  // Controles de preferencias (idioma y tema), pasados desde el servidor.
  children: ReactNode;
};

// Botón de usuario (44 px) que abre un panel con nombre, empresa, preferencias y «Cerrar sesión».
// Patrón de desplegable: aria-expanded, Esc cierra y devuelve el foco, clic fuera cierra.
export function UserMenu({ name, tenantName, roles, children }: Readonly<UserMenuProps>) {
  const t = useTranslations("UserMenu");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const initial = name.trim().charAt(0).toUpperCase();
  const roleText = roles.map((role) => t(`roles.${role}`)).join(" / ");
  const subtitle = [roleText, tenantName].filter(Boolean).join(" · ");

  return (
    <div ref={rootRef} className="md:relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t("open", { name })}
        onClick={() => setOpen((value) => !value)}
        className="touch-target inline-flex items-center justify-center rounded-pill bg-action text-body-sm font-semibold text-on-action"
      >
        <span aria-hidden="true">{initial}</span>
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={t("label")}
          className="absolute inset-x-4 z-30 mt-2 flex max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-lg border border-line bg-surface-raised p-4 shadow-lg md:inset-x-auto md:right-0 md:top-full md:w-80"
        >
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-pill bg-action text-body font-semibold text-on-action"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <p className="text-body font-semibold break-words">{name}</p>
              {subtitle && <p className="text-body-sm text-ink-muted break-words">{subtitle}</p>}
            </div>
          </div>
          <hr className="border-t border-line" />
          <div className="flex flex-col gap-3">{children}</div>
          <hr className="border-t border-line" />
          <LogoutButton />
        </div>
      )}
    </div>
  );
}
