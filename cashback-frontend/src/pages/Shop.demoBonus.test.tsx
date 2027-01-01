import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Shop from './Shop';
import { CatalogProvider } from '../catalog';
import { getCatalogMessages } from '../catalogMessages';
import { createDemoBonusSnapshot, demoBonusDescription, eligibleDemoBonuses, formatDemoBonusDate } from '../demoBonusLifecycle';

jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, loading: false }) }));
const provider: CatalogProvider = { load: async () => [] };
const reference = Date.parse('2026-12-31T23:30:00Z');
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(reference);
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected API use'));
});
afterEach(() => { expect(global.fetch).not.toHaveBeenCalled(); jest.restoreAllMocks(); });

test.each(['ru', 'en', 'de', 'fr'])('%s actual Shop displays eligible localized DEMO rows and retains snapshot on rerender', async lang => {
  const t = getCatalogMessages(lang);
  const tree = () => <MemoryRouter><Shop lang={lang} provider={provider} /></MemoryRouter>;
  const view = render(tree());
  await screen.findByText(t.empty);
  expect(screen.getByText('240')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '0 GBP' }));
  const dialog = screen.getByRole('dialog', { name: t.modalTitle });
  expect(within(dialog).getByText(demoBonusDescription(lang))).toBeVisible();
  const items = eligibleDemoBonuses(createDemoBonusSnapshot(reference));
  for (const item of items) {
    const row = within(dialog).getByRole('row', { name: new RegExp(item.id) });
    expect(within(row).getByText(formatDemoBonusDate(item.expiresAt, lang))).toHaveAttribute('datetime', item.expiresAt);
    fireEvent.click(within(row).getByRole('button', { name: t.apply }));
  }
  expect(within(dialog).queryByText('AD-1003')).toBeNull();
  expect(within(dialog).queryByText('AD-1004')).toBeNull();
  expect(within(dialog).queryByText('RS-2003')).toBeNull();
  expect(screen.getByRole('button', { name: '117 GBP' })).toBeVisible();
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-01-01T00:00:00Z'));
  view.rerender(tree());
  expect(within(dialog).getByText(formatDemoBonusDate(items[0].expiresAt, lang))).toBeVisible();
  expect(screen.getByRole('button', { name: '117 GBP' })).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: t.close }));
  fireEvent.click(screen.getByRole('button', { name: '117 GBP' }));
  expect(screen.getByRole('dialog', { name: t.modalTitle })).toBeVisible();
});
