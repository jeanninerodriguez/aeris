"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  startTransition,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { setLocale, setTheme } from "@/i18n/actions";
import type { AppLocale, Theme } from "@/i18n/config";
import type { Role } from "@/lib/access";
import { placeSubmenu } from "@/lib/submenu-position";
import { useLogout } from "@/lib/use-logout";
import { useIsCompact } from "@/lib/use-is-compact";
import { ChevronLeftIcon, ChevronRightIcon, GlobeIcon, LogOutIcon } from "../icons";
import { MenuRow } from "./MenuRow";
import { SectionOptions, THEME_ICONS, type Section } from "./SectionOptions";

// «first» y «last»: extremos del menú principal. «submenu»: la opción activa del submenú. Una
// sección: su fila.
type FocusTarget = "first" | "last" | "submenu" | Section | null;

type View = { section: Section | null; focus: FocusTarget };

// Respiro antes de cambiar o cerrar un submenú por hover: permite cruzar en diagonal otra fila.
const HOVER_DELAY_MS = 150;
const HEADER_LINE = "truncate text-label text-ink-muted";
const ALERT = "px-2 py-1 text-body-sm text-estado-alerta";
const BOX = "max-h-[calc(100dvh-5rem-env(safe-area-inset-top))] overflow-y-auto rounded-lg border border-line bg-surface-raised p-2 shadow-lg";
const ITEMS = '[role="menuitem"], [role="menuitemradio"]';

const itemsOf = (menu: Element) => Array.from(menu.querySelectorAll<HTMLElement>(ITEMS));

type PanelProps = Readonly<{
  id: string;
  name: string;
  tenantName: string | null;
  roles: readonly Role[];
  theme: Theme;
  // Clases de anclaje respecto al botón (distintas en la cabecera y en la barra lateral).
  anchorClassName: string;
  initialFocus: "first" | "last";
  // Cierra el menú y deja el foco en el botón que lo abrió.
  onClose: () => void;
}>;

// Contenido del menú abierto: cabecera, filas y submenús de idioma y tema. En escritorio el submenú
// sale al lado; por debajo de 768 px sustituye al contenido. Solo existe con el menú abierto, así que
// al cerrarlo se olvida su estado.
export function UserMenuPanel({
  id,
  name,
  tenantName,
  roles,
  theme,
  anchorClassName,
  initialFocus,
  onClose,
}: PanelProps) {
  const t = useTranslations("UserMenu");
  const shell = useTranslations("Shell");
  const languageLabel = useTranslations("Header.language")("legend");
  const themeText = useTranslations("Header.theme");
  const locale = useLocale() as AppLocale;
  const compact = useIsCompact();
  const { state: logoutState, logout } = useLogout();
  const [view, setView] = useState<View>({ section: null, focus: initialFocus });
  const [saveFailed, setSaveFailed] = useState(false);

  const submenuId = useId();
  const popupRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<Section, HTMLButtonElement | null>>({ locale: null, theme: null });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { section } = view;
  const replaced = compact && section !== null;
  const sections = {
    locale: { label: languageLabel, value: t(`languages.${locale}`) },
    theme: { label: themeText("legend"), value: themeText(theme) },
  };

  const cancelHover = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);

  function openSection(next: Section) {
    cancelHover();
    setView({ section: next, focus: "submenu" });
  }

  function closeSection() {
    cancelHover();
    setView((current) => ({ section: null, focus: current.section }));
  }

  // Cambio por hover: no mueve el foco, salvo que estuviera en el submenú que desaparece. Entonces va
  // a la fila del nuevo submenú (en otra fila lo cerraría) o, si no hay, a la del que se cierra.
  function showByHover(next: Section | null) {
    const hadFocus = submenuRef.current?.contains(document.activeElement) ?? false;
    setView((current) => {
      if (current.section === next) return current;
      return { section: next, focus: hadFocus ? (next ?? current.section) : null };
    });
  }

  // Solo con ratón: al tocar, el navegador también emite pointerenter y abriría antes del clic.
  function onRowHover(event: PointerEvent, next: Section | null) {
    if (compact || event.pointerType !== "mouse") return;
    cancelHover();
    if (section === null) showByHover(next);
    else if (section !== next) timer.current = setTimeout(() => showByHover(next), HOVER_DELAY_MS);
  }

  // El foco en otra fila del menú principal cierra el submenú que estuviera abierto.
  function onRowFocus(row: Section | null) {
    if (section === null || section === row) return;
    cancelHover();
    setView({ section: null, focus: null });
  }

  function select(selected: Section, value: string) {
    const data = new FormData();
    data.set(selected, value);
    const save = selected === "locale" ? setLocale : setTheme;
    setSaveFailed(false);
    closeSection();
    startTransition(async () => {
      try {
        await save(data);
      } catch {
        setSaveFailed(true);
      }
    });
  }

  // Posición del submenú lateral; se recalcula si cambia el tamaño de la ventana.
  useLayoutEffect(() => {
    if (compact || section === null) return;
    function position() {
      const popup = popupRef.current;
      const submenu = submenuRef.current;
      const row = section && rowRefs.current[section];
      if (!popup || !submenu || !row) return;
      const { width, height } = submenu.getBoundingClientRect();
      const placed = placeSubmenu({
        menu: popup.getBoundingClientRect(),
        rowTop: row.getBoundingClientRect().top,
        submenu: { width, height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
      submenu.dataset.side = placed.side;
      submenu.style.left = `${placed.left}px`;
      submenu.style.top = `${placed.top}px`;
    }
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [compact, section]);

  // Va después de la posición: así nunca se enfoca algo que aún está fuera de sitio.
  useLayoutEffect(() => {
    const { focus } = view;
    if (focus === null) return;
    let target: HTMLElement | null | undefined;
    if (focus === "first" || focus === "last") {
      const items = mainRef.current ? itemsOf(mainRef.current) : [];
      target = focus === "first" ? items[0] : items.at(-1);
    } else if (focus === "submenu") {
      target = submenuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    } else {
      target = rowRefs.current[focus];
    }
    target?.focus({ preventScroll: true });
  }, [view]);

  // Esc cierra primero el submenú y después el menú, esté donde esté el foco.
  useEffect(() => {
    function onEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (section === null) onClose();
      else {
        clearTimeout(timer.current);
        setView({ section: null, focus: section });
      }
    }
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [section, onClose]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Tab sale del menú: el foco vuelve al botón y el navegador sigue desde allí.
    if (event.key === "Tab") {
      onClose();
      return;
    }
    const menu = (event.target as HTMLElement).closest('[role="menu"]');
    if (!menu) return;
    const items = itemsOf(menu);
    const index = items.indexOf(event.target as HTMLElement);
    const moves: Record<string, number> = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[next]?.focus();
    } else if (event.key === "ArrowRight") {
      const row = (event.target as HTMLElement).dataset.section as Section | undefined;
      if (!row) return;
      event.preventDefault();
      openSection(row);
    } else if (event.key === "ArrowLeft" && section !== null) {
      event.preventDefault();
      closeSection();
    }
  }

  function sectionRow(row: Section) {
    const { label, value } = sections[row];
    const Icon = row === "locale" ? GlobeIcon : THEME_ICONS[theme];
    const expanded = section === row;
    return (
      <MenuRow
        ref={(element) => {
          rowRefs.current[row] = element;
        }}
        data-section={row}
        icon={<Icon />}
        aria-label={t("rowValue", { label, value })}
        aria-haspopup="menu"
        aria-expanded={expanded}
        aria-controls={expanded ? submenuId : undefined}
        onClick={() => openSection(row)}
        onPointerEnter={(event) => onRowHover(event, row)}
        onFocus={() => onRowFocus(row)}
      >
        <span>{label}</span>
        <span className="ml-auto truncate text-ink-muted">{value}</span>
        <ChevronRightIcon />
      </MenuRow>
    );
  }

  const initial = name.trim().charAt(0).toUpperCase();
  const roleText = roles.map((role) => t(`roles.${role}`)).join(" / ");

  return (
    <div
      ref={popupRef}
      id={id}
      data-menu-popup
      onKeyDown={onKeyDown}
      className={`absolute z-30 w-60 max-w-[calc(100vw-2rem)] text-body-sm text-ink ${anchorClassName}`}
    >
      <div className={BOX}>
        {replaced ? (
          <div key="section" ref={submenuRef} id={submenuId} role="menu" aria-label={sections[section].label}>
            <MenuRow
              icon={<ChevronLeftIcon />}
              aria-label={t("back", { section: sections[section].label })}
              onClick={closeSection}
            >
              <span className="font-semibold">{sections[section].label}</span>
            </MenuRow>
            <hr className="my-1 border-t border-line" />
            <SectionOptions section={section} theme={theme} onSelect={select} />
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-2 py-1">
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-pill bg-action text-body-sm font-semibold text-on-action"
              >
                {initial}
              </span>
              <div className="min-w-0">
                <p data-user-name title={name} className="truncate text-body-sm font-semibold">{name}</p>
                {roleText && <p title={roleText} className={HEADER_LINE}>{roleText}</p>}
                {tenantName && <p title={tenantName} className={HEADER_LINE}>{tenantName}</p>}
              </div>
            </div>
            <hr className="my-1 border-t border-line" />
            <div key="main" ref={mainRef} role="menu" aria-label={t("label")}>
              {sectionRow("locale")}
              {sectionRow("theme")}
              <hr className="my-1 border-t border-line" />
              <MenuRow
                icon={
                  <span className="inline-flex text-estado-alerta">
                    <LogOutIcon />
                  </span>
                }
                aria-disabled={logoutState === "working"}
                aria-busy={logoutState === "working"}
                onClick={logout}
                onPointerEnter={(event) => onRowHover(event, null)}
                onFocus={() => onRowFocus(null)}
              >
                {logoutState === "working" ? shell("loggingOut") : shell("logout")}
              </MenuRow>
            </div>
            {saveFailed && <p role="alert" className={ALERT}>{t("preferenceFailed")}</p>}
            {(logoutState === "failed" || logoutState === "offline") && (
              <p role="alert" className={ALERT}>
                {shell(logoutState === "offline" ? "logoutOffline" : "logoutFailed")}
              </p>
            )}
          </>
        )}
      </div>
      {!compact && section !== null && (
        // Hermano de la caja con scroll, para que esta no lo recorte.
        <div
          ref={submenuRef}
          data-submenu-popup
          onPointerEnter={cancelHover}
          className={`absolute top-0 left-full w-60 ${BOX}`}
        >
          <div id={submenuId} role="menu" aria-label={sections[section].label}>
            <SectionOptions section={section} theme={theme} onSelect={select} />
          </div>
        </div>
      )}
    </div>
  );
}
