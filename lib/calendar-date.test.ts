import { CalendarDate } from "@/lib/calendar-date";

describe("CalendarDate", () => {
  it("formats a date in the local time zone", () => {
    expect(CalendarDate.fromDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("parses to local midnight", () => {
    expect(CalendarDate.toDate("2026-11-10")).toEqual(new Date(2026, 10, 10));
  });

  it("round-trips", () => {
    expect(CalendarDate.fromDate(CalendarDate.toDate("2026-02-28"))).toBe("2026-02-28");
  });

  it("adds days across months", () => {
    expect(CalendarDate.addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("parses a valid date", () => {
    expect(CalendarDate.parse("2026-1-5")).toBe("2026-01-05");
  });

  it("rejects an invalid date", () => {
    expect(CalendarDate.parse("2026-02-30")).toBeNull();
    expect(CalendarDate.parse("not a date")).toBeNull();
  });

  it("gives today", () => {
    expect(CalendarDate.today()).toBe(CalendarDate.fromDate(new Date()));
  });
});
