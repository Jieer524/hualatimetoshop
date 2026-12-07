import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { PurchaseInput } from '../../contracts/api';
import { HouseholdApiError } from '../../lib/api';
import {
  householdToday, normalizeItemName, parsePriceMinor, priceInputValue, subtractDays, validPurchaseDate,
} from '../../lib/purchaseFields';

interface PurchaseFormProps {
  currency: string;
  timezone: string;
  itemSuggestions: string[];
  initial?: PurchaseInput;
  onSave: (input: PurchaseInput, requestId: string) => Promise<void>;
  onSaved: () => void;
  onCancel?: () => void;
}

function apiErrorKey(error: unknown): string {
  if (!(error instanceof HouseholdApiError)) return 'history.errorUnavailable';
  switch (error.code) {
    case 'date_out_of_range': return 'history.errorDate';
    case 'invalid_input': return 'history.errorInvalid';
    case 'not_found': return 'history.errorMissing';
    case 'rate_limited': return 'history.errorRate';
    case 'household_limit': return 'history.errorLimit';
    case 'busy': return 'history.errorBusy';
    default: return 'history.errorUnavailable';
  }
}

export default function PurchaseForm({ currency, timezone, itemSuggestions, initial, onSave, onSaved, onCancel }: PurchaseFormProps) {
  const { t } = useTranslation();
  const today = householdToday(timezone);
  const oldest = subtractDays(today, 364);
  const [itemName, setItemName] = useState(initial?.itemName ?? '');
  const [purchasedOn, setPurchasedOn] = useState(initial?.purchasedOn ?? today);
  const [price, setPrice] = useState(priceInputValue(initial?.priceMinor ?? null, currency));
  const [errorKey, setErrorKey] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string | null>(null);
  const suggestionsId = `purchase-suggestions-${initial ? 'edit' : 'new'}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const cleanedName = normalizeItemName(itemName);
    if (!cleanedName || cleanedName.length > 120) { setErrorKey('history.errorItem'); return; }
    if (!validPurchaseDate(purchasedOn, timezone)) { setErrorKey('history.errorDate'); return; }
    let priceMinor: number | null;
    try { priceMinor = parsePriceMinor(price, currency); }
    catch (error) { setErrorKey(error instanceof Error && error.message === 'price_too_large' ? 'history.errorPriceLimit' : 'history.errorPrice'); return; }

    setErrorKey('');
    setSaving(true);
    try {
      if (!initial) requestId.current ??= globalThis.crypto.randomUUID();
      await onSave({ itemName: cleanedName, purchasedOn, priceMinor }, requestId.current ?? '');
      if (!initial) {
        requestId.current = null;
        setItemName('');
        setPurchasedOn(householdToday(timezone));
        setPrice('');
      }
      onSaved();
    } catch (error) {
      setErrorKey(apiErrorKey(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="purchase-form" onSubmit={(event) => { void submit(event); }} noValidate>
      <div className="purchase-form-grid">
        <div className="field">
          <label htmlFor={`${suggestionsId}-name`}>{t('history.itemLabel')}</label>
          <input id={`${suggestionsId}-name`} list={suggestionsId} type="text" autoComplete="off" maxLength={120} value={itemName} onChange={(event) => { setItemName(event.target.value); requestId.current = null; setErrorKey(''); }} placeholder={t('history.itemPlaceholder')} required />
          <datalist id={suggestionsId}>{itemSuggestions.map((name) => <option value={name} key={name} />)}</datalist>
        </div>
        <div className="field">
          <label htmlFor={`${suggestionsId}-date`}>{t('history.dateLabel')}</label>
          <input id={`${suggestionsId}-date`} type="date" min={oldest} max={today} value={purchasedOn} onChange={(event) => { setPurchasedOn(event.target.value); requestId.current = null; setErrorKey(''); }} required />
        </div>
        <div className="field">
          <label htmlFor={`${suggestionsId}-price`}>{t('history.priceLabel', { currency })}</label>
          <input id={`${suggestionsId}-price`} type="text" inputMode="decimal" autoComplete="off" maxLength={24} value={price} onChange={(event) => { setPrice(event.target.value); requestId.current = null; setErrorKey(''); }} placeholder={t('history.pricePlaceholder')} />
        </div>
      </div>
      <p className="field-hint">{t('history.formHint')}</p>
      {errorKey ? <p className="form-error" role="alert">{t(errorKey)}</p> : null}
      <div className="purchase-form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? t('history.saving') : t(initial ? 'history.saveChanges' : 'history.addPurchase')}</button>
        {onCancel ? <button className="button button-secondary" type="button" onClick={onCancel} disabled={saving}>{t('history.cancel')}</button> : null}
      </div>
    </form>
  );
}
