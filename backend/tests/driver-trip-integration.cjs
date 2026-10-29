const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { buildData } = require('../database/seed/seedDatabase');
const controller = require('../driver/controllers/driverController');
const Attendance = require('../database/models/Attendance');
const Trip = require('../database/models/DriverTrip');
const { day } = require('../common/utils/http');
const database = 'campus_bus_test_trip_' + crypto.randomBytes(6).toString('hex');
const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27029/test?replicaSet=campusuitest');
uri.pathname = '/' + database;
async function call(fn, driver, body = {}) {
  let result;
  await fn({ account: driver, user: { id: driver._id }, body }, { status() { return this; }, json(value) { result = value; return value; } });
  return result.data;
}
(async () => {
  await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 10000 });
  const data = await buildData(day());
  for (const name of ['Admin', 'Student', 'Driver', 'Bus', 'Route', 'PickupPoint', 'TransportRequest', 'BusAssignment']) {
    const model = require('../database/models/' + name);
    await model.init();
    await model.insertMany(data[name]);
  }
  await Attendance.init(); await Trip.init();
  const driver = data.Driver[0];
  const assigned = data.BusAssignment.filter(a => String(a.bus) === String(driver.assignedBus) && a.status === 'active');
  const stops = data.PickupPoint.filter(p => String(p.route) === String(driver.assignedRoute)).sort((a,b) => a.sequence-b.sequence);
  const first = assigned.find(a => String(a.pickupPoint) === String(stops[0]._id));
  assert.ok(first);
  await call(controller.markAttendance, driver, { busPassId: first.busPassId });
  await assert.rejects(call(controller.advanceTrip, driver, { action: 'complete' }), /Depart from all/);
  if (stops.length > 1) await assert.rejects(call(controller.advanceTrip, driver, { action: 'depart', pickupPointId: String(stops[1]._id) }), /route order/);
  await assert.rejects(call(controller.advanceTrip, data.Driver[1], { action: 'depart', pickupPointId: String(stops[0]._id) }), /route order/);
  for (const stop of stops) {
    await call(controller.advanceTrip, driver, { action: 'depart', pickupPointId: String(stop._id) });
    const records = await Attendance.find({ bus: driver.assignedBus, pickupPoint: stop._id });
    assert.equal(records.length, assigned.filter(a => String(a.pickupPoint) === String(stop._id)).length);
  }
  assert.equal((await Attendance.findOne({ student: first.student })).status, 'present');
  assert.equal(await Attendance.countDocuments({ bus: data.Driver[1].assignedBus }), 0);
  await assert.rejects(call(controller.markAttendance, driver, { busPassId: first.busPassId }), /finalized/);
  const completed = await call(controller.advanceTrip, driver, { action: 'complete' });
  assert.ok(completed.completedAt);
  await call(controller.advanceTrip, driver, { action: 'complete' });
  assert.equal(await Attendance.countDocuments({ bus: driver.assignedBus }), assigned.length);
  const students = await call(controller.getAssignedStudents, driver);
  assert.equal(students.length, assigned.length);
  assert.equal(students.filter(s => s.attendance.status === 'present').length, 1);
  assert.equal(students.filter(s => s.attendance.status === 'absent').length, assigned.length - 1);
  console.log('PASS: stop order, early completion, foreign route isolation, present preservation, absence finalization, duplicate completion, boarding lock, combined student response');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
