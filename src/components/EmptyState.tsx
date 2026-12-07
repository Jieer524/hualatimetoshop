import { Link } from 'react-router';

interface EmptyStateProps {
  eyebrow: string;
  title: string;
  body: string;
  action?: {
    label: string;
    to: string;
  };
}

export default function EmptyState({ eyebrow, title, body, action }: EmptyStateProps) {
  return (
    <section className="empty-state" aria-labelledby="empty-state-title">
      <span className="eyebrow">{eyebrow}</span>
      <div className="empty-state-art" aria-hidden="true">
        <span className="empty-state-ring" />
        <span className="empty-state-dot" />
      </div>
      <h2 id="empty-state-title">{title}</h2>
      <p>{body}</p>
      {action ? <Link className="button button-primary" to={action.to}>{action.label}</Link> : null}
    </section>
  );
}
