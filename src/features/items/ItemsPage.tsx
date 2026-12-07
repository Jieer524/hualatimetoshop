import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../components/EmptyState';
import type { HouseholdSnapshot } from '../../contracts/api';
import { HouseholdApiError } from '../../lib/api';
import { formatPrice, formatPurchaseDate, householdToday } from '../../lib/purchaseFields';

interface ItemsPageProps {
  householdName: string;
  snapshot: HouseholdSnapshot | null;
  loading: boolean;
  apiError: boolean;
  onSetItemAlert: (itemId: string, alertsEnabled: boolean) => Promise<void>;
}

export default function ItemsPage({ householdName, snapshot, loading, apiError, onSetItemAlert }: ItemsPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'zh-CN' ? 'zh-CN' : 'en-MY';
  const today = snapshot ? householdToday(snapshot.household.timezone) : '';
  const [pending, setPending] = useState<{ itemId: string; desired: boolean } | null>(null);
  const [error, setError] = useState<{ itemId: string; key: string } | null>(null);
  const [savedItemId, setSavedItemId] = useState<string | null>(null);

  async function changeAlert(itemId: string, alertsEnabled: boolean) {
    if (pending) return;
    setPending({ itemId, desired: alertsEnabled });
    setError(null);
    setSavedItemId(null);
    try {
      await onSetItemAlert(itemId, alertsEnabled);
      setSavedItemId(itemId);
    } catch (cause) {
      const key = cause instanceof HouseholdApiError && cause.code === 'not_found'
        ? 'items.alertMissing'
        : cause instanceof HouseholdApiError && cause.code === 'rate_limited'
          ? 'items.alertRate'
          : 'items.alertError';
      setError({ itemId, key });
    } finally {
      setPending(null);
    }
  }

  function estimateLabel(nextPurchaseDate: string | null): string {
    if (!nextPurchaseDate) return t('items.noEstimate');
    if (nextPurchaseDate === today) return t('items.dueToday');
    const date = formatPurchaseDate(nextPurchaseDate, locale);
    return nextPurchaseDate < today
      ? t('items.overdueSince', { date })
      : t('items.estimatedFor', { date });
  }

  return (
    <div className="page-content standard-page">
      <div className="page-heading">
        <span className="eyebrow">{t('items.eyebrow')}</span>
        <h1>{t('items.title')}</h1>
        <p className="lead">{t('items.description')}</p>
      </div>
      {snapshot && snapshot.dueItems.length > 0 ? (
        <section className="due-panel" aria-labelledby="due-items-title">
          <h2 id="due-items-title">{t('items.dueTitle')}</h2>
          <p>{t('items.dueDescription')}</p>
          <div className="due-list">{snapshot.dueItems.map((due) => {
            const price = formatPrice(due.lastRecordedPriceMinor, snapshot.household.currency, locale);
            return (
              <div className="due-row" key={due.item.id}>
                <strong>{due.item.name}</strong>
                <span>{estimateLabel(due.predictedFor)}</span>
                {price !== null ? <small>{t('items.lastRecordedPrice', { price })}</small> : null}
              </div>
            );
          })}</div>
        </section>
      ) : null}
      {snapshot && snapshot.items.length > 0 ? (
        <div className="record-list">{snapshot.items.map((item) => {
          const purchases = snapshot.purchases.filter((purchase) => purchase.itemId === item.id);
          const alertsEnabled = pending?.itemId === item.id ? pending.desired : item.alertsEnabled;
          return (
            <details className="item-detail" key={item.id}>
              <summary><span><strong>{item.name}</strong><small>{t('items.purchaseCount', { count: purchases.length })}</small><small>{estimateLabel(item.nextPurchaseDate)}</small></span><span className="item-alert-status">{alertsEnabled ? t('items.alertOn') : t('items.alertOff')}</span></summary>
              <div className="item-purchases">
                <div className="item-prediction">
                  <h2>{t('items.estimateTitle')}</h2>
                  <p>{estimateLabel(item.nextPurchaseDate)}{item.predictionConfidence === 'low' ? ` · ${t('items.lowConfidence')}` : ''}</p>
                  <small>{t('items.estimateHelp')}</small>
                </div>
                <div className="item-alert-setting">
                  <label className="alert-switch">
                    <span>{t('items.alertSetting')}</span>
                    <input type="checkbox" role="switch" aria-label={t('items.alertSwitchFor', { item: item.name })} checked={alertsEnabled} disabled={pending !== null} onChange={(event) => { void changeAlert(item.id, event.target.checked); }} />
                  </label>
                  <small>{pending?.itemId === item.id ? t('items.alertSaving') : t('items.alertHelp')}</small>
                  {error?.itemId === item.id ? <p className="form-error" role="alert">{t(error.key)}</p> : null}
                  {savedItemId === item.id ? <p className="item-save-note" role="status">{t('items.alertSaved')}</p> : null}
                </div>
                <h2>{t('items.purchaseHistory')}</h2>
                {purchases.length ? purchases.map((purchase) => (
                  <div className="item-purchase-row" key={purchase.id}>
                    <span>{formatPurchaseDate(purchase.purchasedOn, locale)}</span>
                    <strong>{formatPrice(purchase.priceMinor, snapshot.household.currency, locale) ?? t('history.noPrice')}</strong>
                  </div>
                )) : <p>{t('items.noPurchaseHistory')}</p>}
              </div>
            </details>
          );
        })}</div>
      ) : (loading || apiError) && householdName ? null : <EmptyState
        eyebrow={householdName || t('header.noHousehold')}
        title={t(householdName ? 'items.emptyTitle' : 'items.noHouseholdTitle')}
        body={t(householdName ? 'items.emptyBody' : 'items.noHouseholdBody')}
        action={householdName ? undefined : { label: t('actions.goToHousehold'), to: '/' }}
      />}
    </div>
  );
}
