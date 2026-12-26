const mongoose = require('mongoose');
const Bus = require('../../database/models/Bus');
const Driver = require('../../database/models/Driver');
const Student = require('../../database/models/Student');
const Route = require('../../database/models/Route');
const PickupPoint = require('../../database/models/PickupPoint');
const TransportRequest = require('../../database/models/TransportRequest');
const BusAssignment = require('../../database/models/BusAssignment');
const Attendance = require('../../database/models/Attendance');
const { allocate, assignDriver } = require('../../common/services/assignments');
const { ok, fail, found, id, pick, text, sameId } = require('../../common/utils/http');
const { phone } = require('../../common/services/accounts');
const { registration, email } = require('../../common/services/accounts');
const { dateFilter, withBusPass } = require('../../common/services/attendanceAnalytics');
const busFields = ['busNumber', 'registrationNumber', 'capacity', 'busType', 'status'];
const routeFields = ['routeName', 'routeCode', 'description', 'startPoint', 'endPoint', 'status', 'timings'];
const pickupFields = ['name', 'location', 'landmark', 'route', 'sequence', 'status', 'pickupTime'];

exports.createBus = async (req, res) => ok(res, await Bus.create(pick(req.body, busFields)), 'Bus created', 201);
exports.getBuses = async (req, res) => ok(res, await Bus.find().populate('assignedDriver').sort({ createdAt: -1 }));
exports.getBusById = async (req, res) => ok(res, found(await Bus.findById(req.params.id).populate('assignedDriver'), 'Bus'));
exports.updateBus = async (req, res) => {
  const bus = await mongoose.connection.transaction(async session => {
    const record = found(await Bus.findById(req.params.id).session(session), 'Bus');
    const changes = pick(req.body, busFields);
    if (changes.capacity !== undefined && Number(changes.capacity) < await BusAssignment.countDocuments({ bus: record._id, status: 'active' }).session(session)) fail(409, 'Capacity cannot be lower than the number of assigned students.');
    Object.assign(record, changes);
    await record.save({ session });
    return record;
  });
  return ok(res, bus, 'Bus updated');
};
exports.deleteBus = async (req, res) => {
  const bus = found(await Bus.findById(req.params.id), 'Bus');
  if (await BusAssignment.exists({ bus: bus._id }) || await Attendance.exists({ bus: bus._id }) || await Driver.exists({ assignedBus: bus._id }) || await Route.exists({ assignedBus: bus._id })) fail(409, 'This bus is referenced by transportation records. Mark it inactive instead.');
  await bus.deleteOne();
  return ok(res, {}, 'Bus deleted');
};
async function syncRouteBus(route, requestedBusId, session) {
  const oldBusId = route.assignedBus ? String(route.assignedBus) : '';
  const newBusId = requestedBusId ? String(id(requestedBusId, 'bus ID')) : '';
  const busChanged = oldBusId !== newBusId;

  // Never move a route's bus while active student allocations depend on it.
  if (busChanged && await BusAssignment.exists({ route: route._id, status: 'active' }).session(session)) {
    fail(409, 'This route has active student allocations. End or move those allocations before changing its bus.');
  }
  if (busChanged && newBusId && await Route.exists({ _id: { $ne: route._id }, assignedBus: newBusId }).session(session)) {
    fail(409, 'This bus is already assigned to another route.');
  }

  const oldBus = oldBusId ? found(await Bus.findById(oldBusId).session(session), 'Current bus') : null;
  const oldDriver = route.assignedDriver ? found(await Driver.findById(route.assignedDriver).session(session), 'Assigned driver') : null;
  const newBus = newBusId ? found(await Bus.findById(newBusId).session(session), 'Bus') : null;
  if (newBus && newBus.status !== 'active') fail(409, 'Only an active bus can be assigned to a route.');
  const newDriver = newBus?.assignedDriver ? found(await Driver.findById(newBus.assignedDriver).session(session), 'Bus driver') : null;
  if (newDriver && newDriver.status !== 'active') fail(409, 'The selected bus has an inactive driver.');
  if (newDriver?.assignedRoute && !sameId(newDriver.assignedRoute, route)) fail(409, 'The selected bus driver is already assigned to another route.');
  if (oldDriver && newDriver && !sameId(oldDriver, newDriver)) fail(409, 'Unassign the current route driver before selecting a bus with a different driver.');

  if (oldDriver) {
    oldDriver.assignedRoute = null;
    if (!newBus || !sameId(oldDriver.assignedBus, newBus)) oldDriver.assignedBus = null;
    await oldDriver.save({ session });
  }
  if (oldBus && oldBus.assignedDriver && (!newBus || !sameId(oldBus, newBus))) {
    oldBus.assignedDriver = null;
    await oldBus.save({ session });
  }
  route.assignedBus = newBus ? newBus._id : null;
  route.assignedDriver = newDriver ? newDriver._id : null;
  if (newDriver) {
    newDriver.assignedBus = newBus._id;
    newDriver.assignedRoute = route._id;
    await newDriver.save({ session });
  }
}

exports.createRoute = async (req, res) => {
  const route = await mongoose.connection.transaction(async session => {
    const data = pick(req.body, routeFields);
    const record = new Route(data);
    if (req.body.assignedBus) await syncRouteBus(record, req.body.assignedBus, session);
    await record.save({ session });
    return record;
  });
  return ok(res, route, 'Route created', 201);
};
exports.getRoutes = async (req, res) => ok(res, await Route.find().populate('pickupPoints assignedBus assignedDriver').sort({ createdAt: -1 }));
exports.getRouteById = async (req, res) => ok(res, found(await Route.findById(req.params.id).populate('pickupPoints assignedBus assignedDriver'), 'Route'));
exports.updateRoute = async (req, res) => {
  const route = await mongoose.connection.transaction(async session => {
    const record = found(await Route.findById(req.params.id).session(session), 'Route');
    if (req.body.assignedBus !== undefined) await syncRouteBus(record, req.body.assignedBus, session);
    Object.assign(record, pick(req.body, routeFields));
    await record.save({ session });
    return record;
  });
  return ok(res, route, 'Route updated');
};
exports.deleteRoute = async (req, res) => {
  const route = found(await Route.findById(req.params.id), 'Route');
  if (await PickupPoint.exists({ route: route._id }) || await TransportRequest.exists({ requestedRoute: route._id }) || await BusAssignment.exists({ route: route._id }) || await Attendance.exists({ route: route._id }) || await Driver.exists({ assignedRoute: route._id })) fail(409, 'This route is referenced by transportation records. Mark it inactive instead.');
  await route.deleteOne();
  return ok(res, {}, 'Route deleted');
};
exports.createPickupPoint = async (req, res) => {
  id(req.body.route, 'route ID');
  const pickup = await mongoose.connection.transaction(async session => {
    found(await Route.findById(req.body.route).session(session), 'Route');
    const [record] = await PickupPoint.create([pick(req.body, pickupFields)], { session });
    await Route.updateOne({ _id: record.route }, { $addToSet: { pickupPoints: record._id } }, { session });
    return record;
  });
  return ok(res, pickup, 'Pickup point created', 201);
};
exports.getPickupPoints = async (req, res) => ok(res, await PickupPoint.find().populate('route').sort({ route: 1, sequence: 1 }));
exports.getPickupPointById = async (req, res) => ok(res, found(await PickupPoint.findById(req.params.id).populate('route'), 'Pickup point'));
exports.updatePickupPoint = async (req, res) => {
  if (req.body.route !== undefined) id(req.body.route, 'route ID');
  const pickup = await mongoose.connection.transaction(async session => {
    const record = found(await PickupPoint.findById(req.params.id).session(session), 'Pickup point');
    const oldRoute = record.route;
    const changes = pick(req.body, pickupFields);
    if (changes.route && !sameId(oldRoute, changes.route)) {
      if (await TransportRequest.exists({ pickupPoint: record._id }).session(session) || await BusAssignment.exists({ pickupPoint: record._id }).session(session)) fail(409, 'A pickup point with transportation records cannot change route.');
      found(await Route.findById(changes.route).session(session), 'Route');
      await Route.updateOne({ _id: oldRoute }, { $pull: { pickupPoints: record._id } }, { session });
      await Route.updateOne({ _id: changes.route }, { $addToSet: { pickupPoints: record._id } }, { session });
    }
    Object.assign(record, changes); await record.save({ session }); return record;
  });
  return ok(res, pickup, 'Pickup point updated');
};
exports.deletePickupPoint = async (req, res) => {
  await mongoose.connection.transaction(async session => {
    const record = found(await PickupPoint.findById(req.params.id).session(session), 'Pickup point');
    if (await TransportRequest.exists({ pickupPoint: record._id }).session(session) || await BusAssignment.exists({ pickupPoint: record._id }).session(session) || await Attendance.exists({ pickupPoint: record._id }).session(session)) fail(409, 'This pickup point is referenced by transportation records. Mark it inactive instead.');
    await Route.updateOne({ _id: record.route }, { $pull: { pickupPoints: record._id } }, { session });
    await record.deleteOne({ session });
  });
  return ok(res, {}, 'Pickup point deleted');
};

async function listRequests(filter) {
  const requests = await TransportRequest.find(filter).populate('student', 'name studentId collegeEmail phone department').populate('pickupPoint', 'name route pickupTime').populate('requestedRoute', 'routeName routeCode assignedBus').populate('reviewedBy', 'name email').sort({ createdAt: -1 }).lean();
  const assignments = await BusAssignment.find({ student: { $in: requests.map(r => r.student?._id).filter(Boolean) }, status: 'active' }).select('student busPassId').lean();
  const byStudent = new Map(assignments.map(a => [String(a.student), a]));
  return requests.map(r => ({ ...r, assignment: byStudent.get(String(r.student?._id)) || null }));
}
exports.getPendingTransportRequests = async (req, res) => ok(res, await listRequests({ status: 'pending' }));
exports.getTransportRequests = async (req, res) => {
  if (req.query.status && !['pending', 'approved', 'rejected'].includes(req.query.status)) fail(400, 'Invalid request status.');
  return ok(res, await listRequests(req.query.status ? { status: req.query.status } : {}));
};
async function review(req, res, status) {
  const rejectionReason = status === 'rejected' ? text(req.body.rejectionReason, 'Rejection reason', { max: 500 }) : null;
  const request = await mongoose.connection.transaction(async session => {
    const current = found(await TransportRequest.findById(req.params.id).session(session), 'Transport request');
    if (current.status === 'approved' && status === 'approved') return current;
    if (current.status !== 'pending') fail(409, 'This request has already been reviewed.');
    current.status = status; current.reviewedBy = req.user.id; current.reviewedAt = new Date(); current.rejectionReason = rejectionReason;
    await current.save({ session });
    const student = found(await Student.findById(current.student).session(session), 'Student');
    if (student.transportStatus === 'inactive') fail(409, 'Student account is inactive.');
    student.transportStatus = status; await student.save({ session });
    return current;
  });
  return ok(res, request, `Transport request ${status}`);
}
exports.approveTransportRequest = (req, res) => review(req, res, 'approved');
exports.rejectTransportRequest = (req, res) => review(req, res, 'rejected');
exports.allocateStudentToBus = async (req, res) => ok(res, await allocate(req.body, req.user.id), 'Student assigned to transport', 201);
exports.getAssignments = async (req, res) => ok(res, await BusAssignment.find().populate('student', 'name studentId collegeEmail phone department').populate('bus', 'busNumber registrationNumber capacity status').populate('route', 'routeName routeCode timings').populate('pickupPoint', 'name pickupTime').populate('assignedBy', 'name email').sort({ assignedAt: -1 }).lean());
exports.assignDriverToBus = async (req, res) => ok(res, await assignDriver(req.params.id, req.body.driverId, req.body.routeId), 'Driver assigned');
exports.assignDriverToRoute = async (req, res) => {
  const driver = found(await Driver.findById(id(req.body.driverId, 'driver ID')), 'Driver');
  if (!driver.assignedBus) fail(409, 'Assign the driver to a bus first.');
  return ok(res, await assignDriver(String(driver.assignedBus), String(driver._id), req.params.id), 'Driver assigned to route');
};
exports.getAttendance = async (req, res) => {
  const filter = dateFilter(req.query);
  return ok(res, (await Attendance.find(filter).populate('student driver bus route pickupPoint').populate('assignment', 'busPassId').sort({ date: -1 })).map(withBusPass));
};
exports.getStudents = async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = search ? { $or: ['name', 'studentId', 'collegeEmail'].map(field => ({ [field]: { $regex: escaped, $options: 'i' } })) } : {};
  const paginated = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 20);
  if (paginated && (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100)) fail(400, 'Page must be positive and limit must be between 1 and 100.');
  let query = Student.find(filter).sort({ studentId: 1 });
  if (paginated) query = query.skip((page - 1) * limit).limit(limit);
  const students = await query.lean();
  const assignments = await BusAssignment.find({ student: { $in: students.map(s => s._id) }, status: 'active' }).populate('bus', 'busNumber registrationNumber capacity status').populate('route', 'routeName routeCode timings').populate('pickupPoint', 'name pickupTime').lean();
  const byStudent = new Map(assignments.map(a => [String(a.student), a]));
  const data = students.map(s => ({ ...s, assignment: byStudent.get(String(s._id)) || null }));
  return res.json({ success: true, data, ...(paginated ? { pagination: { page, limit, total: await Student.countDocuments(filter) } } : {}) });
};
exports.getDrivers = async (req, res) => ok(res, await Driver.find().populate('assignedBus assignedRoute').sort({ createdAt: -1 }));
async function updateAccount(req, res, Model, fields) {
  const record = found(await Model.findById(req.params.id), 'Account');
  const changes = pick(req.body, fields);
  if (changes.name !== undefined) changes.name = text(changes.name, 'Name');
  if (changes.phone !== undefined) changes.phone = phone(changes.phone);
  Object.assign(record, changes); await record.save(); return ok(res, record, 'Account updated');
}
exports.updateStudent = (req, res) => updateAccount(req, res, Student, ['name', 'phone', 'department', 'semester']);
exports.updateDriver = (req, res) => updateAccount(req, res, Driver, ['name', 'phone', 'status']);

async function createAccount(req, res, role) {
  const { data } = registration({ ...req.body, role });
  return ok(res, await (role === 'student' ? Student : Driver).create({ ...data, isVerified: true }), 'Account created', 201);
}
exports.createStudent = (req, res) => createAccount(req, res, 'student');
exports.createDriver = (req, res) => createAccount(req, res, 'driver');
async function deleteAccount(req, res, Model, field) {
  const record = found(
    await Model.findById(req.params.id),
    'Account'
  );

  if (field === 'student') {
    const hasBusAssignment = await BusAssignment.exists({
      student: record._id
    });

    const hasAttendance = await Attendance.exists({
      student: record._id
    });

    const hasNonPendingRequest = await TransportRequest.exists({
      student: record._id,
      status: { $ne: 'pending' }
    });

    if (hasBusAssignment || hasAttendance || hasNonPendingRequest) {
      fail(409, 'Student has active transport records and cannot be deleted.');
    }

    // Remove pending requests before deleting the student.
    await TransportRequest.deleteMany({
      student: record._id,
      status: 'pending'
    });
  }

  if (
    field === 'driver' &&
    (
      record.assignedBus ||
      record.assignedRoute ||
      await Bus.exists({ assignedDriver: record._id }) ||
      await Attendance.exists({ driver: record._id })
    )
  ) {
    fail(409, 'Assigned drivers or drivers with attendance cannot be deleted.');
  }

  await record.deleteOne();

  return ok(res, {}, 'Account deleted');
}
exports.deleteStudent = (req, res) => deleteAccount(req, res, Student, 'student');
exports.deleteDriver = (req, res) => deleteAccount(req, res, Driver, 'driver');
exports.getProfile = (req, res) => ok(res, req.account);
exports.updateProfile = async (req, res) => {
  req.account.name = text(req.body.name, 'Name');
  req.account.email = email(req.body.email);
  req.account.phone = phone(req.body.phone);
  await req.account.save(); return ok(res, req.account, 'Profile updated');
};
exports.updateAssignment = async (req, res) => {
  if (!['active', 'inactive'].includes(req.body.status)) fail(400, 'Choose active or inactive.');
  const assignment = await mongoose.connection.transaction(async session => {
    const a = found(await BusAssignment.findById(req.params.id).session(session), 'Assignment');
    // Transport changes require a separate workflow and are outside this project.
    for (const field of ['student', 'bus', 'route', 'pickupPoint', 'busPassId']) if (req.body[field] !== undefined && String(req.body[field]) !== String(a[field])) fail(400, 'Assignment transport details and permanent pass ID cannot change.');
    if (a.status !== req.body.status && req.body.status === 'active') {
      const bus = found(await Bus.findByIdAndUpdate(a.bus, { $inc: { assignmentSequence: 1 } }, { session, returnDocument: 'after' }), 'Bus');
      const student = found(await Student.findById(a.student).session(session), 'Student');
      const route = found(await Route.findById(a.route).session(session), 'Route');
      const pickup = found(await PickupPoint.findById(a.pickupPoint).session(session), 'Pickup point');
      if (bus.status !== 'active' || student.transportStatus !== 'approved' || route.status !== 'active' || pickup.status !== 'active' || !sameId(route.assignedBus, bus) || !sameId(pickup.route, route)) fail(409, 'The transport assignment is unavailable.');
      if (await BusAssignment.countDocuments({ bus: a.bus, status: 'active' }).session(session) >= bus.capacity) fail(409, 'Bus capacity has been reached.');
    }
    a.status = req.body.status; await a.save({ session }); return a;
  });
  return ok(res, assignment, 'Assignment updated');
};
