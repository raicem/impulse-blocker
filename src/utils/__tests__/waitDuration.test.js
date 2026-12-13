import {
  getWaitDurationMs,
  MAX_WAIT_DURATION_MS,
  MIN_WAIT_DURATION_MS,
} from '../waitDuration';

test('first attempt of the day waits for the minimum duration', () => {
  expect(getWaitDurationMs(0)).toBe(MIN_WAIT_DURATION_MS);
  expect(getWaitDurationMs(-1)).toBe(MIN_WAIT_DURATION_MS);
});

test('second attempt of the day waits for 5 seconds', () => {
  expect(getWaitDurationMs(1)).toBe(5000);
});

test('third attempt of the day waits for 10 seconds', () => {
  expect(getWaitDurationMs(2)).toBe(10000);
});

test('duration grows by 5 seconds for every attempt after the third', () => {
  expect(getWaitDurationMs(3)).toBe(15000);
  expect(getWaitDurationMs(4)).toBe(20000);
  expect(getWaitDurationMs(5)).toBe(25000);
});

test('duration is capped at the maximum', () => {
  expect(getWaitDurationMs(12)).toBe(MAX_WAIT_DURATION_MS);
  expect(getWaitDurationMs(20)).toBe(MAX_WAIT_DURATION_MS);
  expect(getWaitDurationMs(100)).toBe(MAX_WAIT_DURATION_MS);
});
