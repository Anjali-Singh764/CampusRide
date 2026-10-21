const mongoose = require('mongoose');
const Student = require('../../database/models/Student');
const Driver = require('../../database/models/Driver');
const Bus = require('../../database/models/Bus');
const Route = require('../../database/models/Route');
const PickupPoint = require('../../database/models/PickupPoint');
const BusAssignment = require('../../database/models/BusAssignment');
const TransportRequest = require('../../database/models/TransportRequest');
const Attendance = require('../../database/models/Attendance');
const { dateFilter, attendanceTrend } = require('../../common/services/attendanceAnalytics');
const { ok, fail, id, day } = require('../../common/utils/http');

exports.dashboard = async (req, res) => {
  const [totalStudents, totalDrivers, buses, activeRoutes, pickupPoints, recentRequests, trend, requestCounts, todayCounts] = await Promise.all([
    Student.countDocuments(), Driver.countDocuments(), Bus.find().select('capacity status').lean(),
    Route.countDocuments({ status: 'active' }), PickupPoint.countDocuments({ status: 'active' }),
    TransportRequest.find().sort({ requestDate: -1 }).limit(5).populate('student pickupPoint requestedRoute').lean(), attendanceTrend(),
    TransportRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Attendance.aggregate([{ $match: { date: day() } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  return ok(res, { date: day().toISOString().slice(0, 10), requestCounts, todayCounts, totalStudents, totalDrivers, totalBuses: buses.length, activeRoutes,
    busAvailability: { total: buses.length, ...Object.fromEntries(['active', 'maintenance', 'inactive'].map(s => [s, buses.filter(b => b.status === s).length])) },
    routeOverview: { activeRoutes, pickupPoints, totalCapacity: buses.reduce((sum, b) => sum + b.capacity, 0) }, recentRequests, attendanceTrend: trend });
};

exports.reports = async (req, res) => {
  const type = String(req.query.type || 'monthly').toLowerCase();
  if (!['daily', 'monthly', 'yearly'].includes(type)) fail(400, 'Choose daily, monthly or yearly reports.');
  const today = day();
  const query = type === 'daily' ? { date: req.query.date || today.toISOString().slice(0, 10) }
    : type === 'monthly' ? { month: req.query.month ?? today.getUTCMonth() + 1, year: req.query.year ?? today.getUTCFullYear() }
      : { year: req.query.year ?? today.getUTCFullYear() };
  const filters = {};
  if (req.query.busId) filters.bus = new mongoose.Types.ObjectId(id(req.query.busId, 'bus ID'));
  if (req.query.routeId) filters.route = new mongoose.Types.ObjectId(id(req.query.routeId, 'route ID'));
  const [attendance, assignments, routes, buses] = await Promise.all([
    Attendance.aggregate([{ $match: { ...dateFilter(query), ...filters } }, { $group: { _id: { route: '$route', bus: '$bus' }, present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } }, absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } } } }]),
    BusAssignment.aggregate([{ $match: { status: 'active', ...filters } }, { $group: { _id: { route: '$route', bus: '$bus' }, count: { $sum: 1 } } }]),
    Route.find({ ...(filters.route ? { _id: filters.route } : {}), ...(filters.bus ? { assignedBus: filters.bus } : {}) }).populate('assignedBus').lean(),
    Bus.find(filters.bus ? { _id: filters.bus } : {}).lean(),
  ]);
  const routeSummary = routes.map(r => {
    const matches = record => String(record._id.route) === String(r._id);
    const records = attendance.filter(matches);
    const present = records.reduce((sum, a) => sum + a.present, 0), absent = records.reduce((sum, a) => sum + a.absent, 0);
    const totalPasses = assignments.filter(matches).reduce((sum, a) => sum + a.count, 0);
    const capacity = r.assignedBus?.capacity || 0;
    return { id: String(r._id), route: r.routeName, bus: r.assignedBus?.busNumber || 'Unassigned', totalPasses, capacity, utilization: capacity ? `${(totalPasses / capacity * 100).toFixed(1)}%` : '0%', present, absent, avgAttendance: present + absent ? `${(present / (present + absent) * 100).toFixed(1)}%` : 'No records' };
  });
  const present = attendance.reduce((sum, a) => sum + a.present, 0), absent = attendance.reduce((sum, a) => sum + a.absent, 0);
  return ok(res, { type, period: query, generatedAt: new Date(), routeSummary,
    totals: { studentsAssigned: assignments.reduce((sum, a) => sum + a.count, 0), activeBuses: buses.filter(b => b.status === 'active' && (!filters.route || routes.some(r => String(r.assignedBus?._id) === String(b._id)))).length, totalBuses: filters.route ? routes.filter(r => r.assignedBus).length : buses.length, routesOperating: routes.filter(r => r.status === 'active').length, present, absent, records: present + absent, attendanceRate: present + absent ? Math.round(present / (present + absent) * 100) : null },
    note: 'Seat utilization uses current active assignments; attendance uses the selected calendar period.' });
};
