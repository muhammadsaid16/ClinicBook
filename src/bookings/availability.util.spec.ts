import { describe, expect, it } from 'vitest';
import {
  generateSlotStarts,
  isWithinWorkingHours,
  overlaps,
  weekdayOf,
} from './availability.util.js';

// 2026-12-14 is a Monday.
const MONDAY = '2026-12-14';

describe('generateSlotStarts', () => {
  it('generates 30-min slots inside the working day', () => {
    const slots = generateSlotStarts({
      dateISO: MONDAY,
      startTime: '09:00',
      endTime: '11:00',
      durationMinutes: 30,
      busy: [],
      now: new Date('2026-12-14T00:00:00Z'),
    });
    expect(slots).toEqual([
      '2026-12-14T09:00:00.000Z',
      '2026-12-14T09:30:00.000Z',
      '2026-12-14T10:00:00.000Z',
      '2026-12-14T10:30:00.000Z',
    ]);
  });

  it('drops past slots and slots overlapping a busy booking', () => {
    const slots = generateSlotStarts({
      dateISO: MONDAY,
      startTime: '09:00',
      endTime: '12:00',
      durationMinutes: 30,
      busy: [{ startAt: new Date('2026-12-14T10:00:00Z'), endAt: new Date('2026-12-14T10:30:00Z') }],
      now: new Date('2026-12-14T09:15:00Z'),
    });
    expect(slots).toEqual([
      '2026-12-14T09:30:00.000Z',
      '2026-12-14T10:30:00.000Z',
      '2026-12-14T11:00:00.000Z',
      '2026-12-14T11:30:00.000Z',
    ]);
  });

  it('returns no slots when the appointment does not fit before closing', () => {
    const slots = generateSlotStarts({
      dateISO: MONDAY,
      startTime: '09:00',
      endTime: '09:30',
      durationMinutes: 45,
      busy: [],
      now: new Date('2026-12-13T00:00:00Z'),
    });
    expect(slots).toEqual([]);
  });
});

describe('isWithinWorkingHours / helpers', () => {
  it('accepts a slot ending exactly at closing time, rejects one past it', () => {
    const wh = { startTime: '09:00', endTime: '17:00' };
    expect(isWithinWorkingHours(new Date('2026-12-14T16:30:00Z'), 30, wh, MONDAY)).toBe(true);
    expect(isWithinWorkingHours(new Date('2026-12-14T16:45:00Z'), 30, wh, MONDAY)).toBe(false);
    expect(isWithinWorkingHours(new Date('2026-12-14T08:30:00Z'), 30, wh, MONDAY)).toBe(false);
  });

  it('weekdayOf matches JS getUTCDay (Monday = 1)', () => {
    expect(weekdayOf(MONDAY)).toBe(1);
  });

  it('overlaps uses half-open intervals (adjacent is not a clash)', () => {
    expect(overlaps(0, 30, 30, 60)).toBe(false);
    expect(overlaps(0, 30, 29, 60)).toBe(true);
  });
});
