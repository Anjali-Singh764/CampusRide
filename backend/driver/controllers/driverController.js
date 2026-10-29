const DriverTrip = require('../../database/models/DriverTrip');
const mongoose = require('mongoose');
const Driver = require('../../database/models/Driver');
const Bus = require('../../database/models/Bus');
const Route = require('../../database/models/Route');
const PickupPoint = require('../../database/models/PickupPoint');
const BusAssignment = require('../../database/models/BusAssignment');
const Attendance = require('../../database/models/Attendance');
const { withBusPass, attendanceTrend } = require('../../common/services/attendanceAnalytics');
const { ok, fail, text, day, sameId, found } = require('../../common/utils/http');
async function assignedBus(driver) {
  const bus = found(await Bus.findById(driver.assignedBus), 'Assigned bus');
  if (!sameId(bus.assignedDriver, driver)) fail(403, 'Bus is not assigned to this driver.');
  return bus;
}
async function assignedRoute(driver) {
  const route = found(await Route.findById(driver.assignedRoute).populate('pickupPoints'), 'Assigned route');
  if (!sameId(route.assignedDriver, driver) || !sameId(route.assignedBus, driver.assignedBus)) fail(403, 'Route is not assigned to this driver and bus.');
  return route;
}
async function verify(driver, value, session) {
  const busPassId = text(value, 'Bus Pass ID', { max: 100 });
  const assignment = await BusAssignment.findOne({ busPassId, status: 'active', bus: driver.assignedBus, route: driver.assignedRoute }).populate('student bus route pickupPoint').session(session || null);
  if (!assignment) fail(404, 'No active bus pass was found for your assigned bus and route.');
  if (!assignment.student || assignment.student.transportStatus !== 'approved' || assignment.bus?.status !== 'active' || assignment.route?.status !== 'active') fail(409, 'This transport assignment is not available.');
  if (!sameId(assignment.bus.assignedDriver, driver) || !sameId(assignment.route.assignedDriver, driver)) fail(403, 'This transport assignment is not available to you.');
  return assignment;
}
exports.getProfile = (req, res) => ok(res, req.account);
exports.getDriverDashboard = async (req, res) => {
  const driver = req.account;
  const bus = driver.assignedBus ? await assignedBus(driver) : null;
  const route = driver.assignedRoute ? await assignedRoute(driver) : null;
  const students = bus && route ? await BusAssignment.countDocuments({ bus: bus._id, route: route._id, status: 'active' }) : 0;
  const scope = bus && route ? { bus: bus._id, route: route._id } : { bus: null };
  const [todayRecords, trend] = await Promise.all([Attendance.find({ ...scope, date: day() }).lean(), attendanceTrend(null, 7, scope)]);
  const todayAttendance = todayRecords.filter(r => r.status === 'present').length;
  const absent = todayRecords.filter(r => r.status === 'absent').length;
  return ok(res, { driver, bus, route, assignedStudents: students, todayAttendance, absent, pending: Math.max(0, students - todayAttendance - absent), attendanceTrend: trend, date: day().toISOString().slice(0, 10) });
};
exports.getAssignedBus = async (req, res) => ok(res, req.account.assignedBus ? await assignedBus(req.account) : null);
exports.getAssignedRoute = async (req, res) => {
  if (!req.account.assignedRoute) return ok(res, null);
  const [route, trip] = await Promise.all([assignedRoute(req.account), DriverTrip.findOne({ bus: req.account.assignedBus, route: req.account.assignedRoute, date: day() }).lean()]);
  return ok(res, { ...route.toJSON(), trip });
};
exports.getAssignedRoutePickupPoints = async (req, res) => {
  if (!req.account.assignedRoute) return ok(res, []);
  await assignedRoute(req.account);
  return ok(res, await PickupPoint.find({ route: req.account.assignedRoute, status: 'active' }).sort({ sequence: 1 }));
};
exports.getAssignedStudents = async (req, res) => {
  if (!req.account.assignedBus || !req.account.assignedRoute) return ok(res, []);
  await Promise.all([assignedBus(req.account), assignedRoute(req.account)]);
  const [assignments, records] = await Promise.all([
    BusAssignment.find({ bus: req.account.assignedBus, route: req.account.assignedRoute, status: 'active' }).populate('student', 'name studentId collegeEmail transportStatus').populate('pickupPoint', 'name sequence').lean(),
    Attendance.find({ bus: req.account.assignedBus, route: req.account.assignedRoute, date: day() }).select('student status boardingTime').lean(),
  ]);
  const byStudent = new Map(records.map(record => [String(record.student), record]));
  return ok(res, assignments.filter(a => a.student).map(a => ({ ...a, attendance: byStudent.get(String(a.student._id)) || null })));

};
exports.verifyBusPassId = async (req, res) => ok(res, await verify(req.account, req.body.busPassId), 'Bus pass verified');
exports.markAttendance = async (req, res) => {
  const result = await mongoose.connection.transaction(async session => {
    // Serialize boarding with reassignment; read the current driver inside the transaction.
    const driver = found(await Driver.findByIdAndUpdate(req.user.id, { $inc: { __v: 1 } }, { session, returnDocument: 'after' }), 'Driver');
    const assignment = await verify(driver, req.body.busPassId, session);
    const date = day();
    const trip = await DriverTrip.findOne({ bus: driver.assignedBus, route: driver.assignedRoute, date }).session(session);
    if (trip?.completedAt || trip?.departedStops.some(stop => sameId(stop, assignment.pickupPoint))) fail(409, 'Attendance for this stop has been finalized.');
    if (req.body.date && day(req.body.date).getTime() !== date.getTime()) fail(400, 'Attendance can only be marked for today.');
    const status = req.body.status || 'present';
    if (!['present', 'absent'].includes(status)) fail(400, 'Choose present or absent.');
    if (await Attendance.exists({ student: assignment.student._id, date }).session(session)) fail(409, 'Attendance has already been recorded for this student today.');
    const [attendance] = await Attendance.create([{ student: assignment.student._id, driver: driver._id, bus: assignment.bus._id, route: assignment.route._id, pickupPoint: assignment.pickupPoint._id, assignment: assignment._id, date, status, boardingTime: status === 'present' ? new Date() : null }], { session });
    return { ...attendance.toJSON(), busPassId: assignment.busPassId };
  });
  return ok(res, result, 'Attendance recorded', 201);
};
exports.getTodayAttendance = async (req, res) => ok(res, (await Attendance.find({ bus: req.account.assignedBus || null, route: req.account.assignedRoute || null, date: day() }).populate('student bus route').populate('assignment', 'busPassId').sort({ markedAt: -1 })).map(withBusPass));
exports.reportProblem = async (req, res) => {
  const driver = req.account;
  if (!driver.assignedBus) fail(409, 'You need an assigned bus to report a problem.');
  const bus = await assignedBus(driver);
  const problemType = text(req.body.problemType, 'Problem type', { max: 40 });
  const severity = text(req.body.severity, 'Severity', { max: 20 });
  if (!['Engine Problem', 'Brake Problem', 'Tyre Problem', 'Electrical Problem', 'Fuel Problem', 'Other'].includes(problemType)) fail(400, 'Choose a valid problem type.');
  if (!['Low', 'Medium', 'High', 'Critical'].includes(severity)) fail(400, 'Choose a valid severity.');
  bus.problemReports.push({
    driver: driver._id,
    problemType,
    severity,
    description: text(req.body.description, 'Description', { max: 1000 })
  });
  await bus.save();
  const problem = bus.problemReports[bus.problemReports.length - 1];
  return ok(res, problem, 'Problem reported successfully', 201);
};
exports.getMyProblems = async (req, res) => {
  if (!req.account.assignedBus) return ok(res, []);
  const bus = await assignedBus(req.account);
  const problems = bus.problemReports
    .filter(problem => sameId(problem.driver, req.account))
    .sort((first, second) => second.reportedAt - first.reportedAt);
  return ok(res, problems);
};

// Departure and boarding share the driver lock so a present record is never overwritten.
exports.advanceTrip = async (req, res) => {
  const result = await mongoose.connection.transaction(async session => {
    const driver = found(await Driver.findByIdAndUpdate(req.user.id, { $inc: { __v: 1 } }, { session, returnDocument: 'after' }), 'Driver');
    const bus = found(await Bus.findById(driver.assignedBus).session(session), 'Assigned bus');
    const route = found(await Route.findById(driver.assignedRoute).session(session), 'Assigned route');
    if (!sameId(bus.assignedDriver, driver) || !sameId(route.assignedDriver, driver) || !sameId(route.assignedBus, bus)) fail(403, 'Route is not assigned to this driver.');
    if (bus.status !== 'active' || route.status !== 'active') fail(409, 'The assigned bus and route must be active.');
    const date = day();
    let trip = await DriverTrip.findOne({ bus: bus._id, route: route._id, date }).session(session);
    if (!trip) [trip] = await DriverTrip.create([{ driver: driver._id, bus: bus._id, route: route._id, date }], { session });
    if (!['depart', 'complete'].includes(req.body.action)) fail(400, 'Choose depart or complete.');
    if (trip.completedAt) return trip;
    const stops = await PickupPoint.find({ route: route._id, status: 'active' }).sort({ sequence: 1, _id: 1 }).session(session);
    const next = stops.find(stop => !trip.departedStops.some(id => sameId(id, stop)));
    const complete = req.body.action === 'complete';
    if (complete && next) fail(409, 'Depart from all pickup points before finalizing at college.');
    if (!complete && (!next || !sameId(next, req.body.pickupPointId))) fail(409, 'Depart from the next pickup point in route order.');
    const assignments = await BusAssignment.find({ bus: bus._id, route: route._id, status: 'active', ...(!complete ? { pickupPoint: next._id } : {}) }).session(session);
    if (assignments.length) await Attendance.bulkWrite(assignments.map(a => ({ updateOne: {
      filter: { student: a.student, date },
      update: { $setOnInsert: { student: a.student, date, driver: driver._id, bus: bus._id, route: route._id, pickupPoint: a.pickupPoint, assignment: a._id, status: 'absent', boardingTime: null, markedAt: new Date() } },
      upsert: true,
    } })), { session });
    if (complete) { trip.completedAt = new Date(); trip.departedStops = stops.map(stop => stop._id); }
    else trip.departedStops.push(next._id);
    await trip.save({ session });
    return trip;
  });
  return ok(res, result, 'Trip attendance updated');
};
