export interface SlotRule {
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive: boolean;
}

export interface SlotException {
  allDay: boolean;
  startTime?: string;
  endTime?: string;
}

export interface SlotAppointment {
  startTime: string;
}

export interface TimeSlot {
  startTime: string;
  endTime: string;
}

export function timeToMinutes(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);

  if (!match) {
    throw new Error(`Invalid time value: ${value}`);
  }

  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T12:00:00`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function todayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function overlaps(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number
): boolean {
  return start < otherEnd && otherStart < end;
}

export function generateSlots(input: {
  date: string;
  rules: SlotRule[];
  exceptions: SlotException[];
  appointments: SlotAppointment[];
}): TimeSlot[] {
  const weekday = new Date(`${input.date}T12:00:00`).getDay();

  if (input.exceptions.some((exception) => exception.allDay)) {
    return [];
  }

  const blocked = input.exceptions
    .filter((exception) => exception.startTime && exception.endTime)
    .map((exception) => ({
      start: timeToMinutes(exception.startTime as string),
      end: timeToMinutes(exception.endTime as string)
    }));

  const booked = new Set(input.appointments.map((item) => item.startTime));
  const now = new Date();
  const isToday = input.date === todayDateString();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const slots: TimeSlot[] = [];

  for (const rule of input.rules) {
    if (!rule.isActive || rule.weekday !== weekday) {
      continue;
    }

    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);

    for (
      let cursor = ruleStart;
      cursor + rule.slotMinutes <= ruleEnd;
      cursor += rule.slotMinutes
    ) {
      const end = cursor + rule.slotMinutes;

      if (isToday && cursor <= currentMinutes) {
        continue;
      }

      if (blocked.some((block) => overlaps(cursor, end, block.start, block.end))) {
        continue;
      }

      const startTime = minutesToTime(cursor);

      if (booked.has(startTime)) {
        continue;
      }

      slots.push({ startTime, endTime: minutesToTime(end) });
    }
  }

  return slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
}
