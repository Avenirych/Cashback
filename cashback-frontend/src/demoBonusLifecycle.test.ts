import { DEMO_BONUS_BALANCE } from './catalog';
import { createDemoBonusSnapshot, demoBonusStatus, eligibleDemoBonuses, selectedDemoBonusAmount, formatDemoBonusDate, demoBonusDescription } from './demoBonusLifecycle';

const reference = Date.parse('2026-12-31T23:30:00Z');
test('one deterministic immutable snapshot preserves all identities, types and amounts', () => {
  const snapshot = createDemoBonusSnapshot(reference);
  expect(snapshot).toEqual(createDemoBonusSnapshot(reference));
  expect(snapshot.referenceTime).toBe(reference);
  expect(Object.isFrozen(snapshot.items)).toBe(true);
  expect(snapshot.items.every(Object.isFrozen)).toBe(true);
  expect(snapshot.items.map(item => [item.id, item.confirmedAmount, item.source, item.used])).toEqual([
    ['AD-1001', 18, 'ads', false], ['AD-1002', 25, 'ads', false], ['AD-1003', 12, 'ads', false], ['AD-1004', 20, 'ads', true],
    ['RS-2001', 30, 'research', false], ['RS-2002', 16, 'research', false], ['RS-2003', 14, 'research', true], ['RS-2004', 28, 'research', false],
  ]);
  expect(snapshot.items.map(item => demoBonusStatus(item, reference))).toEqual(['active', 'active', 'expired', 'used', 'active', 'active', 'used', 'active']);
});

test('expiry includes the entire UTC date, then expires at exactly the next midnight', () => {
  const item = createDemoBonusSnapshot(reference).items[0];
  const boundary = Date.parse(item.expiresAt + 'T00:00:00Z') + 86400000;
  expect(demoBonusStatus(item, boundary - 1)).toBe('active');
  expect(demoBonusStatus(item, boundary)).toBe('expired');
  expect(demoBonusStatus(item, boundary + 1)).toBe('expired');
  expect(demoBonusStatus({ ...item, used: true }, boundary)).toBe('used');
});

test.each([
  ['2026-12-31T12:00:00Z', '2027-01-14'],
  ['2027-01-31T12:00:00Z', '2027-02-14'],
  ['2028-02-15T12:00:00Z', '2028-02-29'],
  ['2028-02-29T12:00:00Z', '2028-03-14'],
  ['2027-02-15T12:00:00Z', '2027-03-01'],
  ['2026-03-29T01:30:00Z', '2026-04-12'],
])('UTC calendar arithmetic across transition %s', (time, expected) => {
  expect(createDemoBonusSnapshot(Date.parse(time)).items[0].expiresAt).toBe(expected);
});

test('equivalent instants in different timezones generate identical dates', () => {
  expect(createDemoBonusSnapshot(Date.parse('2027-01-01T01:30:00+02:00'))).toEqual(createDemoBonusSnapshot(reference));
  expect(createDemoBonusSnapshot(Date.parse('2026-12-31T15:30:00-08:00'))).toEqual(createDemoBonusSnapshot(reference));
});

test('balance is independent; selection excludes expired, used, duplicate and unknown IDs', () => {
  const snapshot = createDemoBonusSnapshot(reference);
  expect(DEMO_BONUS_BALANCE).toBe(240);
  expect(selectedDemoBonusAmount(snapshot, snapshot.items.map(item => item.id))).toBe(117);
  expect(selectedDemoBonusAmount(snapshot, ['AD-1001', 'AD-1001', 'AD-1003', 'AD-1004', 'unknown'])).toBe(18);
  expect(eligibleDemoBonuses(snapshot).map(item => item.id)).toEqual(['RS-2002', 'AD-1002', 'RS-2004', 'AD-1001', 'RS-2001']);
  expect(selectedDemoBonusAmount(snapshot, [])).toBe(0);
});

test.each(['ru', 'en', 'de', 'fr'])('%s localized dates and explicit independent DEMO meaning', lang => {
  const locale = { ru: 'ru-RU', en: 'en-GB', de: 'de-DE', fr: 'fr-FR' }[lang];
  expect(formatDemoBonusDate('2028-02-29', lang)).toBe(new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(new Date('2028-02-29T00:00:00Z')));
  expect(demoBonusDescription(lang)).toContain('240');
  expect(demoBonusDescription(lang)).toContain('UTC');
});

test.each([NaN, Infinity, -Infinity, 1e20])('invalid reference rejected: %s', referenceTime => {
  expect(() => createDemoBonusSnapshot(referenceTime)).toThrow(RangeError);
});
