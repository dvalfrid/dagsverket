"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useLiveData } from "@/lib/useLiveData";
import { keyToDate, todayKey, weekDays } from "@/lib/dates";
import { useWeekNav } from "@/lib/weekNav";
import { weekdayMessageKey, hexToRgba } from "@/lib/format";
import { cn } from "../ui";
import { localDayKey } from "./util";
import { EventDetail, type CalEvent } from "./EventDetail";
import type { CalendarFeeds, Feed } from "./feeds";
import { layoutDay, type Placed } from "@/lib/calendarLayout";

// Floor for one hour's height. The grid grows past this to fill the widget,
// and only falls back to scrolling when the widget is too short to fit.
const MIN_HOUR_PX = 40;
// Half-line breathing room top and bottom so the first/last hour labels
// (translated onto the grid edge) don't spill out and create a stub scroll.
const LABEL_PAD = 8;
const GUTTER = "3rem";

const minutesLocal = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One grid column: a day, or in day view one feed (person) on that day. */
interface Column {
  key: string;
  day: string;
  feed?: Feed;
}

export function CalendarWeek({
  feeds,
  feedIds,
  hourStart = 8,
  hourEnd = 20,
}: {
  feeds: CalendarFeeds;
  feedIds?: string[];
  hourStart?: number;
  hourEnd?: number;
}) {
  const t = useTranslations("widget.calendar");
  const tw = useTranslations("weekday");
  const f = useFormatter();
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const { available, hidden, isVisible } = feeds;

  // Stretch the time grid to fill whatever height the widget gives us.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportH, setViewportH] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setViewportH(entry.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Day mode shows a single wide column; the grid below works for any count.
  const { mode, day, from, showDay } = useWeekNav();
  const days = mode === "day" ? [day] : weekDays(from);
  const to = days[days.length - 1];

  // Day view splits into one column per visible feed — in practice one per
  // person — so everyone's day sits side by side. A single feed stays one column.
  const visibleFeeds = available.filter((fd) => isVisible(fd.id));
  const columns: Column[] =
    mode === "day" && visibleFeeds.length > 1
      ? visibleFeeds.map((fd) => ({ key: fd.id, day, feed: fd }))
      : days.map((d) => ({ key: d, day: d }));

  const { data } = useLiveData<{ events: CalEvent[]; range: { today: string } }>(
    `/api/calendar/events?from=${from}&to=${to}`,
  );

  const today = data?.range.today ?? todayKey();
  const winStart = hourStart * 60;
  const winEnd = hourEnd * 60;
  const rows = hourEnd - hourStart;
  // Fill the measured viewport (minus label padding). Floor to whole pixels so
  // rounding never pushes the grid a hair past the container.
  const hourPx = Math.max(MIN_HOUR_PX, Math.floor((viewportH - LABEL_PAD * 2) / rows));
  const gridHeight = rows * hourPx;
  const hours = Array.from({ length: rows + 1 }, (_, i) => hourStart + i);
  // Stable dependency for the memo below: the columns array is rebuilt each render.
  const columnsKey = columns.map((c) => `${c.key}@${c.day}`).join();
  const cols = `${GUTTER} repeat(${columns.length}, minmax(0, 1fr))`;

  const { timedByDay, chipsByDay } = useMemo(() => {
    const events = (data?.events ?? []).filter((e) => isVisible(e.feedId));
    const timedByDay: Placed<CalEvent>[][] = [];
    const chipsByDay: CalEvent[][] = [];

    for (const { day: dayKey, feed } of columns) {
      const chips: CalEvent[] = [];
      const timed: CalEvent[] = [];
      for (const e of events) {
        if (feed && e.feedId !== feed.id) continue;
        if (e.allDay) {
          if (localDayKey(e.start) <= dayKey && dayKey < localDayKey(e.end)) chips.push(e);
          continue;
        }
        if (localDayKey(e.start) !== dayKey) continue;
        if (minutesLocal(e.start) >= winEnd || minutesLocal(e.end) <= winStart) chips.push(e);
        else timed.push(e);
      }
      timedByDay.push(layoutDay(timed));
      chipsByDay.push(chips);
    }
    return { timedByDay, chipsByDay };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, columnsKey, winStart, winEnd, hidden, feedIds]);

  const hasChips = chipsByDay.some((c) => c.length > 0);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const showNow = days.includes(today) && nowMin >= winStart && nowMin <= winEnd;

  const hm = (iso: string) =>
    f.dateTime(new Date(iso), { hour: "2-digit", minute: "2-digit", hour12: false });

  return (
    <div className="flex h-full flex-col text-xs">
      {/* Day headers */}
      <div className="grid shrink-0" style={{ gridTemplateColumns: cols }}>
        <div />
        {columns.map(({ key, day: d, feed }) =>
          feed ? (
            <div
              key={key}
              className="flex items-center justify-center gap-1.5 truncate px-1 pb-1.5 font-semibold"
              style={{ color: feed.color }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: feed.color }}
              />
              <span className="truncate">{feed.name}</span>
            </div>
          ) : mode === "week" ? (
            // In the week view a day header opens that day in the day view.
            <button
              key={key}
              type="button"
              onClick={() => showDay(d)}
              aria-label={t("openDay", {
                date: f.dateTime(keyToDate(d), {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  timeZone: "UTC",
                }),
              })}
              className={cn(
                "mx-0.5 mb-1 rounded-md py-0.5 text-center transition-colors hover:bg-surface-hover active:bg-surface-hover",
                d === today ? "font-semibold text-accent" : "text-text-muted",
              )}
            >
              <div className="uppercase tracking-wide">{tw(`${weekdayMessageKey(d)}Short`)}</div>
              <div className="text-text-subtle">{Number(d.slice(8))}</div>
            </button>
          ) : (
            <div
              key={key}
              className={cn(
                "pb-1.5 text-center",
                d === today ? "font-semibold text-accent" : "text-text-muted",
              )}
            >
              <div className="uppercase tracking-wide">{tw(`${weekdayMessageKey(d)}Short`)}</div>
              <div className="text-text-subtle">{Number(d.slice(8))}</div>
            </div>
          ),
        )}
      </div>

      {/* All-day + out-of-range chips */}
      {hasChips ? (
        <div
          className="grid shrink-0 border-y border-border py-1"
          style={{ gridTemplateColumns: cols }}
        >
          <div className="self-center pr-1.5 text-right text-[10px] text-text-subtle">
            {t("allDay")}
          </div>
          {chipsByDay.map((chips, i) => (
            <div key={columns[i].key} className="flex flex-col gap-0.5 px-0.5">
              {chips.map((ev) => (
                <button
                  key={ev.id}
                  onClick={() => setSelected(ev)}
                  className="truncate rounded px-1 py-0.5 text-left text-[10px] leading-tight"
                  style={{ backgroundColor: hexToRgba(ev.color, 0.2), color: ev.color }}
                  title={`${ev.title}${ev.location ? ` · ${ev.location}` : ""}`}
                >
                  {ev.allDay ? "" : `${hm(ev.start)} `}
                  {ev.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {/* Time grid — stretches to fill the widget, scrolls only when too short */}
      <div ref={scrollRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        <div style={{ padding: `${LABEL_PAD}px 0` }}>
          <div className="grid" style={{ gridTemplateColumns: cols, height: gridHeight }}>
            {/* Hour labels */}
            <div className="relative">
              {hours.map((h) => (
                <div
                  key={h}
                  className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-text-subtle"
                  style={{ top: (h - hourStart) * hourPx }}
                >
                  {String(h).padStart(2, "0")}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {columns.map(({ key, day: d }, i) => (
              <div
                key={key}
                className={cn(
                  "relative border-l border-border",
                  d === today && "bg-accent-soft/40",
                )}
              >
                {hours.map((h) => (
                  <div
                    key={h}
                    className="absolute inset-x-0 border-t border-border/50"
                    style={{ top: (h - hourStart) * hourPx }}
                  />
                ))}

                {d === today && showNow ? (
                  <div
                    className="absolute inset-x-0 z-20 border-t-2 border-accent"
                    style={{ top: ((nowMin - winStart) / 60) * hourPx }}
                  />
                ) : null}

                {timedByDay[i].map(({ e, lane, lanes }) => {
                  const s = clamp(minutesLocal(e.start), winStart, winEnd);
                  const en = clamp(minutesLocal(e.end), winStart, winEnd);
                  const top = ((s - winStart) / 60) * hourPx;
                  const height = Math.max(((en - s) / 60) * hourPx, 15);
                  return (
                    <button
                      key={e.id}
                      onClick={() => setSelected(e)}
                      className="absolute z-10 flex flex-col overflow-hidden rounded-md px-1 py-0.5 text-left leading-tight"
                      style={{
                        top,
                        height,
                        left: `${(lane * 100) / lanes}%`,
                        width: `calc(${100 / lanes}% - 2px)`,
                        backgroundColor: hexToRgba(e.color, 0.22),
                        borderLeft: `2px solid ${e.color}`,
                      }}
                      title={`${e.title}${e.location ? ` · ${e.location}` : ""}${e.notes ? `\n${e.notes}` : ""}`}
                    >
                      <span className="truncate text-[10px] font-medium" style={{ color: e.color }}>
                        {e.title}
                      </span>
                      {height > 28 ? (
                        <span className="truncate text-[10px] text-text-subtle">
                          {hm(e.start)}–{hm(e.end)}
                        </span>
                      ) : null}
                      {height > hourPx && e.location ? (
                        <span className="truncate text-[10px] text-text-subtle">{e.location}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {selected ? <EventDetail event={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
