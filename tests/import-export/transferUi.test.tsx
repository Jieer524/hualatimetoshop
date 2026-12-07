// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import i18n from '../../src/app/i18n';
import type { HouseholdSnapshot } from '../../src/contracts/api';
import TransferPage from '../../src/features/data-transfer/TransferPage';
import { householdToday } from '../../src/lib/purchaseFields';

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(() => cleanup());

it('requires confirmation before merging a backup from another household', async () => {
  const snapshot: HouseholdSnapshot = {
    household: { id: crypto.randomUUID(), name: 'tan', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
    items: [], purchases: [], dueItems: [],
  };
  const itemId = crypto.randomUUID();
  const backup = {
    formatVersion: 1, exportedAt: new Date().toISOString(),
    household: { name: 'other', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
    items: [{ id: itemId, name: 'Rice', alertsEnabled: false }],
    purchases: [{ id: crypto.randomUUID(), itemId, purchasedOn: householdToday('Asia/Kuala_Lumpur'), priceMinor: null }],
  };
  const text = JSON.stringify(backup);
  const file = { name: 'backup.json', size: text.length, text: async () => text };
  const onImportBackup = vi.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><TransferPage householdName="tan" snapshot={snapshot} onImportBackup={onImportBackup} onImportCsv={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('JSON or CSV file'), { target: { files: [file] } });
  const button = await screen.findByRole('button', { name: 'Import reviewed records' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('Source: other · Destination: tan')).toBeTruthy();
  await userEvent.click(screen.getByLabelText(/I understand this file comes from a different household/));
  expect((button as HTMLButtonElement).disabled).toBe(false);
  await userEvent.click(button);
  await waitFor(() => expect(onImportBackup).toHaveBeenCalledWith(expect.objectContaining({ formatVersion: 1 }), false));
});
