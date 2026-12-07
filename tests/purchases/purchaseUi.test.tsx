// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../src/app/i18n';
import type { HouseholdSnapshot } from '../../src/contracts/api';
import { HouseholdApiError } from '../../src/lib/api';
import { formatPurchaseDate, householdToday } from '../../src/lib/purchaseFields';
import PurchaseForm from '../../src/features/purchases/PurchaseForm';
import HistoryPage from '../../src/features/purchases/HistoryPage';
import ItemsPage from '../../src/features/items/ItemsPage';

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); });

const householdId = 'c160a35a-f637-4f9a-a765-c99da718cdf5';
const itemId = 'e8f3b338-9fbc-43a9-8819-3b622c6e2304';
const purchaseId = 'eed75c02-51b2-4571-8f7a-460e82fd8b7a';
const snapshot: HouseholdSnapshot = {
  household: { id: householdId, name: 'tan', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
  items: [{ id: itemId, sourceId: null, householdId, name: 'Milk', alertsEnabled: true, nextPurchaseDate: null, predictionConfidence: null }],
  purchases: [{ id: purchaseId, sourceId: null, householdId, itemId, purchasedOn: '2026-12-06', priceMinor: 0 }],
  dueItems: [],
};

describe('purchase UI', () => {
  it('defaults to the household date and sends zero as an entered price', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onSaved = vi.fn();
    render(<PurchaseForm currency="MYR" timezone="Asia/Kuala_Lumpur" itemSuggestions={[]} onSave={onSave} onSaved={onSaved} />);
    expect((screen.getByLabelText('Purchase date') as HTMLInputElement).value).toBe(householdToday('Asia/Kuala_Lumpur'));
    await user.type(screen.getByLabelText('Item'), 'Milk');
    await user.type(screen.getByLabelText(/Price/), '0');
    await user.click(screen.getByRole('button', { name: 'Add purchase' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(
      { itemName: 'Milk', purchasedOn: householdToday('Asia/Kuala_Lumpur'), priceMinor: 0 },
      expect.any(String),
    ));
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('keeps an unsaved entry visible after a network failure', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(new HouseholdApiError('network_error', 'Offline'));
    render(<PurchaseForm currency="MYR" timezone="Asia/Kuala_Lumpur" itemSuggestions={[]} onSave={onSave} onSaved={vi.fn()} />);
    await user.type(screen.getByLabelText('Item'), 'Rice');
    await user.type(screen.getByLabelText(/Price/), '12.50');
    await user.click(screen.getByRole('button', { name: 'Add purchase' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Your form entries are kept');
    expect((screen.getByLabelText('Item') as HTMLInputElement).value).toBe('Rice');
    expect((screen.getByLabelText(/Price/) as HTMLInputElement).value).toBe('12.50');
    const firstRequestId = onSave.mock.calls[0][1];
    await user.click(screen.getByRole('button', { name: 'Add purchase' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][1]).toBe(firstRequestId);
  });

  it('requires confirmation before deleting a purchase', async () => {
    const user = userEvent.setup();
    const onDeletePurchase = vi.fn().mockResolvedValue(undefined);
    render(<HistoryPage householdName="tan" snapshot={snapshot} loading={false} apiError={false} onCreatePurchase={vi.fn()} onUpdatePurchase={vi.fn()} onDeletePurchase={onDeletePurchase} />);
    await user.click(screen.getByRole('button', { name: 'Delete Milk purchase' }));
    expect(onDeletePurchase).not.toHaveBeenCalled();
    expect(screen.getByText(/Delete this purchase of Milk/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Delete purchase' }));
    await waitFor(() => expect(onDeletePurchase).toHaveBeenCalledWith(purchaseId));
  });

  it('filters history by item and purchase date', async () => {
    const user = userEvent.setup();
    render(<HistoryPage householdName="tan" snapshot={snapshot} loading={false} apiError={false} onCreatePurchase={vi.fn()} onUpdatePurchase={vi.fn()} onDeletePurchase={vi.fn()} />);
    await user.type(screen.getByLabelText('Search items'), 'Rice');
    expect(screen.getByText('No purchases match these filters.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Milk')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-12-07' } });
    expect(screen.getByText('No purchases match these filters.')).toBeTruthy();
  });

  it('shows retained dates and zero prices in item detail', async () => {
    const user = userEvent.setup();
    render(<ItemsPage householdName="tan" snapshot={snapshot} loading={false} apiError={false} onSetItemAlert={vi.fn()} />);
    await user.click(screen.getByText('Milk'));
    expect(screen.getByText(formatPurchaseDate('2026-12-06', 'en-MY'))).toBeTruthy();
    expect(screen.getByText(/0\.00/)).toBeTruthy();
  });

  it('shows a due estimate and saves an item alert switch without hiding history', async () => {
    const user = userEvent.setup();
    const dueItem = { ...snapshot.items[0], nextPurchaseDate: '2026-12-07', predictionConfidence: 'low' as const };
    const withEstimate: HouseholdSnapshot = {
      ...snapshot,
      items: [dueItem],
      dueItems: [{ item: dueItem, predictedFor: '2026-12-07', lastRecordedPriceMinor: 0 }],
    };
    const onSetItemAlert = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<ItemsPage householdName="tan" snapshot={withEstimate} loading={false} apiError={false} onSetItemAlert={onSetItemAlert} />);
    expect(screen.getByText('May be due now')).toBeTruthy();
    expect(screen.getByText(/Last recorded price:/)).toBeTruthy();
    await user.click(screen.getByText('Milk', { selector: 'summary strong' }));
    expect(screen.getByText(/Low confidence/)).toBeTruthy();
    await user.click(screen.getByRole('switch', { name: 'Alerts for Milk' }));
    await waitFor(() => expect(onSetItemAlert).toHaveBeenCalledWith(itemId, false));
    rerender(<ItemsPage householdName="tan" snapshot={{ ...withEstimate, items: [{ ...dueItem, alertsEnabled: false }] }} loading={false} apiError={false} onSetItemAlert={onSetItemAlert} />);
    expect((screen.getByRole('switch', { name: 'Alerts for Milk' }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(formatPurchaseDate('2026-12-06', 'en-MY'))).toBeTruthy();
  });

  it('reverts an alert switch after a failed save', async () => {
    const user = userEvent.setup();
    const onSetItemAlert = vi.fn().mockRejectedValue(new HouseholdApiError('network_error', 'Offline'));
    render(<ItemsPage householdName="tan" snapshot={snapshot} loading={false} apiError={false} onSetItemAlert={onSetItemAlert} />);
    await user.click(screen.getByText('Milk'));
    await user.click(screen.getByRole('switch', { name: 'Alerts for Milk' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Purchase history is unchanged');
    expect((screen.getByRole('switch', { name: 'Alerts for Milk' }) as HTMLInputElement).checked).toBe(true);
  });
});
