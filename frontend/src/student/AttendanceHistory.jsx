import useLiveRefresh from "../common/hooks/useLiveRefresh";
import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import { getApiError } from "../common/services/api";

export default function AttendanceHistory() {
  const liveTick = useLiveRefresh();
  const [attendanceRecords, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    apiRequest('/students/attendance', { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setRecords(res.data.map(r => ({ ...r, date: new Date(r.date).toLocaleDateString('en-IN', { timeZone: 'UTC' }), bus: r.bus?.busNumber || '—', route: r.route?.routeName || '—', status: r.status === 'present' ? 'Present' : 'Absent' }))); })
      .catch(e => { if (!controller.signal.aborted) setError(getApiError(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision, liveTick]);
  if (loading) return <p role="status">Loading attendance…</p>;
  if (error) return <div className="panel" role="alert"><p>{error}</p><button className="primary-button" onClick={() => setRevision(v => v + 1)}>Retry</button></div>;

  const presentCount = attendanceRecords.filter(
    (record) => record.status === "Present"
  ).length;

  const attendancePercentage = Math.round(
    (presentCount / (attendanceRecords.length || 1)) * 100
  );

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>Attendance History</h1>
      <p className="muted">
        View your bus attendance recorded by the driver.
      </p>

      <section className="cards attendance-summary">
        <div className="card">
          <div className="card-icon">✓</div>
          <p>Total Present</p>
          <h3>{presentCount}</h3>
        </div>

        <div className="card">
          <div className="card-icon">×</div>
          <p>Total Absent</p>
          <h3>{attendanceRecords.length - presentCount}</h3>
        </div>

        <div className="card">
          <div className="card-icon">%</div>
          <p>Attendance Rate</p>
          <h3>{attendancePercentage}%</h3>
        </div>
      </section>

      <div className="panel attendance-panel">
        <h2>Attendance Records</h2>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Bus Number</th>
                <th>Route</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {!attendanceRecords.length && <tr><td colSpan={4}>No attendance records found.</td></tr>}
              {attendanceRecords.map((record) => (
                <tr key={record._id}>
                  <td>{record.date}</td>
                  <td>{record.bus}</td>
                  <td>{record.route}</td>
                  <td>
                    <span
                      className={
                        record.status === "Present"
                          ? "attendance-status present"
                          : "attendance-status absent"
                      }
                    >
                      {record.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}