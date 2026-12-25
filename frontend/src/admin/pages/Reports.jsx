import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useEffect, useState } from 'react';
import StatCard from '../components/StatCard';
import DataTable from '../components/DataTable';
import Icon from '../../common/components/Icon';
import useAdminData from '../services/useAdminData';
import AdminLoadState from '../components/AdminLoadState';
import { api } from '../services/adminApi';
import { getApiError } from '../../common/services/api';
import { useAdminToast } from '../context/AdminToastContext';

export default function Reports() {
  const { showToast } = useAdminToast();
  const { data: { buses, routes }, loading, error, refresh } = useAdminData('buses,routes');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [reportLoading, setReportLoading] = useState(true);
  const [params, setParams] = useState(() => ({ type: 'monthly', month: Number(today.slice(5,7)), year: Number(today.slice(0,4)) }));
  useEffect(() => {
    const controller = new AbortController();
    setReportLoading(true); setReportError('');
    api.get('/admin/reports', { params, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setReport(response.data.data); })
      .catch(e => { if (!controller.signal.aborted) setReportError(getApiError(e)); })
      .finally(() => { if (!controller.signal.aborted) setReportLoading(false); });
    return () => controller.abort();
  }, [params]);

  // Filter state
  const [reportType, setReportType] = useState('Monthly');
  const [selectedPeriod, setSelectedPeriod] = useState(today.slice(0,7));
  const [selectedBus, setSelectedBus] = useState('All');
  const [selectedRoute, setSelectedRoute] = useState('All');

  const reportGenerated = Boolean(report) && !reportLoading && !reportError;
  const activeReportMeta = { type: report?.type, period: report?.period.date || (report?.period.month ? report.period.year + '-' + String(report.period.month).padStart(2,'0') : report?.period.year), generatedAt: report?.generatedAt ? new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '' };
  const filteredRouteSummary = report?.routeSummary || [];
  const handleGenerateReport = e => {
    e.preventDefault();
    const period = reportType === 'Daily' ? { date: selectedPeriod } : reportType === 'Monthly' ? { month: Number(selectedPeriod.slice(5,7)), year: Number(selectedPeriod.slice(0,4)) } : { year: Number(selectedPeriod) };
    setParams({ type: reportType.toLowerCase(), ...period, ...(selectedBus !== 'All' ? { busId: selectedBus } : {}), ...(selectedRoute !== 'All' ? { routeId: selectedRoute } : {}) });
  };
  
const exportSummary = () => {
  if (!reportGenerated) return;

  const doc = new jsPDF();

  // Report heading
  doc.setFontSize(20);
  doc.text('CampusRide - Transport Report', 14, 20);

  doc.setFontSize(11);
  doc.text(`Report Type: ${report.type.toUpperCase()}`, 14, 30);

  const periodText = report.period?.month
    ? `Period: ${report.period.month}/${report.period.year}`
    : `Period: ${report.period?.year || 'N/A'}`;

  doc.text(periodText, 14, 37);
  doc.text(
    `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
    14,
    44
  );

  // Overall summary
  doc.setFontSize(14);
  doc.text('Overall Summary', 14, 56);

  autoTable(doc, {
    startY: 62,
    head: [['Metric', 'Value']],
    body: [
      ['Students Assigned', report.totals?.studentsAssigned ?? 0],
      ['Active Buses', report.totals?.activeBuses ?? 0],
      ['Total Buses', report.totals?.totalBuses ?? 0],
      ['Operating Routes', report.totals?.routesOperating ?? 0],
      ['Present', report.totals?.present ?? 0],
      ['Absent', report.totals?.absent ?? 0],
      ['Attendance Records', report.totals?.records ?? 0],
      ['Attendance Rate', `${report.totals?.attendanceRate ?? 0}%`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 110] },
  });

  // Route-wise summary
  doc.setFontSize(14);
  doc.text('Route-wise Summary', 14, doc.lastAutoTable.finalY + 14);

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 20,
    head: [[
      'Route',
      'Bus',
      'Passes',
      'Capacity',
      'Utilization',
      'Present',
      'Absent',
      'Attendance'
    ]],
    body: (report.routeSummary || []).map(route => [
      route.route,
      route.bus,
      route.totalPasses,
      route.capacity,
      route.utilization,
      route.present,
      route.absent,
      route.avgAttendance,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 110] },
    styles: { fontSize: 8 },
  });

  // Report note
  if (report.note) {
    doc.setFontSize(9);
    doc.text(
      doc.splitTextToSize(report.note, 180),
      14,
      doc.lastAutoTable.finalY + 12
    );
  }

  doc.save(`CampusRide-${report.type}-report.pdf`);

  showToast('PDF report downloaded successfully.', 'success');
};

  const columns = [
    {
      title: 'Transit Route',
      key: 'route',
      render: (val) => <strong>{val}</strong>,
    },
    { title: 'Allocated Bus', key: 'bus' },
    {
      title: 'Pass Holders',
      key: 'totalPasses',
      render: (val, row) => `${val} / ${row.capacity} seats`,
    },
    {
      title: 'Seat Utilization',
      key: 'utilization',
      render: (val) => (
        <span style={{ fontWeight: 600, color: 'var(--admin-blue-deep)' }}>
          {val}
        </span>
      ),
    },
    {
      title: 'Avg. Attendance Turnout',
      key: 'avgAttendance',
      render: (val) => (
        <span style={{ fontWeight: 600, color: 'var(--admin-success)' }}>
          {val}
        </span>
      ),
    },
  ];

  if (loading || error) return <AdminLoadState loading={loading} error={error} refresh={refresh} />;
  return (
    <div className="admin-page-container">
      {/* Header */}
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1>Reports</h1>
          <p>Fleet utilization, route capacities, and passenger transit analytics.</p>
        </div>
        <div className="admin-page-actions">
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            title="Download the displayed report" disabled={!reportGenerated}
            onClick={exportSummary}
          >
            <Icon name="download" size={16} />
            Export Summary
          </button>
        </div>
      </div>

      {/* Filter / Generator Form */}
      <div className="admin-card" style={{ marginBottom: '24px' }}>
        <form onSubmit={handleGenerateReport}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '16px',
              alignItems: 'end',
            }}
          >
            <div className="admin-form-group" style={{ margin: 0 }}>
              <label className="admin-form-label">Report Type</label>
              <select
                className="admin-form-select"
                value={reportType}
                onChange={e => { setReportType(e.target.value); setSelectedPeriod(e.target.value === 'Daily' ? today : e.target.value === 'Monthly' ? today.slice(0,7) : today.slice(0,4)); }}
              >
                <option value="Daily">Daily Report</option>
                <option value="Monthly">Monthly Report</option>
                <option value="Yearly">Yearly Report</option>
              </select>
            </div>

            <div className="admin-form-group" style={{ margin: 0 }}>
              <label className="admin-form-label">
                {reportType === 'Daily'
                  ? 'Select Date'
                  : reportType === 'Monthly'
                  ? 'Select Month'
                  : 'Select Calendar Year'}
              </label>
              {reportType === 'Daily' ? (
                <input
                  type="date"
                  className="admin-form-input"
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                />
              ) : reportType === 'Monthly' ? (
                <input
                  type="month"
                  className="admin-form-input"
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                />
              ) : (
                <select
                  className="admin-form-select"
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                >
                  {[0,1,2,3].map(offset => { const year = Number(today.slice(0,4)) - offset; return <option key={year} value={year}>{year}</option>; })}
                </select>
              )}
            </div>

            <div className="admin-form-group" style={{ margin: 0 }}>
              <label className="admin-form-label">Filter Bus (Optional)</label>
              <select
                className="admin-form-select"
                value={selectedBus}
                onChange={(e) => setSelectedBus(e.target.value)}
              >
                <option value="All">All Buses</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.busNumber}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-group" style={{ margin: 0 }}>
              <label className="admin-form-label">Filter Route (Optional)</label>
              <select
                className="admin-form-select"
                value={selectedRoute}
                onChange={(e) => setSelectedRoute(e.target.value)}
              >
                <option value="All">All Routes</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.routeName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="submit"
                className="admin-btn admin-btn-primary"
                style={{ width: '100%', height: '40px' }}
              >
                <Icon name="file-text" size={16} />
                Generate Report
              </button>
            </div>
          </div>
        </form>
      </div>

      {reportLoading && <p role="status">Loading report…</p>}
      {reportError && <div role="alert"><p>{reportError}</p><button className="admin-btn admin-btn-secondary" onClick={() => setParams({ ...params })}>Retry</button></div>}
      {/* Generated Report Content */}
      {reportGenerated && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '16px',
            }}
          >
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--admin-navy-darkest)' }}>
                {activeReportMeta.type} Transportation Summary ({activeReportMeta.period})
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--admin-text-secondary)' }}>
                Report calculated as of {activeReportMeta.generatedAt}
              </span>
            </div>
          </div>

          {/* Key Metrics */}
          <div className="admin-stat-grid">
            <StatCard
              title="Students Assigned"
              value={report.totals.studentsAssigned}
              subtitle="Active pass subscriptions"
              icon="graduation"
            />
            <StatCard
              title="Active Buses"
              value={`${report.totals.activeBuses} / ${report.totals.totalBuses}`}
              subtitle="Daily deployed fleet"
              icon="bus"
            />
            <StatCard
              title="Routes Operating"
              value={report.totals.routesOperating}
              subtitle="Scheduled university routes"
              icon="route"
            />
            <StatCard
              title="Attendance Turnout"
              value={report.totals.attendanceRate === null ? 'No records' : report.totals.attendanceRate + '%'}
              subtitle="Recorded attendance in selected period"
              icon="clipboard-check"
            />
          </div>

          <p>{report.note}</p>
          {/* Breakdown Table */}
          <div className="admin-card">
            <div className="admin-card-header">
              <h2 className="admin-card-title">Route & Vehicle Performance Breakdown</h2>
              <span className="admin-card-badge">Fleet Performance</span>
            </div>
            <DataTable
              columns={columns}
              data={filteredRouteSummary}
              keyField="id"
              emptyMessage="No route summary records found for selected filters."
            />
          </div>
        </>
      )}
    </div>
  );
}
