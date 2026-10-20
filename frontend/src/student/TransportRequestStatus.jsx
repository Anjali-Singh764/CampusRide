export default function TransportRequestStatus({ transportReq, setPage }) {
  if (!transportReq) {
    return (
      <>
        <p className="small-heading">STUDENT PORTAL</p>
        <h1>Transport Request Status</h1>

        <div className="panel">
          <h2>No transport request found</h2>
          <p className="muted">
            You have not submitted a transport request yet.
          </p>

          <button className="primary-small" onClick={() => setPage("apply")}>
            Select Pickup Point & Apply
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="small-heading">STUDENT PORTAL</p>
      <h1>Transport Request Status</h1>
      <p className="muted">
        Track the approval progress of your transport request.
      </p>

      <div className="panel">
        <div className="request-status-header">
          <div>
            <h2>Request Details</h2>
            <p className="muted">
              Application ID: {transportReq._id}
            </p>
          </div>

          <span
            className={
              transportReq.status === "approved"
                ? "attendance-status present"
                : transportReq.status === "rejected" ? "attendance-status absent" : "attendance-status pending"
            }
          >
            {transportReq.status.charAt(0).toUpperCase() + transportReq.status.slice(1)}
          </span>
        </div>

        <p><strong>Pickup Point:</strong> {transportReq.pickupPoint?.name || "—"}</p>
        <p><strong>Route:</strong> {transportReq.requestedRoute?.routeName || "—"}</p>
        {transportReq.status === "rejected" && <div className="status-message" style={{ background: "#fff1f2", color: "#9f1239", border: "1px solid #fecdd3" }}><strong>Request rejected</strong><p>{transportReq.rejectionReason || "Contact the transport office for details."}</p><button className="primary-small" onClick={() => setPage("apply")}>Apply again</button></div>}

        {transportReq.status === "pending" && (
          <div className="status-message pending-message">
            <strong>Pending admin approval</strong>
            <p>Your request is in review. Your bus pass will become available after approval and bus allocation.</p>
            <p>No further application is needed while this request is pending.</p>
          </div>
        )}

        {transportReq.status === "approved" && (
          <div className="status-message approved-message">
            Your request is approved. Your transport assignment will appear under My Bus Pass when allocation is complete.
          </div>
        )}
      </div>
    </>
  );
}