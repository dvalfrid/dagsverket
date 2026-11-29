import { describe, expect, it } from "vitest";
import {
  moveWidget,
  newWidget,
  profileIssues,
  suggestedWidgets,
  isBlocking,
} from "../lib/profileChecks";
import { widgetsSchema, type WidgetConfig } from "../lib/widgets";

const tile = (over: Partial<WidgetConfig> & Pick<WidgetConfig, "type">): WidgetConfig => ({
  id: over.type,
  size: "md",
  options: {},
  ...over,
});

describe("profileIssues", () => {
  it("is quiet for a working family profile", () => {
    expect(
      profileIssues({ type: "family", personId: null, widgets: [tile({ type: "clock" })] }),
    ).toEqual([]);
  });

  it("flags a profile with no tiles", () => {
    expect(profileIssues({ type: "family", personId: null, widgets: [] })).toEqual([
      { code: "noWidgets" },
    ]);
  });

  it("flags a child profile without its child", () => {
    const codes = profileIssues({
      type: "child",
      personId: null,
      widgets: [tile({ type: "clock" })],
    }).map((i) => i.code);
    expect(codes).toEqual(["childNoPerson"]);
  });

  it("flags 'only this person's chores' with no person, on that tile", () => {
    const chores = tile({ type: "chores", id: "c1", options: { scope: "person" } });
    expect(profileIssues({ type: "family", personId: null, widgets: [chores] })).toEqual([
      { code: "scopeNoPerson", widgetId: "c1" },
    ]);
    expect(profileIssues({ type: "family", personId: "p1", widgets: [chores] })).toEqual([]);
  });

  it("flags a timetable that ends before it starts, and a cramped one as a tip", () => {
    const cal = tile({
      type: "calendar",
      id: "k",
      size: "md",
      options: { view: "week", hourStart: 18, hourEnd: 9 },
    });
    const issues = profileIssues({ type: "family", personId: null, widgets: [cal] });
    expect(issues.map((i) => i.code)).toEqual(["hoursOrder", "timetableSmall"]);
    expect(issues.filter(isBlocking).map((i) => i.code)).toEqual(["hoursOrder"]);
  });

  it("uses the default hours 8–20 when none are set", () => {
    const cal = tile({ type: "calendar", size: "lg", options: { view: "day" } });
    expect(profileIssues({ type: "family", personId: null, widgets: [cal] })).toEqual([]);
  });
});

describe("newWidget / suggestedWidgets", () => {
  it("produces tiles the API accepts", () => {
    const all = [
      ...(["clock", "calendar", "chores", "shopping", "meals"] as const).map((t) =>
        newWidget(t, "family"),
      ),
      ...suggestedWidgets("child"),
    ];
    expect(widgetsSchema.safeParse(all).success).toBe(true);
  });

  it("shows a child only their own chores", () => {
    expect(newWidget("chores", "child").options.scope).toBe("person");
    expect(newWidget("chores", "family").options.scope).toBe("all");
  });

  it("gives suggested tiles fresh ids each time", () => {
    const a = suggestedWidgets("family").map((w) => w.id);
    const b = suggestedWidgets("family").map((w) => w.id);
    expect(a.some((id, i) => id === b[i])).toBe(false);
  });
});

describe("moveWidget", () => {
  const list = [tile({ type: "clock" }), tile({ type: "meals" }), tile({ type: "shopping" })];

  it("swaps with the neighbour", () => {
    expect(moveWidget(list, 0, 1).map((w) => w.type)).toEqual(["meals", "clock", "shopping"]);
    expect(moveWidget(list, 2, -1).map((w) => w.type)).toEqual(["clock", "shopping", "meals"]);
  });

  it("leaves the ends alone", () => {
    expect(moveWidget(list, 0, -1)).toBe(list);
    expect(moveWidget(list, 2, 1)).toBe(list);
  });
});
