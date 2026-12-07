import { useMemo, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { HouseholdSnapshot } from '../../contracts/api';
import { parseHouseholdBackup, type CsvImportRow, type HouseholdBackup } from '../../contracts/backup';
import { loadHousehold } from '../../lib/api';
import { formatPrice } from '../../lib/purchaseFields';
import { createBackup, mapCsvRows, maxImportBytes, parseCsv, previewBackup, previewCsv, type CsvMapping, type TransferPreview } from '../../lib/transfer';

interface TransferPageProps {
  householdName: string;
  snapshot: HouseholdSnapshot | null;
  onImportBackup: (backup: HouseholdBackup, includeLikely: boolean) => Promise<void>;
  onImportCsv: (rows: CsvImportRow[], includeLikely: boolean) => Promise<void>;
}

type Candidate = { kind: 'json'; backup: HouseholdBackup } | { kind: 'csv'; table: string[][] };

export default function TransferPage({ householdName, snapshot, onImportBackup, onImportCsv }: TransferPageProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'zh-CN' ? 'zh-CN' : 'en';
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>({ item: -1, date: -1, price: null });
  const [includeLikely, setIncludeLikely] = useState(false);
  const [confirmDifferent, setConfirmDifferent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const preview = useMemo((): { summary: TransferPreview; rows: CsvImportRow[] | null; error: string } | null => {
    if (!candidate || !snapshot) return null;
    try {
      if (candidate.kind === 'json') return { summary: previewBackup(snapshot, candidate.backup), rows: null, error: '' };
      const mapped = mapCsvRows(candidate.table, mapping, snapshot.household.currency, snapshot.household.timezone);
      return { summary: previewCsv(snapshot, mapped.rows), rows: mapped.rows, error: '' };
    } catch (caught) {
      return { summary: { newItems: 0, newPurchases: 0, exactDuplicates: 0, idConflicts: 0, likelyDuplicates: 0, expired: 0 }, rows: null,
        error: caught instanceof Error ? caught.message : 'invalid_file' };
    }
  }, [candidate, mapping, snapshot]);

  async function exportFile() {
    if (!householdName) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const fresh = await loadHousehold(householdName, false);
      const backup = createBackup(fresh, language);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `TimeToShop-${householdName.replace(/[^\p{L}\p{N}-]+/gu, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setSuccess(t('transfer.exported'));
    } catch { setError(t('transfer.exportError')); }
    finally { setBusy(false); }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setCandidate(null); setError(''); setSuccess(''); setConfirmDifferent(false); setIncludeLikely(false);
    if (!file) return;
    if (file.size > maxImportBytes) { setError(t('transfer.tooLarge')); return; }
    try {
      const text = await file.text();
      if (file.name.toLocaleLowerCase().endsWith('.json')) {
        const raw: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
        const parsed = parseHouseholdBackup(raw);
        if (!parsed.success) {
          const version = typeof raw === 'object' && raw !== null && 'formatVersion' in raw ? raw.formatVersion : undefined;
          throw new Error(version !== undefined && version !== 1 ? 'unsupported_version' : 'invalid_json');
        }
        setCandidate({ kind: 'json', backup: parsed.data });
      } else if (file.name.toLocaleLowerCase().endsWith('.csv')) {
        const table = parseCsv(text);
        const headers = table[0].map((cell) => cell.trim().toLocaleLowerCase());
        setMapping({ item: headers.indexOf('item'), date: headers.indexOf('date'), price: headers.indexOf('price') < 0 ? null : headers.indexOf('price') });
        setCandidate({ kind: 'csv', table });
      } else throw new Error('unsupported_file');
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : 'invalid_file';
      setError(t(`transfer.errors.${code}`, { defaultValue: t('transfer.invalidFile') }));
    }
  }

  async function commit() {
    if (!candidate || !preview || preview.error || preview.summary.idConflicts || !snapshot || busy) return;
    if (candidate.kind === 'json' && candidate.backup.household.name !== householdName && !confirmDifferent) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      if (candidate.kind === 'json') await onImportBackup(candidate.backup, includeLikely);
      else if (preview.rows) await onImportCsv(preview.rows, includeLikely);
      setCandidate(null);
      setSuccess(t('transfer.imported'));
    } catch { setError(t('transfer.importError')); }
    finally { setBusy(false); }
  }

  const sourceDifferent = candidate?.kind === 'json' && candidate.backup.household.name !== householdName;

  return (
    <div className="page-content standard-page">
      <div className="page-heading">
        <span className="eyebrow">{t('transfer.eyebrow')}</span>
        <h1>{t('transfer.title')}</h1>
        <p className="lead">{t('transfer.description')}</p>
      </div>
      {!snapshot || !householdName ? <section className="panel transfer-panel"><p>{t('transfer.selectHousehold')}</p><Link to="/">{t('actions.goToHousehold')}</Link></section> : (
        <div className="transfer-stack">
          <section className="panel transfer-panel">
            <h2>{t('transfer.exportTitle')}</h2>
            <p>{t('transfer.exportDescription')}</p>
            <button type="button" className="button button-primary" disabled={busy} onClick={() => { void exportFile(); }}>{t('transfer.exportButton')}</button>
          </section>
          <section className="panel transfer-panel">
            <h2>{t('transfer.importTitle')}</h2>
            <p>{t('transfer.importDescription')}</p>
            <div className="field"><label htmlFor="transfer-file">{t('transfer.fileLabel')}</label><input id="transfer-file" type="file" accept=".json,.csv,application/json,text/csv" disabled={busy} onChange={(event) => { void chooseFile(event); }} /></div>
            {candidate?.kind === 'csv' ? (
              <div className="transfer-mapping">
                <h3>{t('transfer.mappingTitle')}</h3>
                {(['item', 'date', 'price'] as const).map((field) => (
                  <label key={field}>{t(`transfer.column.${field}`)}
                    <select value={mapping[field] ?? -1} onChange={(event) => setMapping((current) => ({ ...current, [field]: field === 'price' && event.target.value === '-1' ? null : Number(event.target.value) }))}>
                      <option value={-1}>{t('transfer.noColumn')}</option>
                      {candidate.table[0].map((heading, index) => <option key={index} value={index}>{heading || t('transfer.unnamedColumn', { number: index + 1 })}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}
            {candidate ? (
              <div className="transfer-preview">
                <h3>{t('transfer.previewTitle')}</h3>
                {candidate.kind === 'json' ? <p>{t('transfer.sourceAndDestination', { source: candidate.backup.household.name, destination: householdName })}</p> : <p>{t('transfer.csvRows', { count: candidate.table.length - 1 })}</p>}
                {preview?.error ? <p className="form-error" role="alert">{t(`transfer.previewErrors.${preview.error.split(':')[0]}`, { row: preview.error.split(':')[1], defaultValue: t('transfer.invalidFile') })}</p> : preview ? (
                  <>
                    <dl className="transfer-counts">
                      <div><dt>{t('transfer.newItems')}</dt><dd>{preview.summary.newItems}</dd></div>
                      <div><dt>{t('transfer.newPurchases')}</dt><dd>{preview.summary.newPurchases}</dd></div>
                      <div><dt>{t('transfer.exactDuplicates')}</dt><dd>{preview.summary.exactDuplicates}</dd></div>
                      <div><dt>{t('transfer.idConflicts')}</dt><dd>{preview.summary.idConflicts}</dd></div>
                      <div><dt>{t('transfer.likelyDuplicates')}</dt><dd>{preview.summary.likelyDuplicates}</dd></div>
                      <div><dt>{t('transfer.expired')}</dt><dd>{preview.summary.expired}</dd></div>
                    </dl>
                    {candidate.kind === 'csv' && preview.rows ? <ul className="transfer-samples">{preview.rows.slice(0, 5).map((row, index) => <li key={index}>{row.itemName} · {row.purchasedOn} · {formatPrice(row.priceMinor, snapshot.household.currency, language) ?? t('history.noPrice')}</li>)}</ul> : null}
                    {preview.summary.idConflicts ? <p className="form-error" role="alert">{t('transfer.conflictsBlocked')}</p> : null}
                    {preview.summary.likelyDuplicates > 0 ? <label className="transfer-choice"><input type="checkbox" checked={includeLikely} onChange={(event) => setIncludeLikely(event.target.checked)} />{t('transfer.includeLikely')}</label> : null}
                    {sourceDifferent ? <label className="transfer-choice"><input type="checkbox" checked={confirmDifferent} onChange={(event) => setConfirmDifferent(event.target.checked)} />{t('transfer.confirmDifferent')}</label> : null}
                    <button className="button button-primary" type="button" disabled={busy || preview.summary.idConflicts > 0 || (sourceDifferent && !confirmDifferent)} onClick={() => { void commit(); }}>{busy ? t('transfer.saving') : t('transfer.importButton')}</button>
                  </>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {success ? <p className="success-note" role="status">{success}</p> : null}
    </div>
  );
}
