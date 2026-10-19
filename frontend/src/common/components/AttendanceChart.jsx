export default function AttendanceChart({ data = [], title }) {
  const max = Math.max(1, ...data.map(d => d.present));
  return <section className="attendance-chart" aria-label={title}>
    <h2>{title}</h2>
    {!data.length ? <p>No attendance records found.</p> : <>
      <p>Present students on each recorded date. Hover over a bar for its count.</p>
      <div style={{ display: 'flex', gap: 6, alignItems: 'end', height: 190, overflowX: 'auto', padding: '12px 0' }}>
        {data.map(d => <div key={d.date} style={{ flex: '1 0 24px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'end', alignItems: 'center' }} title={`${d.date}: ${d.present} present, ${d.absent} absent`}>
          <span style={{ fontSize: 11, color: '#1B3A6B' }}>{d.present}</span>
          <div aria-hidden="true" style={{ height: `${Math.max(1, d.present / max * 125)}px`, background: '#3D5A80', width: '75%', maxWidth: 44, borderRadius: '4px 4px 0 0' }} />
          <small style={{ fontSize: 10, color: '#3D5A80', whiteSpace: 'nowrap' }}>{d.date.slice(5)}</small>
        </div>)}
      </div>
      <details><summary>View attendance data</summary><table><thead><tr><th>Date</th><th>Present</th><th>Absent</th></tr></thead><tbody>{data.map(d => <tr key={d.date}><td>{d.date}</td><td>{d.present}</td><td>{d.absent}</td></tr>)}</tbody></table></details>
    </>}
  </section>;
}
