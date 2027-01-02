import { beforeEach, describe, expect, it, vi } from "vitest";
import { coversDay } from "../components/widgets/util";
import { parseIcsEvents } from "../lib/ics";

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//dagsverket//EN
BEGIN:VEVENT
UID:single-1
SUMMARY:Tandläkare
DTSTART:20260910T090000Z
DTEND:20260910T100000Z
LOCATION:Folktandvården
END:VEVENT
BEGIN:VEVENT
UID:weekly-1
SUMMARY:Fotbollsträning
DTSTART:20260908T170000Z
DTEND:20260908T183000Z
RRULE:FREQ=WEEKLY;BYDAY=TU
EXDATE:20260915T170000Z
END:VEVENT
END:VCALENDAR`;

describe("parseIcsEvents", () => {
  const from = new Date("2026-09-01T00:00:00Z");
  const to = new Date("2026-10-01T00:00:00Z");
  const events = parseIcsEvents(ICS, from, to);

  it("includes the one-off event with its metadata", () => {
    const single = events.find((e) => e.externalId === "single-1");
    expect(single?.title).toBe("Tandläkare");
    expect(single?.location).toBe("Folktandvården");
    expect(single?.start.toISOString()).toBe("2026-09-10T09:00:00.000Z");
  });

  it("expands the weekly recurrence and honours EXDATE", () => {
    const weekly = events
      .filter((e) => e.externalId.startsWith("weekly-1"))
      .map((e) => e.start.toISOString().slice(0, 10))
      .sort();
    // Tuesdays in September 2026: 8, 15, 22, 29 — minus the 15th (EXDATE).
    expect(weekly).toEqual(["2026-09-08", "2026-09-22", "2026-09-29"]);
  });

  it("distinguishes Stockholm summer time, UTC and a floating local time", () => {
    const timed = parseIcsEvents(
      `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:stockholm
DTSTART;TZID=Europe/Stockholm:20260910T090000
DTEND;TZID=Europe/Stockholm:20260910T100000
END:VEVENT
BEGIN:VEVENT
UID:utc
DTSTART:20260910T090000Z
DTEND:20260910T100000Z
END:VEVENT
BEGIN:VEVENT
UID:floating
DTSTART:20260910T090000
DURATION:PT1H30M
END:VEVENT
END:VCALENDAR`,
      from,
      to,
    );
    const times = Object.fromEntries(timed.map((e) => [e.externalId, [e.start, e.end]]));
    expect(times).toEqual({
      stockholm: [new Date("2026-09-10T07:00Z"), new Date("2026-09-10T08:00Z")],
      utc: [new Date("2026-09-10T09:00Z"), new Date("2026-09-10T10:00Z")],
      floating: [new Date(2026, 8, 10, 9), new Date(2026, 8, 10, 10, 30)],
    });
  });

  it("shows an all-day chip on every covered date up to the exclusive DTEND", () => {
    const [trip] = parseIcsEvents(
      `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:trip
DTSTART;VALUE=DATE:20260903
DTEND;VALUE=DATE:20260906
END:VEVENT
END:VCALENDAR`,
      from,
      to,
    );
    expect(trip.allDay).toBe(true);
    const event = { start: trip.start.toISOString(), end: trip.end.toISOString() };
    const days = ["2026-09-02", "2026-09-03", "2026-09-04", "2026-09-05", "2026-09-06"];
    expect(days.filter((day) => coversDay(event, day))).toEqual([
      "2026-09-03",
      "2026-09-04",
      "2026-09-05",
    ]);
  });

  describe("cancellations near midnight in Stockholm", () => {
    beforeEach(() => {
      vi.stubEnv("TZ", "Europe/Stockholm");
      return () => vi.unstubAllEnvs();
    });

    it("skips only the cancelled local date in an all-day series", () => {
      const days = parseIcsEvents(
        `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:daily
DTSTART;VALUE=DATE:20260908
DTEND;VALUE=DATE:20260909
RRULE:FREQ=DAILY;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:daily
RECURRENCE-ID;VALUE=DATE:20260909
DTSTART;VALUE=DATE:20260909
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR`,
        from,
        to,
      );
      expect(days.map((e) => e.start)).toEqual([
        new Date("2026-09-08T00:00:00+02:00"),
        new Date("2026-09-10T00:00:00+02:00"),
      ]);
    });

    it("matches a 00:30 TZID occurrence whose UTC date is the previous day", () => {
      const shifts = parseIcsEvents(
        `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:shift
DTSTART;TZID=Europe/Stockholm:20260908T003000
DTEND;TZID=Europe/Stockholm:20260908T013000
RRULE:FREQ=DAILY;COUNT=3
END:VEVENT
BEGIN:VEVENT
UID:shift
RECURRENCE-ID;TZID=Europe/Stockholm:20260909T003000
DTSTART;TZID=Europe/Stockholm:20260909T003000
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR`,
        from,
        to,
      );
      expect(shifts.map((e) => e.start)).toEqual([
        new Date("2026-09-08T00:30:00+02:00"),
        new Date("2026-09-10T00:30:00+02:00"),
      ]);
    });
  });

  it("moves and renames one lesson, drops the cancelled one and keeps the rest", () => {
    const lessons = parseIcsEvents(
      `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//dagsverket//EN
BEGIN:VEVENT
UID:lesson
SUMMARY:Music
LOCATION:Hall
DTSTART:20260908T170000Z
DTEND:20260908T180000Z
RRULE:FREQ=WEEKLY;COUNT=4
END:VEVENT
BEGIN:VEVENT
UID:lesson
RECURRENCE-ID:20260915T170000Z
SUMMARY:Rehearsal
LOCATION:Studio
DESCRIPTION:Bring music
DTSTART:20260916T140000Z
DTEND:20260916T153000Z
END:VEVENT
BEGIN:VEVENT
UID:lesson
RECURRENCE-ID:20260922T170000Z
DTSTART:20260922T170000Z
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR`,
      from,
      to,
    );
    expect(lessons.map((e) => e.externalId)).toEqual([
      "lesson#2026-09-08",
      "lesson#2026-09-15",
      "lesson#2026-09-29",
    ]);
    expect(lessons[1]).toMatchObject({
      title: "Rehearsal",
      start: new Date("2026-09-16T14:00Z"),
      end: new Date("2026-09-16T15:30Z"),
      location: "Studio",
      notes: "Bring music",
    });
    expect(lessons[2]).toMatchObject({
      title: "Music",
      start: new Date("2026-09-29T17:00Z"),
      end: new Date("2026-09-29T18:00Z"),
      location: "Hall",
      notes: null,
    });
  });
});
