const Attendance = require('../../database/models/Attendance');
const Student = require('../../database/models/Student');
const Driver = require('../../database/models/Driver');
const Bus = require('../../database/models/Bus');
const Route = require('../../database/models/Route');
const Assignment = require('../../database/models/BusAssignment');
const { day, id, fail } = require('../../common/utils/http');

exports.records = async (req, res) => {
  const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 50);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail(400, 'Choose a positive page and a limit from 1 to 100.');
  const filter = {};
  if (req.query.date) filter.date = day(req.query.date);
  if (req.query.busId) filter.bus = id(req.query.busId, 'bus ID');
  if (req.query.routeId) filter.route = id(req.query.routeId, 'route ID');
  if (req.query.search && typeof req.query.search !== 'string') fail(400, 'Search must be text.');
  const search = (req.query.search || '').trim().slice(0, 100);
  if (search) {
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [students, drivers, passes] = await Promise.all([
      Student.find({ $or: [{ name: regex }, { studentId: regex }] }).select('_id').lean(),
      Driver.find({ name: regex }).select('_id').lean(),
      Assignment.find({ busPassId: regex }).select('_id').lean(),
    ]);
    filter.$or = [{ student: { $in: students.map(s => s._id) } }, { driver: { $in: drivers.map(d => d._id) } }, { assignment: { $in: passes.map(a => a._id) } }];
  }
  const exporting = req.query.export === 'true';
  let query = Attendance.find(filter).select('student driver bus route assignment date status boardingTime').sort({ date: -1, _id: -1 });
  if (!exporting) query = query.skip((page - 1) * limit).limit(limit);
  const [records, total, today, allCount, buses, routes] = await Promise.all([
    query.populate('student', 'name studentId').populate('driver', 'name').populate('bus', 'busNumber').populate('route', 'routeName').populate('assignment', 'busPassId').lean(),
    Attendance.countDocuments(filter),
    exporting ? [] : Attendance.aggregate([{ $match: { date: day() } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    exporting ? 0 : Attendance.estimatedDocumentCount(),
    exporting ? [] : Bus.find().select('busNumber').sort({ busNumber: 1 }).lean(),
    exporting ? [] : Route.find().select('routeName').sort({ routeName: 1 }).lean(),
  ]);
  // Compute all-time percentages only for the students in this result, not in the browser.
  const ids = [...new Map(records.filter(r => r.student).map(r => [String(r.student._id), r.student._id])).values()];
  const rates = ids.length ? await Attendance.aggregate([{ $match: { student: { $in: ids } } }, { $group: { _id: '$student', total: { $sum: 1 }, present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } } } }]) : [];
  const byStudent = new Map(rates.map(r => [String(r._id), Math.round(r.present / r.total * 100)]));
  const data = records.map(r => ({ id: String(r._id), student: r.student?.name || 'Unknown student', enrollmentNumber: r.student?.studentId || 'N/A', busPassId: r.assignment?.busPassId || 'N/A', bus: r.bus?.busNumber || 'N/A', route: r.route?.routeName || 'N/A', driver: r.driver?.name || 'N/A', date: r.date.toISOString().slice(0, 10), status: r.status === 'present' ? 'Present' : 'Absent', attendanceRate: byStudent.get(String(r.student?._id)) || 0 }));
  const present = today.find(r => r._id === 'present')?.count || 0;
  const recorded = today.reduce((n, r) => n + r.count, 0);
  return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) }, ...(!exporting ? { summary: { todayPresent: present, totalRecords: allCount, todayRate: recorded ? Math.round(present / recorded * 100) : 0 }, options: { buses, routes } } : {}) });
};
