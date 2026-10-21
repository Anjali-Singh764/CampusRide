import { useEffect, useState } from 'react';
import useLiveRefresh from '../../common/hooks/useLiveRefresh';
import StatCard from '../components/StatCard';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import Icon from '../../common/components/Icon';
import api, { getApiError } from '../../common/services/api';
import { useAdminToast } from '../context/AdminToastContext';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export default function ViewAttendance() {
  const liveTick = useLiveRefresh();
  const { showToast } = useAdminToast();
  const [filters, setFilters] = useState({ date: today(), busId: '', routeId: '', search: '' });
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  function change(name, value) { setPage(1); setFilters(previous => ({ ...previous, [name]: value })); }
  useEffect(() => {
    const timer = setTimeout(() => { setPage(1); setFilters(previous => previous.search === searchInput ? previous : ({ ...previous, search: searchInput })); }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    api.get('/admin/attendance/records', { params: { ...filters, page, limit: 50 }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data); })
      .catch(e => { if (!controller.signal.aborted) setError(getApiError(e, 'attendance')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, page, liveTick, reload]);
  const summary = result?.summary || {};
  const options = result?.options || { buses: [], routes: [] };
  const rows = result?.data || [];
  async function download() {
    if (exporting) return;
    setExporting(true);
    try {
      const [{ data }, { downloadAttendanceReport }] = await Promise.all([
        api.get('/admin/attendance/records', { params: { ...filters, export: true }, timeout: 60000 }),
        import('../../common/services/attendanceReport'),
      ]);
      downloadAttendanceReport(data.data, { date: filters.date || 'All dates', bus: options.buses.find(b => b._id === filters.busId)?.busNumber || 'All', route: options.routes.find(r => r._id === filters.routeId)?.routeName || 'All' });
      showToast('Attendance report downloaded.', 'success');
    } catch { showToast('Could not export attendance. Please try again.', 'error'); }
    finally { setExporting(false); }
  }
  const columns = [
    { title: 'Student', key: 'student', render: (value, row) => <div><strong>{value}</strong><div style={{ fontSize: 12 }}>{row.enrollmentNumber}</div></div> },
    { title: 'Bus Pass ID', key: 'busPassId', render: value => <code>{value}</code> },
    { title: 'Bus', key: 'bus' }, { title: 'Route', key: 'route' }, { title: 'Driver', key: 'driver' }, { title: 'Date', key: 'date' },
    { title: 'Status', key: 'status', render: value => <StatusBadge status={value} /> },
    { title: 'All-time Attendance', key: 'attendanceRate', render: value => <strong>{value}%</strong> },
  ];
  return <div className="admin-page-container" aria-busy={loading}>
    <div className="admin-page-header"><div className="admin-page-header-text"><h1>Attendance</h1><p>Daily student boarding logs and transit verification.</p></div><div className="admin-page-actions">
      <button type="button" className="admin-btn admin-btn-primary" onClick={download} disabled={loading || searchInput !== filters.search || exporting || Boolean(error) || !result?.pagination.total}><Icon name="download" size={16} />{exporting ? 'Preparing report…' : 'Download PDF Report'}</button>
    </div></div>
    <div className="admin-stat-grid">
      <StatCard title="Today's Present Students" value={summary.todayPresent ?? '—'} subtitle="Boarded buses today" icon="clipboard-check" />
      <StatCard title="Total Records" value={summary.totalRecords ?? '—'} subtitle="Historical boarding logs" icon="file-text" />
      <StatCard title="Attendance Rate" value={summary.todayRate === undefined ? '—' : summary.todayRate + '%'} subtitle="Today's recorded turnout ratio" icon="users" />
    </div>
    <div className="admin-controls-bar"><div className="admin-filters-group">
      <div className="admin-search-input-wrap"><Icon name="search" size={16} /><input type="search" aria-label="Search attendance" placeholder="Search Student, Pass ID, Driver..." value={searchInput} onChange={e => setSearchInput(e.target.value)} /></div>
      <input type="date" className="admin-form-input" style={{ width: 'auto' }} aria-label="Filter by date" value={filters.date} onChange={e => change('date', e.target.value)} />
      <select className="admin-filter-select" aria-label="Filter by bus" value={filters.busId} onChange={e => change('busId', e.target.value)}><option value="">All Buses</option>{options.buses.map(bus => <option key={bus._id} value={bus._id}>{bus.busNumber}</option>)}</select>
      <select className="admin-filter-select" aria-label="Filter by route" value={filters.routeId} onChange={e => change('routeId', e.target.value)}><option value="">All Routes</option>{options.routes.map(route => <option key={route._id} value={route._id}>{route.routeName}</option>)}</select>
      {filters.date && <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => change('date', '')}>Clear Date</button>}
    </div></div>
    {error && <div className="admin-card" role="alert"><p>{error}</p><button type="button" className="admin-btn admin-btn-secondary" onClick={() => setReload(n => n + 1)}>Try again</button></div>}
    {loading && <p role="status">Updating attendance records…</p>}
    {!result && loading ? null : <div style={{ opacity: loading ? 0.5 : 1 }}><DataTable columns={columns} data={rows} keyField="id" emptyMessage="No attendance records found." emptySubtitle="Try another date or adjust your filters." /></div>}
    {result && <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 16 }}>
      <button type="button" className="admin-btn admin-btn-secondary" disabled={loading || page <= 1} onClick={() => setPage(n => n - 1)}>Previous</button>
      <span aria-live="polite">Page {page} of {Math.max(1, result.pagination.pages)} · {result.pagination.total} matching records</span>
      <button type="button" className="admin-btn admin-btn-secondary" disabled={loading || page >= result.pagination.pages} onClick={() => setPage(n => n + 1)}>Next</button>
    </div>}
  </div>;
}
