export default function MetricChart({ title, items = [], note }) {
  const max = Math.max(1, ...items.map(item => item.value || 0));
  return <section aria-label={title} style={{ background: '#fff', border: '1px solid #cde1f2', borderRadius: 16, padding: 20, marginBottom: 20, minWidth: 0 }}>
    <h2 style={{ fontSize: 17, color: '#173358', marginBottom: 14 }}>{title}</h2>
    {note && <p style={{ fontSize: 12, color: '#526780', marginBottom: 14 }}>{note}</p>}
    {!items.length ? <p>No records available.</p> : <div style={{ display: 'grid', gap: 12 }}>
      {items.map((item, index) => <div key={item.label}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, marginBottom: 4 }}><span>{item.label}</span><strong>{item.value || 0}</strong></div>
        <div aria-hidden="true" style={{ background: '#edf3f9', height: 12, borderRadius: 8, overflow: 'hidden' }}><div style={{ width: `${(item.value || 0) / max * 100}%`, height: '100%', borderRadius: 8, background: item.color || ['#2563eb', '#059669', '#d97706', '#be123c'][index % 4] }} /></div>
      </div>)}
    </div>}
  </section>;
}
