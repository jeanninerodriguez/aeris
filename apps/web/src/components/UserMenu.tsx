"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "./LogoutButton";

type UserMenuProps = {
  name: string;
  tenantName: string | null;
  // Controles de preferencias (idioma y tema), pasados desde el servidor.
  children: ReactNode;
};

// Botón de usuario (44 px) que abre un panel con nombre, empresa, preferencias y «Cerrar sesión».
// Patrón de desplegable: aria-expanded, Esc cierra y devuelve el foco, clic fuera cierra.
export function UserMenu({ name, tenantName, children }: Readonly<UserMenuProps>) {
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

  return (
    <div ref={rootRef} className="relative">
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
          className="absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] space-y-4 rounded-lg border border-line bg-surface-raised p-4 shadow-lg"
        >
          <div>
            <p className="font-semibold break-words">{name}</p>
            {tenantName && <p className="text-body-sm text-ink-muted break-words">{tenantName}</p>}
          </div>
          {children}
          <LogoutButton />
        </div>
      )}
    </div>
  );
}
