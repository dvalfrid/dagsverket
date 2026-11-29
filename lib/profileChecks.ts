import { DEFAULT_WIDGETS, type WidgetConfig, type WidgetType } from "./widgets";

export type ProfileType = "admin" | "family" | "child";

export interface ProfileShape {
  type: ProfileType;
  personId: string | null;
  widgets: WidgetConfig[];
}

/**
 * Something about a profile that won't work the way the admin probably expects.
 * `widgetId` points at the tile it is about, when it is about one.
 */
export interface ProfileIssue {
  code: "noWidgets" | "childNoPerson" | "scopeNoPerson" | "hoursOrder" | "timetableSmall";
  widgetId?: string;
}

const isTimetable = (w: WidgetConfig) =>
  w.type === "calendar" && (w.options.view === "week" || w.options.view === "day");

export function profileIssues(p: ProfileShape): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  if (p.widgets.length === 0) issues.push({ code: "noWidgets" });
  if (p.type === "child" && !p.personId) issues.push({ code: "childNoPerson" });
  for (const w of p.widgets) {
    if (w.type === "chores" && w.options.scope === "person" && !p.personId) {
      issues.push({ code: "scopeNoPerson", widgetId: w.id });
    }
    if (isTimetable(w)) {
      if ((w.options.hourStart ?? 8) >= (w.options.hourEnd ?? 20)) {
        issues.push({ code: "hoursOrder", widgetId: w.id });
      }
      if (w.size === "sm" || w.size === "md") {
        issues.push({ code: "timetableSmall", widgetId: w.id });
      }
    }
  }
  return issues;
}

/** Issues that stop something from showing at all, as opposed to tips. */
export const isBlocking = (i: ProfileIssue) => i.code !== "timetableSmall";

const newId = (type: WidgetType) => `w-${type}-${Math.random().toString(36).slice(2, 7)}`;

/** A fresh tile with defaults that look right on a wall screen. */
export function newWidget(type: WidgetType, profileType: ProfileType): WidgetConfig {
  const size = type === "clock" ? "sm" : type === "calendar" ? "lg" : "md";
  const options: WidgetConfig["options"] =
    type === "chores"
      ? { scope: profileType === "child" ? "person" : "all", view: "today" }
      : type === "clock"
        ? { showDate: true, showWeek: profileType !== "child" }
        : type === "calendar" || type === "meals"
          ? { days: 7 }
          : {};
  return { id: newId(type), type, size, options };
}

/** The suggested tiles for a profile type, with ids of their own. */
export function suggestedWidgets(type: ProfileType): WidgetConfig[] {
  return DEFAULT_WIDGETS[type].map((w) => ({ ...w, id: newId(w.type), options: { ...w.options } }));
}

/** Move one tile a step up (-1) or down (+1); out-of-range moves return the list unchanged. */
export function moveWidget(list: WidgetConfig[], index: number, step: -1 | 1): WidgetConfig[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
