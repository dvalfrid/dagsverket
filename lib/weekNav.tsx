"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { addDays, daysBetween, todayKey, weekStart } from "./dates";

export type NavMode = "day" | "week";

/** Monday of the week `offset` weeks away from the week containing `today`. */
export function shiftedWeekStart(today: string, offset: number): string {
  return weekStart(addDays(today, offset * 7));
}

// A wall screen left on another day or week would quietly show stale data, so
// it drifts back to today after this long without a touch.
const IDLE_RESET_MS = 2 * 60 * 1000;

interface DateNav {
  mode: NavMode;
  setMode: (mode: NavMode) => void;
  /** The day being shown ("YYYY-MM-DD"); in week mode, any day of that week. */
  day: string;
  /** Monday ("YYYY-MM-DD") of the week containing `day`. */
  from: string;
  /** Whether the shown day (day mode) or week (week mode) contains today. */
  isCurrent: boolean;
  prev: () => void;
  next: () => void;
  reset: () => void;
  /** Switch to day mode on `day` ("YYYY-MM-DD"); a no-op outside a provider. */
  showDay: (day: string) => void;
}

const DateNavContext = createContext<DateNav | null>(null);

export function WeekNavProvider({
  initialMode = "week",
  children,
}: {
  initialMode?: NavMode;
  children: React.ReactNode;
}) {
  const [mode, setMode] = useState<NavMode>(initialMode);
  // Days away from today, so the view follows midnight instead of freezing a date.
  const [offset, setOffset] = useState(0);

  const today = todayKey();
  const day = addDays(today, offset);
  const from = weekStart(day);
  const isCurrent = mode === "day" ? offset === 0 : from === weekStart(today);

  const step = useCallback(
    (dir: -1 | 1) => setOffset((o) => o + dir * (mode === "day" ? 1 : 7)),
    [mode],
  );
  const prev = useCallback(() => step(-1), [step]);
  const next = useCallback(() => step(1), [step]);
  const reset = useCallback(() => setOffset(0), []);
  const showDay = useCallback((target: string) => {
    setOffset(daysBetween(todayKey(), target));
    setMode("day");
  }, []);

  useEffect(() => {
    if (offset === 0) return;
    let timer = setTimeout(reset, IDLE_RESET_MS);
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(reset, IDLE_RESET_MS);
    };
    window.addEventListener("pointerdown", touch);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", touch);
    };
  }, [offset, reset]);

  const value = useMemo(
    () => ({ mode, setMode, day, from, isCurrent, prev, next, reset, showDay }),
    [mode, day, from, isCurrent, prev, next, reset, showDay],
  );
  return <DateNavContext.Provider value={value}>{children}</DateNavContext.Provider>;
}

/** The day/week the dashboard is showing; this week outside a provider. */
export function useWeekNav(): DateNav {
  const ctx = useContext(DateNavContext);
  if (ctx) return ctx;
  const today = todayKey();
  const noop = () => {};
  return {
    mode: "week",
    setMode: noop,
    day: today,
    from: weekStart(today),
    isCurrent: true,
    prev: noop,
    next: noop,
    reset: noop,
    showDay: noop,
  };
}
