// What a part of a page shows before its data arrives (T38): "Loading…", then
// "Still loading…" if the server is slow, or the error with a Try again button.
// The button is disabled while a retry is running, so a double-click can't send
// the same request twice.
export default function LoadNotice({ loading, slow, error, retry }) {
  if (error) {
    return (
      <div className="load-notice">
        <p className="error-text" role="alert">
          {error}
        </p>
        <button type="button" className="btn btn--ghost btn--small" onClick={retry} disabled={loading}>
          {loading ? 'Trying again…' : 'Try again'}
        </button>
      </div>
    );
  }
  if (loading) {
    return (
      <p className="muted" role="status">
        {slow ? 'Still loading… this is taking longer than usual.' : 'Loading…'}
      </p>
    );
  }
  return null;
}
