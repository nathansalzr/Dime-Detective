import { Link } from 'react-router';

// A dashboard tile. With `to` it's a working link; without it, a labeled
// "coming soon" card that can't be clicked, so the UI never pretends a
// feature exists before it's built.
export default function FeatureCard({ icon, title, description, to, comingIn }) {
  const body = (
    <>
      <span className="feature-card__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="feature-card__title">{title}</span>
      <span className="feature-card__desc">{description}</span>
      {comingIn && <span className="badge">Coming in {comingIn}</span>}
    </>
  );

  if (to) {
    return (
      <Link to={to} className="card feature-card feature-card--active">
        {body}
      </Link>
    );
  }

  return (
    <div className="card feature-card feature-card--soon" aria-disabled="true">
      {body}
    </div>
  );
}
