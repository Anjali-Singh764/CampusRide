const Driver = require('../../database/models/Driver');
const BusAssignment = require('../../database/models/BusAssignment');
const Attendance = require('../../database/models/Attendance');
const { changeDriverRoute } = require('../../common/services/routeAssignment');
const { found, ok, day } = require('../../common/utils/http');
exports.changeRoute = async (req, res) => ok(res, await changeDriverRoute(req.params.id, req.body), 'Driver route assignment updated');
exports.students = async (req, res) => {
  const driver = found(await Driver.findById(req.params.id).populate('assignedBus assignedRoute'), 'Driver');
  if (!driver.assignedBus || !driver.assignedRoute) return ok(res, { driver, date: day().toISOString().slice(0, 10), students: [] });
  const scope = { bus: driver.assignedBus._id, route: driver.assignedRoute._id };
  const [assignments, records] = await Promise.all([
    BusAssignment.find({ ...scope, status: 'active' }).populate('student', 'name studentId').populate('pickupPoint', 'name').lean(),
    Attendance.find({ ...scope, date: day() }).select('student status').lean(),
  ]);
  const byStudent = new Map(records.map(r => [String(r.student), r]));
  return ok(res, { driver, date: day().toISOString().slice(0, 10), students: assignments.filter(a => a.student).map(a => ({ ...a, todayStatus: byStudent.get(String(a.student._id))?.status || 'pending' })) });
};
