export default function AdminLoadState({ loading, error, refresh }) {
  return <div className="admin-card" role={error ? 'alert' : 'status'}>
    <p>{loading ? 'Loading transportation data…' : error}</p>
    {error && <button type="button" className="admin-btn admin-btn-secondary" onClick={refresh}>Retry</button>}
  </div>;
}
