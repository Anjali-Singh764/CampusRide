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
                : "attendance-status pending"
            }
          >
            {transportReq.status}
          </span>
        </div>

        <p><strong>Pickup Point:</strong> {transportReq.pickupPoint?.name || "—"}</p>
        <p><strong>Route:</strong> {transportReq.requestedRoute?.routeName || "—"}</p>
        {transportReq.status === "rejected" && <p className="error">{transportReq.rejectionReason}</p>}

        {transportReq.status === "pending" && (
          <div className="status-message pending-message">
            Your request has been submitted successfully and is waiting for
            admin approval.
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