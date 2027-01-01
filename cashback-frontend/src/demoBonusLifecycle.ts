const DAY = 86400000;

export interface DemoBonus {
  readonly id: string;
  readonly source: 'ads' | 'research';
  readonly confirmedAmount: number;
  /** ISO calendar date, inclusive through the end of this UTC day. */
  readonly expiresAt: string;
  readonly used: boolean;
}

export function demoBonusStatus(bonus: DemoBonus, referenceTime: number): 'used' | 'expired' | 'active' {
  if (!Number.isFinite(referenceTime)) throw new RangeError('Invalid demo reference time');
  if (bonus.used) return 'used';
  return referenceTime >= Date.parse(bonus.expiresAt + 'T00:00:00.000Z') + DAY ? 'expired' : 'active';
}

/** A new synthetic snapshot, never a renewal or an account balance operation. */
export function createDemoBonusSnapshot(referenceTime = Date.now()) {
  if (!Number.isFinite(referenceTime) || !Number.isFinite(new Date(referenceTime).getTime())) {
    throw new RangeError('Invalid demo reference time');
  }
  const date = new Date(referenceTime);
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const rows: readonly [string, DemoBonus['source'], number, number, boolean][] = [
    ['AD-1001', 'ads', 18, 14, false],
    ['AD-1002', 'ads', 25, 7, false],
    ['AD-1003', 'ads', 12, -1, false],
    ['AD-1004', 'ads', 20, -6, true],
    ['RS-2001', 'research', 30, 16, false],
    ['RS-2002', 'research', 16, 4, false],
    ['RS-2003', 'research', 14, -9, true],
    ['RS-2004', 'research', 28, 11, false],
  ];
  const items: readonly DemoBonus[] = Object.freeze(rows.map(([id, source, confirmedAmount, offset, used]) =>
    Object.freeze({ id, source, confirmedAmount, used, expiresAt: new Date(day + offset * DAY).toISOString().slice(0, 10) })));
  return Object.freeze({ referenceTime, items });
}

export function eligibleDemoBonuses(snapshot: ReturnType<typeof createDemoBonusSnapshot>) {
  return snapshot.items.filter(item => demoBonusStatus(item, snapshot.referenceTime) === 'active')
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
}

export function selectedDemoBonusAmount(snapshot: ReturnType<typeof createDemoBonusSnapshot>, ids: readonly string[]) {
  const selected = new Set(ids);
  return Math.round(eligibleDemoBonuses(snapshot).reduce((sum, item) => sum + (selected.has(item.id) ? item.confirmedAmount : 0), 0) * 100) / 100;
}

const copy = {
  en: 'DEMO snapshot: dates are fixed for this visit, valid through the displayed UTC date. Expired and used examples are excluded. The balance of 240 is a separate demo fixture, not the sum of these records. No real bonuses are renewed.',
  ru: 'ДЕМО-снимок: даты зафиксированы на время посещения, срок включает указанный день UTC. Истёкшие и использованные примеры исключены. Баланс 240 — отдельная демонстрационная величина, не сумма этих записей. Реальные бонусы не продлеваются.',
  de: 'DEMO-Momentaufnahme: Die Daten bleiben für diesen Besuch fest und gelten bis zum Ende des angezeigten UTC-Tages. Abgelaufene und verwendete Beispiele sind ausgeschlossen. Das Guthaben 240 ist ein separater Demowert, nicht die Summe dieser Einträge. Echte Boni werden nicht verlängert.',
  fr: 'Instantané DÉMO : les dates restent fixes pendant cette visite et sont valables jusqu’à la fin du jour UTC affiché. Les exemples expirés et utilisés sont exclus. Le solde de 240 est une valeur de démonstration distincte, pas la somme de ces entrées. Aucun bonus réel n’est renouvelé.',
};

export function demoBonusDescription(lang: string) {
  return copy[lang.toLowerCase() as keyof typeof copy] || copy.en;
}

export function formatDemoBonusDate(date: string, lang: string) {
  const locale = ({ ru: 'ru-RU', en: 'en-GB', de: 'de-DE', fr: 'fr-FR' } as Record<string, string>)[lang.toLowerCase()] || 'en-GB';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00.000Z'));
}
