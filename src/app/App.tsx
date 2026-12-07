import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import AppRoutes from './routes';
import { setLanguage } from './i18n';
import { readHouseholdSelection, saveHouseholdSelection } from '../lib/householdSelection';
import { subscriptionUsesCurrentKey } from '../lib/push';
import { apiConfigured, createPurchase, deletePurchase, HouseholdApiError, importBackup, importCsv, loadHousehold, registerPush, setItemAlert, updatePurchase } from '../lib/api';
import type { CreatePurchaseInput, HouseholdSnapshot, PurchaseInput } from '../contracts/api';
import type { CsvImportRow, HouseholdBackup } from '../contracts/backup';

const navigation = [
  { to: '/', key: 'navigation.household', end: true },
  { to: '/history', key: 'navigation.history' },
  { to: '/items', key: 'navigation.items' },
  { to: '/settings', key: 'navigation.settings' },
] as const;

export default function App() {
  const { t, i18n } = useTranslation();
  const [householdName, setHouseholdName] = useState(readHouseholdSelection);
  const [snapshot, setSnapshot] = useState<HouseholdSnapshot | null>(null);
  const [loading, setLoading] = useState(() => apiConfigured && Boolean(readHouseholdSelection()));
  const [apiError, setApiError] = useState(false);
  const [reload, setReload] = useState(0);
  const snapshotEpoch = useRef(0);
  const writeInFlight = useRef(false);
  const language = i18n.resolvedLanguage === 'zh-CN' ? 'zh-CN' : 'en';

  useEffect(() => {
    if (!apiConfigured || !householdName || !import.meta.env.VITE_VAPID_PUBLIC_KEY ||
      !('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    let active = true;
    void navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => active && subscription && subscriptionUsesCurrentKey(subscription) ? registerPush(householdName, subscription, language) : null)
      .catch(() => { /* Device can retry from Settings when the service returns. */ });
    return () => { active = false; };
  }, [householdName, language]);

  useEffect(() => {
    if (!apiConfigured || !householdName) return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || writeInFlight.current || document.visibilityState === 'hidden') return;
      busy = true;
      const startedAt = snapshotEpoch.current;
      setLoading(true);
      try {
        const data = await loadHousehold(householdName, false, controller.signal);
        if (!controller.signal.aborted && startedAt === snapshotEpoch.current) { setSnapshot(data); setApiError(false); }
      } catch {
        if (!controller.signal.aborted && startedAt === snapshotEpoch.current) setApiError(true);
      } finally {
        busy = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [householdName, reload]);

  async function selectHousehold(name: string): Promise<boolean> {
    if (apiConfigured) {
      snapshotEpoch.current += 1;
      setLoading(true);
      try {
        const data = await loadHousehold(name, true);
        setSnapshot(data);
        setApiError(false);
      } catch {
        setApiError(true);
        setLoading(false);
        return false;
      }
      setLoading(false);
    }
    setHouseholdName(saveHouseholdSelection(name));
    return true;
  }

  async function runWrite(write: () => Promise<HouseholdSnapshot>): Promise<void> {
    if (writeInFlight.current) throw new HouseholdApiError('busy', 'Another change is being saved');
    writeInFlight.current = true;
    snapshotEpoch.current += 1;
    const writeEpoch = snapshotEpoch.current;
    try {
      const data = await write();
      if (writeEpoch === snapshotEpoch.current) {
        setSnapshot(data);
        setApiError(false);
      }
    } finally {
      writeInFlight.current = false;
    }
  }

  function onCreatePurchase(input: CreatePurchaseInput): Promise<void> {
    return runWrite(() => createPurchase(householdName, input));
  }

  function onUpdatePurchase(purchaseId: string, input: PurchaseInput): Promise<void> {
    return runWrite(() => updatePurchase(householdName, purchaseId, input));
  }

  function onDeletePurchase(purchaseId: string): Promise<void> {
    return runWrite(() => deletePurchase(householdName, purchaseId));
  }

  function onSetItemAlert(itemId: string, alertsEnabled: boolean): Promise<void> {
    return runWrite(() => setItemAlert(householdName, itemId, alertsEnabled));
  }

  function onImportBackup(backup: HouseholdBackup, includeLikely: boolean): Promise<void> {
    return runWrite(() => importBackup(householdName, backup, includeLikely));
  }

  function onImportCsv(rows: CsvImportRow[], includeLikely: boolean): Promise<void> {
    return runWrite(() => importCsv(householdName, rows, includeLikely));
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="TimeToShop">
          <img src="/icons/icon.svg" alt="" width="46" height="46" />
          <span><strong>TimeToShop</strong><small>{t('brand.tagline')}</small></span>
        </NavLink>
        <nav className="sidebar-nav" aria-label={t('navigation.label')}>
          {navigation.map(({ to, key, ...rest }) => (
            <NavLink key={to} to={to} end={'end' in rest ? rest.end : false} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-note">
          <span>{t('header.currentHousehold')}</span>
          <strong>{householdName || t('header.noHousehold')}</strong>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <NavLink to="/" className="mobile-brand" aria-label="TimeToShop">
            <img src="/icons/icon.svg" alt="" width="34" height="34" />
            <strong>TimeToShop</strong>
          </NavLink>
          <div className="topbar-spacer" />
          <span className="topbar-household">{householdName || t('header.noHousehold')}</span>
          <div className="header-language" role="group" aria-label={t('header.language')}>
            <button type="button" aria-pressed={language === 'en'} className={language === 'en' ? 'active' : ''} onClick={() => { void setLanguage('en'); }}>EN</button>
            <button type="button" aria-pressed={language === 'zh-CN'} className={language === 'zh-CN' ? 'active' : ''} onClick={() => { void setLanguage('zh-CN'); }}>中文</button>
          </div>
        </header>

        <main id="main-content">
          {!apiConfigured ? <div className="preview-note" role="status">{t('preview')}</div> : null}
          {apiConfigured && apiError ? <div className="service-note" role="alert">{t('service.error')} {householdName ? <button type="button" onClick={() => setReload((value) => value + 1)}>{t('service.retry')}</button> : null}</div> : null}
          {apiConfigured && loading ? <div className="service-note" role="status">{t('service.loading')}</div> : null}
          <AppRoutes householdName={householdName} onSelectHousehold={selectHousehold} snapshot={snapshot} loading={loading} apiError={apiError} onCreatePurchase={onCreatePurchase} onUpdatePurchase={onUpdatePurchase} onDeletePurchase={onDeletePurchase} onSetItemAlert={onSetItemAlert} onImportBackup={onImportBackup} onImportCsv={onImportCsv} />
        </main>
      </div>

      <nav className="bottom-nav" aria-label={t('navigation.label')}>
        {navigation.map(({ to, key, ...rest }) => (
          <NavLink key={to} to={to} end={'end' in rest ? rest.end : false} className={({ isActive }) => `bottom-link${isActive ? ' active' : ''}`}>
            {t(key)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
