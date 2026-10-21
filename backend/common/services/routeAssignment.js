const mongoose = require('mongoose');
const Driver = require('../../database/models/Driver');
const Bus = require('../../database/models/Bus');
const Route = require('../../database/models/Route');
const { id, found, fail, sameId } = require('../utils/http');
const key = value => value ? String(value._id || value) : '';

// Move drivers between existing route/bus pairs. Student allocations and passes stay intact.
async function changeDriverRoute(driverId, body) {
  id(driverId, 'driver ID'); id(body.routeId, 'route ID');
  if (!['assign', 'swap', 'replace'].includes(body.mode)) fail(400, 'Choose assign, swap or replace.');
  if (typeof body.expectedRouteId !== 'string' || typeof body.expectedDriverId !== 'string') fail(400, 'Reload the driver and route before saving.');
  return mongoose.connection.transaction(async session => {
    const driver = found(await Driver.findById(driverId).session(session), 'Driver');
    const route = found(await Route.findById(body.routeId).session(session), 'Route');
    const bus = found(await Bus.findById(route.assignedBus).session(session), 'Route bus');
    if (key(driver.assignedRoute) !== body.expectedRouteId || key(route.assignedDriver) !== body.expectedDriverId) fail(409, 'The assignment changed. Refresh and review it again.');
    if (driver.status !== 'active' || route.status !== 'active' || bus.status !== 'active') fail(409, 'Driver, route and bus must be active.');
    if (key(route.assignedDriver) !== key(bus.assignedDriver)) fail(409, 'Route and bus driver records disagree. Correct them before reassignment.');
    if (await Route.exists({ _id: { $ne: route._id }, assignedBus: bus._id }).session(session)) fail(409, 'The destination bus belongs to more than one route.');
    if (sameId(driver.assignedRoute, route) && sameId(driver.assignedBus, bus) && sameId(route.assignedDriver, driver)) return driver;
    const oldRoute = driver.assignedRoute ? found(await Route.findById(driver.assignedRoute).session(session), 'Current route') : null;
    const oldBus = driver.assignedBus ? found(await Bus.findById(driver.assignedBus).session(session), 'Current bus') : null;
    if (oldRoute && (!oldBus || !sameId(oldRoute.assignedBus, oldBus) || !sameId(oldRoute.assignedDriver, driver))) fail(409, 'Current route assignment is inconsistent.');
    if (oldBus && !sameId(oldBus.assignedDriver, driver)) fail(409, 'Current bus assignment is inconsistent.');
    if (oldBus && await Route.exists({ _id: { $ne: oldRoute?._id || null }, assignedBus: oldBus._id }).session(session)) fail(409, 'Current bus has another route association.');
    const other = route.assignedDriver ? found(await Driver.findById(route.assignedDriver).session(session), 'Destination driver') : null;
    if (other && (!sameId(other.assignedRoute, route) || !sameId(other.assignedBus, bus))) fail(409, 'Destination driver assignment is inconsistent.');
    if (other && body.mode === 'assign') fail(409, 'This route already has a driver. Confirm a swap or replacement.');
    if (body.mode === 'swap' && (!other || !oldRoute || !oldBus || other.status !== 'active' || oldRoute.status !== 'active' || oldBus.status !== 'active')) fail(409, 'A swap requires two active drivers with active route and bus assignments.');
    // Reject hidden duplicate links rather than leaving dangling assignments.
    const routeIds = [route._id, oldRoute?._id].filter(Boolean);
    const busIds = [bus._id, oldBus?._id].filter(Boolean);
    const driverIds = [driver._id, other?._id].filter(Boolean);
    if (await Driver.exists({ _id: { $nin: driverIds }, $or: [{ assignedRoute: { $in: routeIds } }, { assignedBus: { $in: busIds } }] }).session(session)) fail(409, 'Another driver also references these assignments.');
    if (await Route.exists({ _id: { $nin: routeIds }, assignedDriver: { $in: driverIds } }).session(session) || await Bus.exists({ _id: { $nin: busIds }, assignedDriver: { $in: driverIds } }).session(session)) fail(409, 'A driver has another route or bus link.');
    const swap = body.mode === 'swap';
    // Release both unique bus-driver links before assigning either driver to the other bus.
    await Bus.updateMany({ _id: { $in: busIds } }, { $set: { assignedDriver: null } }, { session });
    if (oldRoute) { oldRoute.assignedDriver = swap ? other._id : null; await oldRoute.save({ session }); }
    if (oldBus) { oldBus.assignedDriver = swap ? other._id : null; await oldBus.save({ session }); }
    if (other) {
      other.assignedRoute = swap ? oldRoute._id : null;
      other.assignedBus = swap ? oldBus._id : null;
      await other.save({ session });
    }
    route.assignedDriver = driver._id; bus.assignedDriver = driver._id;
    driver.assignedRoute = route._id; driver.assignedBus = bus._id;
    await route.save({ session }); await bus.save({ session }); await driver.save({ session });
    return driver;
  });
}
module.exports = { changeDriverRoute };
