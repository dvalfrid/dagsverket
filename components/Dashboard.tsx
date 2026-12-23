"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/i18n/navigation";
import { ChevronLeft, ChevronRight, Settings, WifiOff } from "lucide-react";
import { useLiveData } from "@/lib/useLiveData";
import { isoWeek, todayKey } from "@/lib/dates";
import { dayRelation } from "@/lib/format";
import { WeekNavProvider, useWeekNav } from "@/lib/weekNav";
import type { WidgetConfig } from "@/lib/widgets";
import { DashboardGrid } from "./DashboardGrid";
import { cn } from "./ui";

export interface DashboardProfile {
  id: string;
  name: string;
  type: "admin" | "family" | "child";
  locale: string | null;
  theme: "dark" | "light";
  person: { id: string; name: string; color: string; avatarEmoji: string } | null;
  widgets: WidgetConfig[];
}

export interface DashboardData {
  device: { id: string; name: string };
  profile: DashboardProfile;
}

type DeviceMe =
  | { paired: false; pairingCode: string }
  | { paired: true; device: DashboardData["device"]; profile: DashboardProfile };

const LOST_CONTACT_MS = 2 * 60 * 1000;
const RETRY_MS = 30_000;

/**
 * The device poll, plus when the server was last reached once the poll has been
 * failing for LOST_CONTACT_MS (null until then).
 */
function useDevicePoll(initial: DashboardData) {
  const lastContact = useRef(0);
  const [lostSince, setLostSince] = useState<Date | null>(null);

  const { data, error } = useLiveData<DeviceMe>("/api/device/me", {
    fallbackData: { paired: true, ...initial },
    // SWR stops polling while the browser is offline, so lost wifi would never
    // surface as an error.
    refreshWhenOffline: true,
    // SWR's backoff grows to about half an hour; retry steadily so the banner
    // goes away soon after the server is back.
    onErrorRetry: (_error, _key, _config, revalidate, opts) => {
      setTimeout(() => revalidate(opts), RETRY_MS);
    },
    onSuccess: () => {
      lastContact.current = Date.now();
    },
  });
  const failing = Boolean(error);

  // The server just rendered this page, so loading it counts as contact.
  useEffect(() => {
    lastContact.current = Date.now();
  }, []);

  useEffect(() => {
    if (!failing) return;
    const timer = setTimeout(() => setLostSince(new Date(lastContact.current)), LOST_CONTACT_MS);
    return () => {
      clearTimeout(timer);
      setLostSince(null);
    };
  }, [failing]);

  return { data, lostSince };
}

export function Dashboard({ initial }: { initial: DashboardData }) {
  const t = useTranslations("dashboard");
  const f = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const { data, lostSince } = useDevicePoll(initial);

  const paired = data?.paired !== false;
  const profile = paired && data?.paired ? data.profile : initial.profile;

  // The admin un-paired this device — bounce to the pairing screen.
  useEffect(() => {
    if (data && data.paired === false) router.replace("/pair");
  }, [data, router]);

  // Follow the profile's language preference.
  useEffect(() => {
    if (profile.locale && profile.locale !== locale) {
      router.replace(pathname, { locale: profile.locale });
    }
  }, [profile.locale, locale, pathname, router]);

  const showAdminLink = profile.type !== "child";
  // Week arrows only make sense when something on screen shows a whole week.
  const hasWeekView = profile.widgets.some(
    (w) => (w.type === "calendar" || w.type === "chores") && w.options.view === "week",
  );
  // Day mode only changes calendar timetables, so only they get the Day/Week toggle.
  const calendarGrids = profile.widgets.filter(
    (w) => w.type === "calendar" && (w.options.view === "week" || w.options.view === "day"),
  );
  const canSwitchMode = calendarGrids.length > 0;
  const initialMode = calendarGrids[0]?.options.view === "day" ? "day" : "week";

  return (
    <WeekNavProvider initialMode={initialMode}>
      <div data-theme={profile.theme} className="flex min-h-screen flex-col bg-bg text-text">
        {lostSince ? (
          <div
            role="status"
            className="flex items-center justify-center gap-3 bg-warning px-6 py-3 text-lg font-semibold text-black"
          >
            <WifiOff size={24} className="shrink-0" aria-hidden />
            {t("lostContact", {
              time: f.dateTime(lostSince, { hour: "2-digit", minute: "2-digit", hour12: false }),
            })}
          </div>
        ) : null}
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-6 pt-5 pb-3 sm:px-8">
          <div className="flex items-center gap-3">
            {profile.person ? (
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full text-lg"
                style={{ backgroundColor: `${profile.person.color}22` }}
              >
                {profile.person.avatarEmoji}
              </span>
            ) : null}
            <div className="leading-tight">
              <p className="text-sm font-semibold">{profile.name}</p>
              <p className="text-xs text-text-subtle">Dagsverket</p>
            </div>
          </div>

          {hasWeekView || canSwitchMode ? <DateSwitcher canSwitchMode={canSwitchMode} /> : <div />}

          <div className="flex items-center justify-end gap-3 text-text-subtle">
            {showAdminLink ? (
              <Link
                href="/admin"
                className="rounded-lg p-2 transition-colors hover:bg-surface-hover hover:text-text"
                aria-label={t("openAdmin")}
              >
                <Settings size={18} />
              </Link>
            ) : null}
          </div>
        </header>

        <main className="min-h-0 flex-1 px-4 pb-6 sm:px-8">
          <DashboardGrid widgets={profile.widgets} profile={profile} />
        </main>
      </div>
    </WeekNavProvider>
  );
}

function DateSwitcher({ canSwitchMode }: { canSwitchMode: boolean }) {
  const t = useTranslations("dashboard");
  const tc = useTranslations("common");
  const f = useFormatter();
  const { mode, setMode, day, from, isCurrent, prev, next, reset } = useWeekNav();
  const isDay = mode === "day";
  const arrow =
    "rounded-lg p-2 text-text-subtle transition-colors hover:bg-surface-hover hover:text-text";
  const segment = (active: boolean) =>
    cn(
      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
      active ? "bg-surface-hover text-text" : "text-text-subtle hover:text-text",
    );

  const rel = dayRelation(day, todayKey());
  const label = !isDay
    ? tc("week", { n: isoWeek(from) })
    : rel !== "other"
      ? tc(rel)
      : f.dateTime(new Date(`${day}T12:00:00`), {
          weekday: "short",
          day: "numeric",
          month: "short",
        });

  return (
    // The "back to today" button sits outside the flow so the arrows never move
    // under a finger tapping through days or weeks.
    <div className="relative flex items-center gap-1">
      {canSwitchMode ? (
        <div className="mr-2 flex rounded-lg border border-border p-0.5">
          <button onClick={() => setMode("day")} className={segment(isDay)}>
            {t("modeDay")}
          </button>
          <button onClick={() => setMode("week")} className={segment(!isDay)}>
            {t("modeWeek")}
          </button>
        </div>
      ) : null}
      <button onClick={prev} className={arrow} aria-label={t(isDay ? "prevDay" : "prevWeek")}>
        <ChevronLeft size={20} />
      </button>
      <span className="w-28 text-center text-sm font-semibold tabular-nums">{label}</span>
      <button onClick={next} className={arrow} aria-label={t(isDay ? "nextDay" : "nextWeek")}>
        <ChevronRight size={20} />
      </button>
      {!isCurrent ? (
        <button
          onClick={reset}
          className="absolute left-full ml-1 rounded-lg px-2.5 py-1 whitespace-nowrap text-xs font-medium text-accent transition-colors hover:bg-surface-hover"
        >
          {isDay ? tc("today") : t("thisWeek")}
        </button>
      ) : null}
    </div>
  );
}
