const Attendance = require('../../database/models/Attendance');
const { day, fail } = require('../utils/http');

function dateFilter(query = {}) {
  if (query.date) return { date: day(query.date) };
  if (query.month !== undefined || query.year !== undefined) {
    const year = Number(query.year ?? day().getUTCFullYear());
    const month = query.month === undefined ? null : Number(query.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || (month !== null && (!Number.isInteger(month) || month < 1 || month > 12))) fail(400, 'Enter a valid month and year.');
    return { date: { $gte: new Date(Date.UTC(year, month === null ? 0 : month - 1, 1)), $lt: new Date(Date.UTC(month === null ? year + 1 : year, month === null ? 0 : month, 1)) } };
  }
  return {};
}

async function attendanceTrend(student, length = 7, scope = {}) {
  const end = day(); end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - length);
  const rows = await Attendance.aggregate([
    { $match: { ...scope, ...(student ? { student } : {}), date: { $gte: start, $lt: end } } },
    { $group: { _id: '$date', present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } }, absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, date: { $dateToString: { date: '$_id', format: '%Y-%m-%d' } }, present: 1, absent: 1 } },
  ]);
  const byDate = new Map(rows.map(row => [row.date, row]));
  return Array.from({ length }, (_, index) => {
    const current = new Date(start); current.setUTCDate(current.getUTCDate() + index);
    const date = current.toISOString().slice(0, 10);
    return byDate.get(date) || { date, present: 0, absent: 0 };
  });
}
// Pass identifiers remain stored on BusAssignment; expose them in API responses.
const withBusPass = record => ({ ...record.toJSON(), busPassId: record.assignment?.busPassId || null });
module.exports = { dateFilter, attendanceTrend, withBusPass };
