import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import AdminModal from './AdminModal';
import { api } from '../services/adminApi';
import { getApiError } from '../../common/services/api';

export default function DriverTransportActions({ driver, routes, onSaved }) {
  const [mode, setMode] = useState('');
  const [routeId, setRouteId] = useState('');
  const [operation, setOperation] = useState('assign');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [passengers, setPassengers] = useState(null);
  const selected = routes.find(r => r.id === routeId);
  const other = selected?.assignedDriver && selected.assignedDriver._id !== driver.id ? selected.assignedDriver : null;
  const oldRoute = driver.assignedRoute;
  useEffect(() => {
    if (mode !== 'students') return;
    const controller = new AbortController();
    setPassengers(null); setError('');
    api.get('/admin/drivers/' + driver.id + '/students', { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setPassengers(res.data.data); })
      .catch(e => { if (!controller.signal.aborted) setError(getApiError(e)); });
    return () => controller.abort();
  }, [mode, driver.id]);
  async function save() {
    if (busy || !selected || !confirmed) return;
    setBusy(true); setError('');
    try {
      await api.put('/admin/drivers/' + driver.id + '/route', {
        routeId, mode: other ? operation : 'assign', expectedRouteId: oldRoute?._id || '', expectedDriverId: selected.assignedDriver?._id || '',
      });
      setMode(''); onSaved();
    } catch (e) { setError(e.response?.status === 409 ? e.response.data.message : getApiError(e)); }
    finally { setBusy(false); }
  }
  return <>
    <button className="admin-btn admin-btn-secondary admin-btn-sm" type="button" onClick={() => { setMode('route'); setRouteId(''); setConfirmed(false); setError(''); }}>Assign / change route</button>
    <button className="admin-btn admin-btn-secondary admin-btn-sm" type="button" onClick={() => { setMode('students'); setError(''); }}>Students</button>
    {mode === 'route' && createPortal(<AdminModal open title={'Route assignment · ' + driver.name} onClose={() => { if (!busy) setMode(''); }} size="md">
      <p>Current route: <strong>{oldRoute?.routeName || 'Unassigned'}</strong> · Bus: {driver.assignedBus}</p>
      <div className="admin-form-group"><label className="admin-form-label" htmlFor={'route-' + driver.id}>Destination route</label>
        <select id={'route-' + driver.id} className="admin-form-select" value={routeId} disabled={busy} onChange={e => { setRouteId(e.target.value); setConfirmed(false); setOperation(oldRoute ? 'swap' : 'replace'); }}>
          <option value="">Choose a route and its bus</option>
          {routes.filter(r => r.status === 'Active' && r.assignedBusId && r.assignedBus?.status === 'active' && r.id !== oldRoute?._id).map(r => <option key={r.id} value={r.id}>{r.routeCode} · {r.routeName} · Bus {r.assignedBus?.busNumber}{r.assignedDriver ? ' · ' + r.assignedDriver.name : ' · Unassigned'}</option>)}
        </select>
      </div>
      {other && <div className="admin-form-group"><label className="admin-form-label" htmlFor={'operation-' + driver.id}>This route is assigned to {other.name}</label>
        <select id={'operation-' + driver.id} className="admin-form-select" value={operation} disabled={busy} onChange={e => { setOperation(e.target.value); setConfirmed(false); }}>
          {oldRoute && <option value="swap">Swap drivers between both routes</option>}
          <option value="replace">Replace driver; leave {other.name} unassigned</option>
        </select>
      </div>}
      {selected && <div style={{ padding: 16, background: '#eff6ff', borderRadius: 12, marginBottom: 16 }}>
        <p><strong>{driver.name}</strong> will drive <strong>{selected.routeName}</strong>, bus {selected.assignedBus?.busNumber}.</p>
        {other && <p>{operation === 'swap' ? `${other.name} will move to ${oldRoute?.routeName}, bus ${driver.assignedBus}.` : `${other.name} will be unassigned.`}</p>}
        {oldRoute && (!other || operation !== 'swap') && <p>{oldRoute.routeName} will need a replacement driver.</p>}
        <p>Students, permanent passes and past attendance stay with their existing routes.</p>
        <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} /> I have reviewed these assignment changes.</label>
      </div>}
      {error && <p role="alert" className="admin-form-error">{error}</p>}
      <button type="button" className="admin-btn admin-btn-primary" disabled={busy || !selected || !confirmed || driver.status !== 'Active'} onClick={save}>{busy ? 'Saving…' : 'Save assignment'}</button>
    </AdminModal>, document.body)}
    {mode === 'students' && createPortal(<AdminModal open title={'Allocated students · ' + driver.name} size="lg" onClose={() => setMode('')}>
      {error ? <p role="alert">{error}</p> : !passengers ? <p role="status">Loading current allocation…</p> : <>
        <p>{passengers.driver.assignedRoute?.routeName || 'No assigned route'} · {passengers.students.length} students · Attendance: {passengers.date}</p>
        {!passengers.students.length ? <p>No active students allocated to this driver’s bus and route.</p> : <div style={{ overflowX: 'auto' }}><table className="admin-table"><thead><tr><th>Student</th><th>Enrollment</th><th>Pass</th><th>Pickup</th><th>Today</th></tr></thead><tbody>
          {passengers.students.map(a => <tr key={a._id}><td>{a.student.name}</td><td>{a.student.studentId}</td><td>{a.busPassId}</td><td>{a.pickupPoint?.name}</td><td>{a.todayStatus === 'present' ? 'Boarded' : a.todayStatus === 'absent' ? 'Absent' : 'Pending'}</td></tr>)}
        </tbody></table></div>}
      </>}
    </AdminModal>, document.body)}
  </>;
}
