import { set } from "date-fns";

/**
 * Format a due-date into a human-friendly countdown string like "2h 30m" or "45m".
 * Also indicates if the dose is overdue.
 */
export const formatDueLabel = (next: Date): { label: string; overdue: boolean } => {
  const now = new Date();
  const diffMs = next.getTime() - now.getTime();
  const totalMinutes = Math.floor(Math.abs(diffMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  const timeStr = hours > 0
    ? `${hours}h ${mins.toString().padStart(2, '0')}m`
    : `${mins}m`;

  if (diffMs < 0) {
    return { label: `OVERDUE by ${timeStr}`, overdue: true };
  }
  return { label: `Due in ${timeStr}`, overdue: false };
};

export const parseTimeToday = (time: string): Date => {
  const [hours, minutes] = time.split(":").map(Number);
  return set(new Date(), { hours, minutes, seconds: 0, milliseconds: 0 });
};

/**
 * Determine the next scheduled dose time for a medication.
 *
 * Algorithm:
 * 1. Build a sorted list of all scheduled time slots for today and tomorrow.
 * 2. For each slot (in chronological order), check if the most recent dose log
 *    falls within the slot's "fulfilled" window (-15min to +2h). If so, skip it.
 * 3. Return the first slot that is still relevant (i.e. its time + 30min grace
 *    hasn't fully passed yet, OR it's in the future).
 * 4. If everything today/tomorrow is already passed, wrap to the first time tomorrow.
 *
 * IMPORTANT: This function is PURE — it uses only the `times` array passed in.
 * After editing medication times, callers must pass the NEW times array so the
 * old schedule is completely forgotten.
 */
export const getNextScheduledAt = (times: string[], logTimes: string[] = []): Date | null => {
  if (!times.length) return null;
  const now = new Date();
  const sorted = [...times].sort();

  // Create instances for today and tomorrow
  const todayInstances = sorted.map(time => {
    const [hours, minutes] = time.split(":").map(Number);
    const d = new Date(now);
    d.setHours(hours, minutes, 0, 0);
    return d;
  });

  const tomorrowInstances = todayInstances.map(d => {
    const tomorrow = new Date(d);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  });

  const allInstances = [...todayInstances, ...tomorrowInstances];

  // Parse and sort all log timestamps (most recent first)
  const parsedLogs = logTimes
    .map(t => new Date(t).getTime())
    .filter(t => !isNaN(t))
    .sort((a, b) => b - a);

  for (const inst of allInstances) {
    const instTime = inst.getTime();

    // Check if ANY log fulfills this particular time slot.
    // A dose is considered "fulfilled" if a log was recorded within
    // the window of -15min to +2h around the scheduled time.
    const isFulfilled = parsedLogs.some(
      logTime => logTime >= instTime - 15 * 60000 && logTime <= instTime + 120 * 60000
    );

    if (isFulfilled) continue; // This dose was already given

    // A slot is still relevant if it hasn't fully passed beyond its 30min grace period
    if (instTime + 30 * 60000 >= now.getTime()) {
      return inst;
    }
  }

  // Fallback: all slots passed → return first time tomorrow
  return tomorrowInstances[0] || null;
};

export const getInitials = (value: string): string =>
  value
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((v) => v[0]?.toUpperCase() ?? "")
    .join("");
