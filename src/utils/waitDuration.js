export const MIN_WAIT_DURATION_MS = 3000;
export const MAX_WAIT_DURATION_MS = 60000;

export function getWaitDurationMs(attemptsToday) {
  if (!attemptsToday || attemptsToday <= 0) {
    return MIN_WAIT_DURATION_MS;
  }

  if (attemptsToday === 1) {
    return 5000;
  }

  return Math.min(attemptsToday * 5000, MAX_WAIT_DURATION_MS);
}
