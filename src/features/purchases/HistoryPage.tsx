import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../components/EmptyState';
import type { CreatePurchaseInput, HouseholdSnapshot, PurchaseInput } from '../../contracts/api';
import { apiConfigured, HouseholdApiError } from '../../lib/api';
import { formatPrice, formatPurchaseDate, normalizeItemName } from '../../lib/purchaseFields';
import PurchaseForm from './PurchaseForm';

interface HistoryPageProps {
  householdName: string;
  snapshot: HouseholdSnapshot | null;
  loading: boolean;
  apiError: boolean;
  onCreatePurchase: (input: CreatePurchaseInput) => Promise<void>;
  onUpdatePurchase: (purchaseId: string, input: PurchaseInput) => Promise<void>;
  onDeletePurchase: (purchaseId: string) => Promise<void>;
}

export default function HistoryPage({ householdName, snapshot, loading, apiError, onCreatePurchase, onUpdatePurchase, onDeletePurchase }: HistoryPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'zh-CN' ? 'zh-CN' : 'en-MY';
  const names = new Map(snapshot?.items.map((item) => [item.id, item.name]));
  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const search = normalizeItemName(query).toLocaleLowerCase(locale);
  const filtered = snapshot?.purchases.filter((purchase) => {
    const name = names.get(purchase.itemId) ?? '';
    return name.toLocaleLowerCase(locale).includes(search)
      && (!fromDate || purchase.purchasedOn >= fromDate)
      && (!toDate || purchase.purchasedOn <= toDate);
  }) ?? [];

  async function confirmDelete(purchaseId: string) {
    setDeleteError('');
    setDeletingId(purchaseId);
    try {
      await onDeletePurchase(purchaseId);
      setConfirmId(null);
      setEditingId(null);
      setNotice(t('history.deleted'));
    } catch (error) {
      setDeleteError(error instanceof HouseholdApiError && error.code === 'not_found' ? t('history.errorMissing') : t('history.errorUnavailable'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="page-content standard-page">
      <div className="page-heading">
        <span className="eyebrow">{t('history.eyebrow')}</span>
        <h1>{t('history.title')}</h1>
        <p className="lead">{t('history.description')}</p>
      </div>

      {snapshot && apiConfigured ? (
        <section className="panel purchase-entry" aria-labelledby="purchase-entry-title">
          <div className="panel-heading">
            <h2 id="purchase-entry-title">{t('history.addTitle')}</h2>
            <p>{t('history.addDescription')}</p>
          </div>
          <PurchaseForm currency={snapshot.household.currency} timezone={snapshot.household.timezone} itemSuggestions={snapshot.items.map((item) => item.name)} onSave={(input, requestId) => onCreatePurchase({ ...input, requestId })} onSaved={() => setNotice(t('history.added'))} />
        </section>
      ) : null}

      {notice ? <p className="success-note" role="status">{notice}</p> : null}

      {snapshot && snapshot.purchases.length > 0 ? (
        <section className="history-section" aria-labelledby="history-list-title">
          <h2 id="history-list-title">{t('history.recordsTitle')}</h2>
          <div className="history-filters">
            <div className="field"><label htmlFor="history-search">{t('history.searchLabel')}</label><input id="history-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('history.searchPlaceholder')} /></div>
            <div className="field"><label htmlFor="history-from">{t('history.fromLabel')}</label><input id="history-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></div>
            <div className="field"><label htmlFor="history-to">{t('history.toLabel')}</label><input id="history-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></div>
            <button className="button button-secondary" type="button" onClick={() => { setQuery(''); setFromDate(''); setToDate(''); }}>{t('history.clearFilters')}</button>
          </div>
          <p className="result-count" role="status">{t('history.resultCount', { count: filtered.length })}</p>
          {filtered.length ? (
            <div className="record-list">
              {filtered.map((purchase) => {
                const itemName = names.get(purchase.itemId) ?? t('history.unknownItem');
                const price = formatPrice(purchase.priceMinor, snapshot.household.currency, locale);
                return (
                  <article className="purchase-record" key={purchase.id}>
                    <div className="purchase-record-main">
                      <div><strong>{itemName}</strong><span>{formatPurchaseDate(purchase.purchasedOn, locale)}</span></div>
                      <strong>{price ?? t('history.noPrice')}</strong>
                    </div>
                    <div className="record-actions">
                      <button type="button" aria-label={t('history.editFor', { item: itemName })} onClick={() => { setEditingId(purchase.id); setConfirmId(null); setNotice(''); }}>{t('history.edit')}</button>
                      <button type="button" aria-label={t('history.deleteFor', { item: itemName })} onClick={() => { setConfirmId(purchase.id); setEditingId(null); setDeleteError(''); setNotice(''); }}>{t('history.delete')}</button>
                    </div>
                    {editingId === purchase.id ? (
                      <div className="record-detail">
                        <h3>{t('history.editTitle')}</h3>
                        <PurchaseForm key={purchase.id} currency={snapshot.household.currency} timezone={snapshot.household.timezone} itemSuggestions={snapshot.items.map((item) => item.name)} initial={{ itemName, purchasedOn: purchase.purchasedOn, priceMinor: purchase.priceMinor }} onSave={(input) => onUpdatePurchase(purchase.id, input)} onSaved={() => { setEditingId(null); setNotice(t('history.updated')); }} onCancel={() => setEditingId(null)} />
                      </div>
                    ) : null}
                    {confirmId === purchase.id ? (
                      <div className="record-detail delete-confirm">
                        <p>{t('history.deletePrompt', { item: itemName })}</p>
                        {deleteError ? <p className="form-error" role="alert">{deleteError}</p> : null}
                        <div className="purchase-form-actions">
                          <button className="button button-danger" type="button" onClick={() => { void confirmDelete(purchase.id); }} disabled={deletingId === purchase.id}>{deletingId === purchase.id ? t('history.deleting') : t('history.confirmDelete')}</button>
                          <button className="button button-secondary" type="button" onClick={() => setConfirmId(null)} disabled={deletingId === purchase.id}>{t('history.cancel')}</button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : <p className="no-results">{t('history.noMatches')}</p>}
        </section>
      ) : (loading || apiError) && householdName && !snapshot ? null : <EmptyState
        eyebrow={householdName || t('header.noHousehold')}
        title={t(householdName ? 'history.emptyTitle' : 'history.noHouseholdTitle')}
        body={t(householdName ? 'history.emptyBody' : 'history.noHouseholdBody')}
        action={householdName ? undefined : { label: t('actions.goToHousehold'), to: '/' }}
      />}
    </div>
  );
}
