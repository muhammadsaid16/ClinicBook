/**
 * Pure slot math for doctor availability (all times UTC).
 * Working hours are stored as "HH:mm" strings per weekday; a slot is a
 * [start, start+duration) interval that must fit inside the working day
 * and must not overlap any busy interval.
 */

export interface BusyRange {
  startAt: Date;
  endAt: Date;
}

export function parseTimeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function dayStartUtc(dateISO: string): Date {
  const date = new Date(`${dateISO}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
    throw new Error(`Invalid date "${dateISO}", expected YYYY-MM-DD`);
  }
  return date;
}

export function weekdayOf(dateISO: string): number {
  return dayStartUtc(dateISO).getUTCDay();
}

export function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** True when [start, start+duration) fits inside the given working day. */
export function isWithinWorkingHours(
  start: Date,
  durationMinutes: number,
  workingHour: { startTime: string; endTime: string },
  dateISO: string,
): boolean {
  const base = dayStartUtc(dateISO).getTime();
  const dayStart = base + parseTimeToMinutes(workingHour.startTime) * 60_000;
  const dayEnd = base + parseTimeToMinutes(workingHour.endTime) * 60_000;
  const end = start.getTime() + durationMinutes * 60_000;
  return start.getTime() >= dayStart && end <= dayEnd;
}

/** All bookable slot start times (ISO strings) for one day. */
export function generateSlotStarts(input: {
  dateISO: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  busy: BusyRange[];
  now?: Date;
}): string[] {
  const { durationMinutes } = input;
  if (durationMinutes <= 0) return [];
  const now = (input.now ?? new Date()).getTime();
  const base = dayStartUtc(input.dateISO).getTime();
  const firstStart = base + parseTimeToMinutes(input.startTime) * 60_000;
  const lastStart = base + parseTimeToMinutes(input.endTime) * 60_000 - durationMinutes * 60_000;

  const slots: string[] = [];
  for (let cursor = firstStart; cursor <= lastStart; cursor += durationMinutes * 60_000) {
    if (cursor <= now) continue; // never offer past slots
    const slotEnd = cursor + durationMinutes * 60_000;
    const clash = input.busy.some((range) =>
      overlaps(cursor, slotEnd, range.startAt.getTime(), range.endAt.getTime()),
    );
    if (!clash) slots.push(new Date(cursor).toISOString());
  }
  return slots;
}
