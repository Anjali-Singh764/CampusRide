const mongoose = require('mongoose');
const Bus = require('../../database/models/Bus');
const Driver = require('../../database/models/Driver');
const Student = require('../../database/models/Student');
const Route = require('../../database/models/Route');
const PickupPoint = require('../../database/models/PickupPoint');
const TransportRequest = require('../../database/models/TransportRequest');
const BusAssignment = require('../../database/models/BusAssignment');
const { fail, found, id, sameId } = require('../utils/http');
const { routeNumber, busPassId: formatPass } = require('../utils/identifiers');

async function allocate(body, adminId) {
  const studentId = id(body.studentId, 'student ID');
  const busId = id(body.busId, 'bus ID');
  const routeId = id(body.routeId, 'route ID');
  const pickupPointId = id(body.pickupPointId, 'pickup point ID');
  return mongoose.connection.transaction(async session => {
    const student = found(await Student.findById(studentId).session(session), 'Student');
    const bus = found(await Bus.findById(busId).session(session), 'Bus');
    const route = found(await Route.findById(routeId).session(session), 'Route');
    const pickup = found(await PickupPoint.findById(pickupPointId).session(session), 'Pickup point');
    if (student.transportStatus === 'inactive' || bus.status !== 'active' || route.status !== 'active' || pickup.status !== 'active') fail(409, 'Student, bus, route and pickup point must be available.');
    if (!sameId(pickup.route, route)) fail(400, 'Pickup point does not belong to this route.');
    if (!sameId(route.assignedBus, bus)) fail(400, 'Bus is not assigned to this route.');
    if (!(await TransportRequest.exists({ student: studentId, pickupPoint: pickupPointId, requestedRoute: routeId, status: 'approved' }).session(session))) fail(409, 'An approved transport request for this pickup point is required.');
    if (await BusAssignment.exists({ student: studentId, status: 'active' }).session(session)) fail(409, 'Student already has an active assignment.');
    // Writing the bus serializes concurrent allocations; transaction retries see fresh capacity.
    await Bus.findByIdAndUpdate(busId, { $inc: { assignmentSequence: 1 } }, { returnDocument: 'after', session });
    const occupied = await BusAssignment.countDocuments({ bus: busId, status: 'active' }).session(session);
    if (occupied >= bus.capacity) fail(409, 'This bus has reached its capacity.');
    let prefix;
    try { prefix = `DSATM-${routeNumber(route.routeCode)}-`; } catch { fail(400, 'Route code must end in a route number from 1 to 13.'); }
    // Lock the route as well as the bus. Retained inactive assignments reserve their IDs.
    await Route.updateOne({ _id: routeId }, { $inc: { __v: 1 } }, { session });
    const latest = await BusAssignment.findOne({ busPassId: { $regex: `^${prefix}\\d{3}$` } }).sort({ busPassId: -1 }).session(session);
    const sequence = latest ? Number(latest.busPassId.slice(-3)) + 1 : 1;
    if (sequence > 999) fail(409, 'This route has exhausted its three-digit bus pass sequence.');
    const busPassId = formatPass(route.routeCode, sequence);
    const [assignment] = await BusAssignment.create([{ student: studentId, bus: busId, route: routeId, pickupPoint: pickupPointId, busPassId, assignedBy: adminId }], { session });
    student.transportStatus = 'approved';
    await student.save({ session });
    return assignment;
  });
}

async function assignDriver(busId, driverId, routeId) {
  id(busId, 'bus ID');
  if (driverId) id(driverId, 'driver ID');
  if (routeId) id(routeId, 'route ID');
  return mongoose.connection.transaction(async session => {
    const bus = found(await Bus.findById(busId).session(session), 'Bus');

    // An empty driverId explicitly means unassign this bus. Keep the route's
    // assignedBus reference: route-to-bus allocation is independent of driver.
    if (!driverId) {
      if (bus.assignedDriver) {
        const driver = await Driver.findById(bus.assignedDriver).session(session);
        if (driver) {
          if (driver.assignedBus && !sameId(driver.assignedBus, bus)) fail(409, 'Bus and driver assignments are inconsistent.');
          if (driver.assignedRoute) {
            const route = await Route.findById(driver.assignedRoute).session(session);
            if (route && route.assignedDriver && sameId(route.assignedDriver, driver)) {
              route.assignedDriver = null;
              await route.save({ session });
            }
          }
          driver.assignedBus = null;
          driver.assignedRoute = null;
          await driver.save({ session });
        }
      }
      bus.assignedDriver = null;
      await bus.save({ session });
      return null;
    }

    const driver = found(await Driver.findById(driverId).session(session), 'Driver');
    if (driver.status !== 'active' || bus.status !== 'active') fail(409, 'Driver and bus must be active.');
    if ((driver.assignedBus && !sameId(driver.assignedBus, bus)) || (bus.assignedDriver && !sameId(bus.assignedDriver, driver))) fail(409, 'Driver or bus already has an assignment.');
    if (routeId) {
      const route = found(await Route.findById(routeId).session(session), 'Route');
      if (route.status !== 'active') fail(409, 'Route must be active.');
      if ((driver.assignedRoute && !sameId(driver.assignedRoute, route)) || (route.assignedDriver && !sameId(route.assignedDriver, driver)) || (route.assignedBus && !sameId(route.assignedBus, bus))) fail(409, 'Driver, bus or route already has a different assignment.');
      driver.assignedRoute = route._id;
      route.assignedDriver = driver._id;
      route.assignedBus = bus._id;
      await route.save({ session });
    }
    driver.assignedBus = bus._id;
    bus.assignedDriver = driver._id;
    await driver.save({ session });
    await bus.save({ session });
    return driver;
  });
}
module.exports = { allocate, assignDriver };
