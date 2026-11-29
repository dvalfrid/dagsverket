"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import {
  LayoutDashboard,
  Users,
  MonitorSmartphone,
  SquareStack,
  ListChecks,
  CalendarDays,
  UtensilsCrossed,
  Settings2,
  LogOut,
  ArrowLeft,
  Menu,
  X,
  Check,
  AlertTriangle,
} from "lucide-react";
import { apiFetch, SAVE_EVENT, type SaveEventDetail } from "@/lib/useLiveData";
import { cn } from "../ui";

const NAV: {
  href: string;
  key: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}[] = [
  { href: "/admin", key: "overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/people", key: "people", icon: Users },
  { href: "/admin/calendar", key: "calendar", icon: CalendarDays },
  { href: "/admin/profiles", key: "profiles", icon: SquareStack },
  { href: "/admin/devices", key: "devices", icon: MonitorSmartphone },
  { href: "/admin/chores", key: "chores", icon: ListChecks },
  { href: "/admin/meals", key: "meals", icon: UtensilsCrossed },
  { href: "/admin/settings", key: "settings", icon: Settings2 },
];

const linkClass =
  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors text-text-muted hover:bg-surface-hover hover:text-text";

export function AdminShell({ children }: { children: ReactNode }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the phone menu whenever a page is chosen.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMenuOpen(false);
  }

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname.endsWith(href) : pathname.includes(href);
  const current = NAV.find((n) => isActive(n.href, n.exact));

  async function logout() {
    await apiFetch("/api/admin/session", { method: "DELETE" });
    router.refresh();
  }

  const nav = (
    <>
      <nav className="flex flex-1 flex-col gap-0.5">
        {NAV.map(({ href, key, icon: Icon, exact }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href, exact) ? "page" : undefined}
            className={cn(
              linkClass,
              isActive(href, exact) && "bg-accent-soft text-accent hover:bg-accent-soft",
            )}
          >
            <Icon size={18} />
            {t(`nav.${key}`)}
          </Link>
        ))}
      </nav>
      <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
        <Link href="/" className={linkClass}>
          <ArrowLeft size={18} />
          {t("backToDashboard")}
        </Link>
        <button onClick={logout} className={linkClass}>
          <LogOut size={18} />
          {t("login.logout")}
        </button>
      </div>
    </>
  );

  return (
    <div data-theme="dark" className="min-h-screen bg-bg text-text md:flex">
      {/* Phone / narrow: a top bar with a menu button. */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-text-subtle">Dagsverket · {t("title")}</p>
            <p className="truncate text-sm font-semibold">
              {current ? t(`nav.${current.key}`) : t("title")}
            </p>
          </div>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label={t("menu")}
            className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
            {t("menu")}
          </button>
        </div>
        {menuOpen ? <div className="flex flex-col border-t border-border p-3">{nav}</div> : null}
      </header>

      {/* Wide: a fixed sidebar. */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-surface/50 p-3 md:flex">
        <div className="px-3 py-3">
          <p className="text-sm font-semibold">Dagsverket</p>
          <p className="text-xs text-text-subtle">{t("title")}</p>
        </div>
        {nav}
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:p-8">
        <div className="mx-auto max-w-3xl">{children}</div>
      </main>

      <SaveToast />
    </div>
  );
}

/** "Saved" after every change, or what went wrong — so nobody wonders if it stuck. */
function SaveToast() {
  const t = useTranslations("admin");
  const [state, setState] = useState<{ ok: boolean; message?: string; at: number } | null>(null);

  useEffect(() => {
    const onSave = (e: Event) => {
      const { url, ok, message } = (e as CustomEvent<SaveEventDetail>).detail;
      if (url.startsWith("/api/admin/session")) return; // signing out isn't a change
      setState({ ok, message, at: Date.now() });
    };
    window.addEventListener(SAVE_EVENT, onSave);
    return () => window.removeEventListener(SAVE_EVENT, onSave);
  }, []);

  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(null), state.ok ? 1800 : 6000);
    return () => clearTimeout(timer);
  }, [state]);

  if (!state) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm shadow-lg",
        state.ok
          ? "border-success/40 bg-surface text-success"
          : "border-danger/40 bg-surface text-danger",
      )}
    >
      {state.ok ? <Check size={16} /> : <AlertTriangle size={16} />}
      {state.ok ? t("saved") : t("saveFailed", { message: state.message ?? "" })}
    </div>
  );
}
