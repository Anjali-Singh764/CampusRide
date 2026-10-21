const styles = {
  Boarded: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Pending: "border-amber-200 bg-amber-50 text-amber-900",
  Rejected: "border-rose-200 bg-rose-50 text-rose-800",
  Absent: "border-slate-200 bg-slate-100 text-slate-700",
};
const symbols = { Boarded: "✓", Pending: "◷", Rejected: "×", Absent: "–" };
export default function PassengerStatus({ status }) {
  return <span className={"inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold " + (styles[status] || styles.Pending)}>
    <span aria-hidden="true">{symbols[status] || "◷"}</span>{status}
  </span>;
}
