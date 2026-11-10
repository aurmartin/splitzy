export type CalendarDate = string;

const pad = (value: number) => value.toString().padStart(2, "0");

const fromDate = (date: Date): CalendarDate =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const toDate = (calendarDate: CalendarDate): Date => {
  const [year, month, day] = calendarDate.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const parse = (value: string): CalendarDate | null => {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!match) return null;

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return null;

  return fromDate(date);
};

const today = (): CalendarDate => fromDate(new Date());

const addDays = (calendarDate: CalendarDate, days: number): CalendarDate => {
  const date = toDate(calendarDate);
  date.setDate(date.getDate() + days);
  return fromDate(date);
};

export const CalendarDate = { fromDate, toDate, parse, today, addDays };
