import useLiveRefresh from "../common/hooks/useLiveRefresh";
import MetricChart from "../common/components/MetricChart";
import { useState, useEffect } from "react";
import AttendanceHistory from "./AttendanceHistory";
import TransportRequestStatus from "./TransportRequestStatus";
import { useAuth } from "../common/context/AuthContext";
import { apiRequest } from "./api";
import "./styles.css";
import { getApiError } from "../common/services/api";
import AttendanceChart from "../common/components/AttendanceChart";

export default function StudentApp() {
  const liveTick = useLiveRefresh();
  const { user, logout } = useAuth();
  const [page, setPage] = useState("dashboard");

  // Full profile from backend
  const [profile, setProfile] = useState({
    name: user?.name || "",
    email: user?.email || "",
    enrollment: "",
    phone: "",
    department: "",
    semester: "",
  });

  // Live data from backend
  const [dashData, setDashData]     = useState(null);
  const [transportReq, setTransportReq] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);

  // Fetch all student data on mount
  useEffect(() => {
    let cancelled = false;
    async function fetchAll() {
      setLoadError("");
      try {
        const [profileRes, dashRes, reqRes] = await Promise.allSettled([
          apiRequest("/students/profile"),
          apiRequest("/students/dashboard"),
          apiRequest("/students/transport-request"),
        ]);

        if (cancelled) return;
        for (const result of [profileRes, dashRes]) if (result.status === 'rejected') throw result.reason;
        if (reqRes.status === 'rejected' && reqRes.reason.response?.status !== 404) throw reqRes.reason;

        if (profileRes.status === "fulfilled" && profileRes.value?.success) {
          const d = profileRes.value.data;
          setProfile({
            name: d.name || "",
            email: d.collegeEmail || d.email || "",
            enrollment: d.studentId || "",
            phone: d.phone || "",
            department: d.department || "",
            semester: d.semester ? String(d.semester) : "",
          });
        }

        if (dashRes.status === "fulfilled" && dashRes.value?.success) {
          setDashData(dashRes.value.data);
          setAssignment(dashRes.value.data?.assignment || null);
        }

        if (reqRes.status === "fulfilled" && reqRes.value?.success) {
          setTransportReq(reqRes.value.data);
        } else { setTransportReq(null); }
      } catch (e) {
        if (!cancelled) setLoadError(getApiError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchAll();
    return () => { cancelled = true; };
  }, [revision, liveTick]);

  if (loadError) return <div className="student-portal"><div className="panel" role="alert"><p>{loadError}</p><button className="primary-button" onClick={() => setRevision(v => v + 1)}>Retry</button></div></div>;

  function handleLogout() {
    logout();
  }

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#e8f1fa" }}>
        <div style={{ textAlign: "center", color: "#1b3a6b" }}>
          <div style={{ fontSize: "2rem", marginBottom: "12px", fontWeight: "bold" }}>C</div>
          <p>Loading your dashboard…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="student-portal">
      <div className="app">
        <aside className="sidebar">
          <div className="logo">
            <div className="logo-circle">C</div>
            <div>
              <h2>CampusConnect</h2>
              <p>Student Transport</p>
            </div>
          </div>

          <button className={page === "dashboard"       ? "nav active" : "nav"} onClick={() => setPage("dashboard")}>⌂ Dashboard</button>
          <button className={page === "apply"           ? "nav active" : "nav"} onClick={() => setPage("apply")}>＋ Apply for Pass</button>
          <button className={page === "request-status"  ? "nav active" : "nav"} onClick={() => setPage("request-status")}>◷ Request Status</button>
          <button className={page === "pass"            ? "nav active" : "nav"} onClick={() => setPage("pass")}>▣ My Bus Pass</button>
          <button className={page === "transport"       ? "nav active" : "nav"} onClick={() => setPage("transport")}>⌁ Bus & Route</button>
          <button className={page === "profile"         ? "nav active" : "nav"} onClick={() => setPage("profile")}>◉ My Profile</button>
          <button className={page === "attendance"      ? "nav active" : "nav"} onClick={() => setPage("attendance")}>▤ Attendance History</button>

          <div className="sidebar-bottom">
            <p><strong>{profile.name}</strong></p>
            <small>Student</small>
            <button className="logout" onClick={handleLogout}>↪ Logout</button>
          </div>
        </aside>

        <main className="content">
          {page === "dashboard"      && <Dashboard profile={profile} dashData={dashData} setPage={setPage} />}
          {page === "apply"          && <ApplyPass transportReq={transportReq} setTransportReq={value => { setTransportReq(value); setDashData(previous => ({ ...previous, transportRequest: value })); }} setPage={setPage} />}
          {page === "pass"           && <MyBusPass profile={profile} assignment={assignment} transportReq={transportReq} setPage={setPage} />}
          {page === "transport"      && <Transport assignment={assignment} />}
          {page === "profile"        && <Profile profile={profile} setProfile={setProfile} />}
          {page === "attendance"     && <AttendanceHistory />}
          {page === "request-status" && <TransportRequestStatus transportReq={transportReq} setPage={setPage} />}
        </main>
      </div>
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
function Dashboard({ profile, dashData, setPage }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const req    = dashData?.transportRequest;
  const assign = dashData?.assignment;
  const att    = dashData?.attendance || {};

  return (
    <>
      <header>
        <p className="small-heading">STUDENT DASHBOARD</p>
        <h1>{greeting}, {profile.name || "Student"}.</h1>
        <p className="muted">Here is your transport overview.</p>
      </header>

      <section className="cards">
        <Card title="Pass Status"   value={req ? req.status.charAt(0).toUpperCase() + req.status.slice(1) : "Not Applied"} icon="▣" />
        <Card title="Assigned Bus"  value={assign?.bus?.busNumber || "Not Assigned"} icon="▰" />
        <Card title="Route"         value={assign?.route?.routeName || "Not Assigned"} icon="⌁" />
        <Card title="Attendance"    value={att.total > 0 ? `${att.percentage ?? 0}%` : "—"} icon="◷" />
      </section>

      <div className="panel"><AttendanceChart title="My Attendance — Last 30 Days" data={dashData?.attendanceTrend} /></div>
      <MetricChart title="My attendance breakdown · last 30 days" note="Only recorded attendance counts. Days without a record are not marked absent." items={[
        { label: 'Present', value: (dashData?.attendanceTrend || []).reduce((n, d) => n + d.present, 0), color: '#648ba6' },
        { label: 'Absent', value: (dashData?.attendanceTrend || []).reduce((n, d) => n + d.absent, 0), color: '#bc9974' },
      ]} />

      <section className="panel">
        <h2>Bus Pass Application</h2>
        {req ? (
          <>
            <p><strong>Status:</strong> <span className={`status ${req.status}`}>{req.status.charAt(0).toUpperCase() + req.status.slice(1)}</span></p>
            <p><strong>Pickup Stop:</strong> {req.pickupPoint?.name || "—"}</p>
            {req.status === "rejected" && req.rejectionReason && (
              <p style={{ color: "#9e3645", background: "#f8dce0", padding: "10px 12px", borderRadius: "8px", marginTop: "8px" }}>
                <strong>Reason:</strong> {req.rejectionReason}
              </p>
            )}
            {assign && (
              <p><strong>Bus Pass ID:</strong> {assign.busPassId}</p>
            )}
            <button className="secondary-button" onClick={() => setPage("pass")}>
              View Pass Details
            </button>
          </>
        ) : (
          <>
            <p className="muted">You have not applied for a bus pass yet.</p>
            <button className="primary-small" onClick={() => setPage("apply")}>Apply Now</button>
          </>
        )}
      </section>
    </>
  );
}

// ── Apply for Pass ─────────────────────────────────────────────────────────────
function ApplyPass({ transportReq, setTransportReq, setPage }) {
  const [selectedRoute, setSelectedRoute] = useState("");
  const [pickupStop, setPickupStop]       = useState("");
  const [submitting, setSubmitting]       = useState(false);
  const [error, setError]                 = useState("");
  const [pickupPoints, setPickupPoints]   = useState([]);
  const [ppLoading, setPpLoading]         = useState(true);

  // Fetch real pickup points from backend
  useEffect(() => {
    apiRequest("/students/pickup-points")
      .then(res => { if (res?.success) setPickupPoints(res.data); })
      .catch(e => setError(getApiError(e)))
      .finally(() => setPpLoading(false));
  }, []);

  const routes = [...new Map(pickupPoints.filter(p => p.route).map(p => [p.route._id, p.route])).values()];
  const route = routes.find(r => r._id === selectedRoute);
  const availableStops = pickupPoints.filter(p => p.route?._id === selectedRoute).sort((a,b) => a.sequence - b.sequence);
  const selectedPoint = availableStops.find(p => p._id === pickupStop);
  const stops = [...availableStops.map(p => p.name), ...(route ? [route.endPoint] : [])];
  function getPickupPointId() { return selectedPoint?._id || null; }

  if (transportReq && ["pending", "approved"].includes(transportReq.status)) {
    return (
      <>
        <h1>Apply for Bus Pass</h1>
        <div className="panel">
          <h2>You already have a {transportReq.status} application.</h2>
          <p className="muted">Pickup: {transportReq.pickupPoint?.name}</p>
          <button className="primary-small" onClick={() => setPage("pass")}>View My Bus Pass</button>
        </div>
      </>
    );
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      let pickupPointId = getPickupPointId();

      if (!pickupPointId) {
        setError("No pickup points are available. Please contact the admin.");
        return;
      }

      const res = await apiRequest("/students/transport-request", {
        method: "POST",
        body: JSON.stringify({ pickupPointId }),
      });

      if (res?.success) {
        setTransportReq(res.data);
        setPage("pass");
      } else {
        setError(res?.message || "Failed to submit request.");
      }
    } catch (e) {
      setError(getApiError(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>Apply for Bus Pass</h1>
      <p className="muted">Select the route closest to your home and your boarding stop.</p>

      <div className="panel form-panel">
        <form onSubmit={submit}>
          <label>Select Route</label>
          <select required value={selectedRoute} onChange={e => { setSelectedRoute(e.target.value); setPickupStop(""); }}>
            <option value="">— Select your route —</option>
            {routes.map(r => (
              <option key={r._id} value={r._id}>
                {r.routeCode} – {r.startPoint}
              </option>
            ))}
          </select>

          {selectedRoute && (
            <>
              <label>Select Your Boarding Stop</label>
              <select required value={pickupStop} onChange={e => setPickupStop(e.target.value)}>
                <option value="">— Select your boarding stop —</option>
                {availableStops.map(stop => <option key={stop._id} value={stop._id}>{stop.name}</option>)}
              </select>

              <div className="route-preview">
                <p className="route-preview-label">All Stops on {route?.routeCode}</p>
                <ol className="stops">
                  {stops.map(stop => (
                    <li key={stop} className={stop === selectedPoint?.name ? "stop-selected" : ""}>
                      {stop}
                      {stop === selectedPoint?.name && <span className="stop-tag boarding">Your Stop</span>}
                      {stop === "DSATM University" && <span className="stop-tag">Destination</span>}
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}


          {ppLoading && <p role="status">Loading pickup points…</p>}
          {!ppLoading && !routes.length && !error && <p>No pickup points are available. Please contact transport administration.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={submitting || ppLoading}>
            {submitting ? "Submitting…" : "Submit Application"}
          </button>
        </form>
      </div>
    </>
  );
}

// ── My Bus Pass ────────────────────────────────────────────────────────────────
function MyBusPass({ profile, assignment, transportReq, setPage }) {
  if (!transportReq && !assignment) {
    return (
      <>
        <h1>My Bus Pass</h1>
        <div className="panel">
          <p className="muted">You have not applied for a bus pass.</p>
          <button className="primary-small" onClick={() => setPage("apply")}>Apply Now</button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>My Bus Pass</h1>

      <div className="pass-card">
        <div className="pass-card-top">
          <span>CAMPUSCONNECT</span>
          <span>STUDENT PASS</span>
        </div>
        <div className="pass-card-content">
          <div className="student-photo">{(profile.name || "S").charAt(0).toUpperCase()}</div>
          <div>
            <h2>{profile.name}</h2>
            <p>{profile.enrollment}</p>
            <p>{profile.department}</p>
          </div>
        </div>
        <div className="pass-card-bottom">
          <div>
            <small>STATUS</small>
            <strong>{assignment ? "Approved" : (transportReq?.status?.toUpperCase() || "PENDING")}</strong>
          </div>
          <div>
            <small>BUS PASS ID</small>
            <strong>{assignment?.busPassId || "Pending Approval"}</strong>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>Application Details</h2>
        {transportReq && <p><strong>Pickup Stop:</strong> {transportReq.pickupPoint?.name || "—"}</p>}
        {transportReq && <p><strong>Request Date:</strong> {new Date(transportReq.requestDate || transportReq.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</p>}
        {assignment && <p><strong>Bus Number:</strong> {assignment.bus?.busNumber || "—"}</p>}
        {assignment && <p><strong>Route:</strong> {assignment.route?.routeName || "—"}</p>}
        {transportReq?.status === "rejected" && transportReq.rejectionReason && (
          <p style={{ color: "#9e3645" }}><strong>Rejection Reason:</strong> {transportReq.rejectionReason}</p>
        )}
      </div>
    </>
  );
}

// ── Transport / Bus & Route ────────────────────────────────────────────────────
function Transport({ assignment }) {
  if (!assignment) {
    return (
      <>
        <p className="small-heading">STUDENT PORTAL</p>
        <h1>My Bus & Route</h1>
        <div className="panel">
          <h2>Assignment Pending</h2>
          <p className="muted">Bus number and driver details will appear here after admin approves your request.</p>
        </div>
      </>
    );
  }

  const { bus, route, pickupPoint, busPassId } = assignment;

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>My Bus & Route</h1>
      <p className="muted">Your assigned transport details for this term.</p>

      <section className="cards">
        <Card title="Bus Number"   value={bus?.busNumber    || "—"} icon="▰" />
        <Card title="Route"        value={route?.routeName  || "—"} icon="⌁" />
        <Card title="Pickup Stop"  value={pickupPoint?.name || "—"} icon="◉" />
        <Card title="Bus Pass ID"  value={busPassId         || "—"} icon="▣" />
      </section>

      {route && (
        <div className="panel">
          <h2>{route.routeName}</h2>
          {route.timings && <p><strong>Timings:</strong> {route.timings}</p>}
          {bus?.busNumber && <p><strong>Bus Number:</strong> {bus.busNumber}</p>}
          {pickupPoint?.pickupTime && <p><strong>Pickup Time:</strong> {pickupPoint.pickupTime}</p>}
        </div>
      )}
    </>
  );
}

// ── Profile ───────────────────────────────────────────────────────────────────
function Profile({ profile, setProfile }) {
  const [form, setForm]       = useState(profile);
  const [message, setMessage] = useState("");
  const [error, setError]     = useState("");
  const [saving, setSaving]   = useState(false);

  async function save(event) {
    event.preventDefault();
    setError(""); setMessage(""); setSaving(true);
    try {
      const res = await apiRequest("/students/profile", {
        method: "PUT",
        body: JSON.stringify({ name: form.name, phone: form.phone, department: form.department }),
      });
      if (res?.success) {
        setProfile(prev => ({ ...prev, name: form.name, phone: form.phone, department: form.department }));
        setMessage("Profile updated successfully.");
        setTimeout(() => setMessage(""), 3000);
      } else {
        setError(res?.message || "Update failed.");
      }
    } catch (e) {
      setError(getApiError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>My Profile</h1>
      <p className="muted">Keep your details current.</p>

      <div className="panel form-panel">
        <form onSubmit={save}>
          <label>Full Name</label>
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} disabled={saving} />

          <label>College Email</label>
          <input value={form.email} disabled />

          <label>Enrollment Number</label>
          <input value={form.enrollment} disabled />

          <label>Phone Number</label>
          <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} disabled={saving} />

          <label>Department</label>
          <input value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} disabled={saving} />



          {error   && <p className="error">{error}</p>}
          {message && <p className="success">{message}</p>}

          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </form>
      </div>
    </>
  );
}

// ── Shared Card ───────────────────────────────────────────────────────────────
function Card({ title, value, icon }) {
  return (
    <div className="card">
      <div className="card-icon">{icon}</div>
      <p>{title}</p>
      <h3>{value}</h3>
    </div>
  );
}
