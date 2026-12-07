import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface HouseholdPageProps {
  householdName: string;
  onSelectHousehold: (name: string) => Promise<boolean>;
}

export default function HouseholdPage({ householdName, onSelectHousehold }: HouseholdPageProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(householdName);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = name.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (!cleaned || cleaned.length > 60) {
      setError(true);
      return;
    }
    setError(false);
    setSaving(true);
    const opened = await onSelectHousehold(cleaned);
    setSaving(false);
    if (opened) setName(cleaned);
  }

  return (
    <div className="page-content">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <span className="eyebrow">{t('household.eyebrow')}</span>
          <h1 id="home-title">{householdName ? t('household.titleSelected', { name: householdName }) : t('household.titleEmpty')}</h1>
          <p className="lead">{t(householdName ? 'household.introSelected' : 'household.introEmpty')}</p>
          {householdName ? (
            <div className="selected-household">
              <span>{t('household.currentLabel')}</span>
              <strong>{householdName}</strong>
            </div>
          ) : null}
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <div className="illustration-bag">
            <span className="illustration-handle" />
            <span className="illustration-clock"><span /></span>
          </div>
          <span className="illustration-orbit orbit-one" />
          <span className="illustration-orbit orbit-two" />
        </div>
      </section>

      <div className="home-grid">
        <section className="panel form-panel" aria-labelledby="household-form-title">
          <div className="panel-heading">
            <h2 id="household-form-title">{t('household.formTitle')}</h2>
            <p>{t('household.formDescription')}</p>
          </div>
          <form onSubmit={submit} noValidate>
            <label htmlFor="household-name">{t('household.nameLabel')}</label>
            <div className="form-row">
              <input
                id="household-name"
                name="householdName"
                type="text"
                autoComplete="off"
                maxLength={60}
                value={name}
                onChange={(event) => { setName(event.target.value); setError(false); }}
                placeholder={t('household.namePlaceholder')}
                aria-invalid={error}
                aria-describedby={error ? 'household-name-error' : undefined}
              />
              <button className="button button-primary" type="submit" disabled={saving}>{t('household.openButton')}</button>
            </div>
            {error ? <p className="form-error" id="household-name-error" role="alert">{t('household.nameError')}</p> : null}
          </form>
        </section>

        <aside className="panel privacy-panel" aria-labelledby="privacy-title">
          <span className="privacy-mark" aria-hidden="true">i</span>
          <div>
            <h2 id="privacy-title">{t('household.privacyTitle')}</h2>
            <p>{t('household.privacyBody')}</p>
          </div>
        </aside>
      </div>

      <section className="feature-grid" aria-label={t('household.featuresLabel')}>
        <div className="feature-card feature-card-mint">
          <h3>{t('household.featureHistoryTitle')}</h3>
          <p>{t('household.featureHistoryBody')}</p>
        </div>
        <div className="feature-card feature-card-peach">
          <h3>{t('household.featurePatternsTitle')}</h3>
          <p>{t('household.featurePatternsBody')}</p>
        </div>
        <div className="feature-card feature-card-blue">
          <h3>{t('household.featureAlertsTitle')}</h3>
          <p>{t('household.featureAlertsBody')}</p>
        </div>
      </section>
    </div>
  );
}
