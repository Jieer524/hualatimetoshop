import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { setLanguage } from '../../app/i18n';
import type { LanguageCode } from '../../contracts/domain';
import { apiConfigured, registerPush, unregisterPush } from '../../lib/api';
import { subscriptionUsesCurrentKey, vapidPublicKeyBytes } from '../../lib/push';

interface SettingsPageProps {
  householdName: string;
}

export default function SettingsPage({ householdName }: SettingsPageProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'zh-CN' ? 'zh-CN' : 'en';
  const supported = Boolean(!import.meta.env.DEV && apiConfigured && import.meta.env.VITE_VAPID_PUBLIC_KEY &&
    typeof window !== 'undefined' && window.isSecureContext && 'Notification' in window &&
    'serviceWorker' in navigator && 'PushManager' in window);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supported) return;
    let active = true;
    void navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription())
      .then(async (subscription) => {
        if (subscription && subscriptionUsesCurrentKey(subscription) && householdName && Notification.permission === 'granted') {
          await registerPush(householdName, subscription, language);
        }
        if (active) setEnabled(Boolean(subscription && subscriptionUsesCurrentKey(subscription) && Notification.permission === 'granted'));
      })
      .catch(() => { if (active) { setEnabled(false); setMessage(t('settings.pushError')); } });
    return () => { active = false; };
  }, [supported, householdName, language, t]);

  async function enablePush() {
    if (!supported || !householdName) return;
    setBusy(true); setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setMessage(t('settings.pushDenied')); return; }
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription && !subscriptionUsesCurrentKey(subscription)) {
        await unregisterPush(householdName, subscription.endpoint);
        await subscription.unsubscribe();
        subscription = null;
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidPublicKeyBytes() });
      }
      await registerPush(householdName, subscription, language);
      setEnabled(true); setMessage(t('settings.pushEnabled'));
    } catch { setMessage(t('settings.pushError')); }
    finally { setBusy(false); }
  }

  async function disablePush() {
    if (!supported || !householdName) return;
    setBusy(true); setMessage('');
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await unregisterPush(householdName, subscription.endpoint);
        await subscription.unsubscribe();
      }
      setEnabled(false); setMessage(t('settings.pushDisabled'));
    } catch { setMessage(t('settings.pushError')); }
    finally { setBusy(false); }
  }

  function chooseLanguage(value: LanguageCode) {
    void setLanguage(value);
  }

  return (
    <div className="page-content standard-page">
      <div className="page-heading">
        <span className="eyebrow">{t('settings.eyebrow')}</span>
        <h1>{t('settings.title')}</h1>
        <p className="lead">{t('settings.description')}</p>
      </div>

      <div className="settings-stack">
        <section className="panel settings-panel" aria-labelledby="language-title">
          <div>
            <h2 id="language-title">{t('settings.languageTitle')}</h2>
            <p>{t('settings.languageDescription')}</p>
          </div>
          <div className="segmented-control" role="group" aria-label={t('settings.languageTitle')}>
            <button type="button" className={language === 'en' ? 'active' : ''} aria-pressed={language === 'en'} onClick={() => chooseLanguage('en')}>{t('settings.english')}</button>
            <button type="button" className={language === 'zh-CN' ? 'active' : ''} aria-pressed={language === 'zh-CN'} onClick={() => chooseLanguage('zh-CN')}>{t('settings.chinese')}</button>
          </div>
        </section>

        <section className="panel settings-panel" aria-labelledby="household-settings-title">
          <div>
            <h2 id="household-settings-title">{t('settings.householdTitle')}</h2>
            <p>{householdName ? t('settings.householdDescription') : t('settings.notSelected')}</p>
          </div>
          {householdName ? (
            <dl className="settings-facts">
              <div><dt>{t('household.currentLabel')}</dt><dd>{householdName}</dd></div>
              <div><dt>{t('settings.currency')}</dt><dd>MYR</dd></div>
              <div><dt>{t('settings.timezone')}</dt><dd>Asia/Kuala_Lumpur</dd></div>
            </dl>
          ) : null}
        </section>

        <section className="panel settings-panel" aria-labelledby="notification-settings-title">
          <div>
            <h2 id="notification-settings-title">{t('settings.notificationsTitle')}</h2>
            <p>{t('settings.notificationsDescription')}</p>
          </div>
          <div className="push-control">
            <p>{!householdName ? t('settings.notSelected') : !supported ? t('settings.pushUnavailable') : enabled ? t('settings.pushOn') : t('settings.pushOff')}</p>
            {supported && householdName ? <button type="button" className="button button-primary" disabled={busy} onClick={() => { void (enabled ? disablePush() : enablePush()); }}>{busy ? t('settings.pushSaving') : enabled ? t('settings.pushDisable') : t('settings.pushEnable')}</button> : null}
            {message ? <p role="status">{message}</p> : null}
          </div>
        </section>
        <section className="panel settings-panel" aria-labelledby="transfer-settings-title">
          <div>
            <h2 id="transfer-settings-title">{t('settings.transferTitle')}</h2>
            <p>{t('settings.transferDescription')}</p>
          </div>
          <Link className="button button-secondary" to="/transfer">{t('settings.transferLink')}</Link>
        </section>
      </div>
    </div>
  );
}
