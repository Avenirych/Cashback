import { emptyState } from './snapshot';
import { runSynthetic, syntheticCandidate, syntheticSnapshot } from './syntheticAdapter';

const now = Date.parse('2027-01-01T00:00:00.000Z');
test('initial, update and replay produce deterministic isolated synthetic data', () => {
  const first = runSynthetic(emptyState, 'initial', now);
  expect(first.receipt.status).toBe('accepted');
  expect(runSynthetic(first.state, 'replay', now).receipt.code).toBe('REPLAY');
  const updated = runSynthetic(first.state, 'updated', now);
  expect(updated.receipt.status).toBe('accepted');
  expect(updated.state.sources[0].sellers[0].name).toBe('Renamed synthetic seller');
  expect(syntheticSnapshot(now)).toEqual(syntheticSnapshot(now));
  expect(syntheticSnapshot(now)).not.toBe(syntheticSnapshot(now));
  expect(runSynthetic(emptyState, 'initial', now).receipt).toEqual(first.receipt);
});
test.each([
  ['conflict', 'REVISION_CONFLICT'], ['stale', 'STALE_REVISION'], ['malformed', 'INVALID_INPUT'],
  ['relationship', 'INVALID_INPUT'], ['unsafe-url', 'INVALID_INPUT'], ['unavailable', 'UNAVAILABLE'], ['cancelled', 'CANCELLED'],
] as const)('%s preserves previous state with safe %s receipt', (scenario, code) => {
  const previous = runSynthetic(emptyState, 'initial', now).state;
  const result = runSynthetic(previous, scenario, now);
  expect(result.receipt.code).toBe(code); expect(result.state).toBe(previous);
  expect(JSON.stringify(result.receipt)).not.toContain('https:');
});
test('explicit removal differs from complete valid empty and unavailable source', () => {
  const first = runSynthetic(emptyState, 'initial', now);
  const removed = runSynthetic(first.state, 'removal', now);
  expect(removed.receipt.status).toBe('accepted');
  expect(removed.state.sources[0].offers).toEqual([]);
  expect(removed.state.sources[0].products).toHaveLength(1);
  const empty = runSynthetic(removed.state, 'empty', now);
  expect(empty.receipt.status).toBe('accepted'); expect(empty.state.sources[0].products).toEqual([]);
  const unavailable = runSynthetic(first.state, 'unavailable', now);
  expect(unavailable.state).toBe(first.state); expect(unavailable.receipt.status).toBe('rejected');
});
test('cancellation is cooperative before acceptance, without timers or implicit current time', () => {
  expect(runSynthetic(emptyState, 'initial', now, { isCancelled: () => true }).receipt.status).toBe('cancelled');
  let calls = 0;
  expect(runSynthetic(emptyState, 'initial', now, { isCancelled: () => ++calls >= 3 }).receipt.status).toBe('cancelled');
  expect(() => syntheticSnapshot(NaN)).toThrow();
  expect(() => syntheticSnapshot(-1)).toThrow();
  expect(() => syntheticCandidate('unknown' as 'initial', now)).toThrow();
});
