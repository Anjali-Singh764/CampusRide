const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { seedDatabase } = require('../database/seed/seedDatabase');
if (process.env.MONGO_DNS_SERVERS) require('node:dns').setServers(process.env.MONGO_DNS_SERVERS.split(',').map(s => s.trim()));
const { day } = require('../common/utils/http');
const database = 'campus_bus_test_routes_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27019/campus_bus_seed_dev?replicaSet=campusdev');
uri.pathname = '/' + database;
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
const app = require('../app');
const Driver = require('../database/models/Driver');
const Route = require('../database/models/Route');
const Bus = require('../database/models/Bus');
const Assignment = require('../database/models/BusAssignment');
const Attendance = require('../database/models/Attendance');
let server, base, checks = 0;
function check(label, actual, expected) { assert.deepEqual(actual, expected, label); checks++; console.log('PASS ' + label); }
async function request(path, token, method = 'GET', body) {
  const res = await fetch(base + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, ...(await res.json()) };
}
async function login(role, email, password) {
  const result = await request('/auth/login', null, 'POST', { role, email, password });
  assert.equal(result.status, 200); return result.data.token;
}
const str = value => value ? String(value._id || value) : '';
async function payload(driverId, routeId, mode = 'swap') {
  const d = await Driver.findById(driverId); const r = await Route.findById(routeId);
  return { routeId: str(r), mode, expectedRouteId: str(d.assignedRoute), expectedDriverId: str(r.assignedDriver) };
}
async function main() {
  await seedDatabase(uri.toString());
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = 'http://127.0.0.1:' + server.address().port;
  const admin = await login('admin', 'transport.admin@gsfcuniversity.ac.in', 'Admin@123');
  const [r1, r2, r3] = await Route.find().sort({ routeCode: 1 });
  const [d1, d2, d3] = await Promise.all([r1, r2, r3].map(r => Driver.findById(r.assignedDriver)));
  const t1 = await login('driver', d1.email, 'Driver@123');
  const t2 = await login('driver', d2.email, 'Driver@123');
  const assignmentSnapshot = JSON.stringify(await Assignment.find().sort({ _id: 1 }).lean());
  const attendanceSnapshot = JSON.stringify(await Attendance.find().sort({ _id: 1 }).lean());
  const change = await payload(d1._id, r2._id);
  const url = '/admin/drivers/' + d1._id + '/route';
  check('unauthenticated reassignment blocked', (await request(url, null, 'PUT', change)).status, 401);
  check('driver cannot reassign', (await request(url, t1, 'PUT', change)).status, 403);
  check('occupied destination requires explicit decision', (await request(url, admin, 'PUT', { ...change, mode: 'assign' })).status, 409);
  const swapped = await request(url, admin, 'PUT', change);
  if (swapped.status !== 200) console.log('Swap response:', swapped);
  check('swap succeeds', swapped.status, 200);
  check('driver moves to target route', str((await Driver.findById(d1._id)).assignedRoute), str(r2));
  check('other driver moves to old route', str((await Driver.findById(d2._id)).assignedRoute), str(r1));
  check('target bus points to driver', str((await Bus.findById(r2.assignedBus)).assignedDriver), str(d1));
  check('old bus points to other driver', str((await Bus.findById(r1.assignedBus)).assignedDriver), str(d2));
  check('target route points to driver', str((await Route.findById(r2._id)).assignedDriver), str(d1));
  check('stale request refused', (await request(url, admin, 'PUT', change)).status, 409);
  check('student passes and allocations unchanged', JSON.stringify(await Assignment.find().sort({ _id: 1 }).lean()), assignmentSnapshot);
  check('past attendance unchanged', JSON.stringify(await Attendance.find().sort({ _id: 1 }).lean()), attendanceSnapshot);
  check('existing driver token sees new route', str((await request('/driver/route', t1)).data), str(r2));
  check('other driver sees swapped route', str((await request('/driver/route', t2)).data), str(r1));
  const passengers = (await request('/admin/drivers/' + d1._id + '/students', admin)).data.students;
  check('admin sees target route passengers', passengers.length, await Assignment.countDocuments({ route: r2._id, status: 'active' }));
  check('driver sees identical passengers', (await request('/driver/students', t1)).data.length, passengers.length);
  const passenger = passengers[0];
  const student = await mongoose.model('Student').findById(passenger.student._id);
  const studentToken = await login('student', student.collegeEmail, 'Student@123');
  check('student cannot list another drivers passengers', (await request('/admin/drivers/' + d1._id + '/students', studentToken)).status, 403);
  await Attendance.deleteOne({ student: student._id, date: day() }); // disposable database only
  check('new driver can verify inherited passenger', (await request('/driver/verify-bus-pass', t1, 'POST', { busPassId: passenger.busPassId })).status, 200);
  check('old driver cannot verify passenger after swap', (await request('/driver/verify-bus-pass', t2, 'POST', { busPassId: passenger.busPassId })).status, 404);
  const results = await Promise.all([1, 2].map(() => request('/driver/attendance', t1, 'POST', { busPassId: passenger.busPassId })));
  check('concurrent boarding records only once', results.map(r => r.status).sort(), [201, 409]);
  const todayRecord = await Attendance.findOne({ student: student._id, date: day() });
  check('attendance records current driver', str(todayRecord.driver), str(d1));
  check('student sees today attendance', (await request('/student/attendance', studentToken)).data.some(r => r.date.slice(0, 10) === day().toISOString().slice(0, 10)), true);
  const dash = (await request('/driver/dashboard', t1)).data;
  check('driver counts all current route records', dash.todayAttendance, await Attendance.countDocuments({ bus: r2.assignedBus, route: r2._id, date: day(), status: 'present' }));
  check('driver trend includes seven calendar days', dash.attendanceTrend.length, 7);
  check('driver trend reaches today', dash.attendanceTrend.at(-1).date, day().toISOString().slice(0, 10));
  const adminDash = (await request('/admin/dashboard', admin)).data;
  check('admin today chart matches database', adminDash.todayCounts.find(r => r._id === 'present')?.count || 0, await Attendance.countDocuments({ date: day(), status: 'present' }));
  check('student chart reaches today', (await request('/student/dashboard', studentToken)).data.attendanceTrend.at(-1).date, day().toISOString().slice(0, 10));
  const newcomer = await Driver.create({ name: 'Replacement Test', email: 'replacement@gsfcuniversity.ac.in', phone: '9876543210', licenseNumber: 'TESTREPLACE001', password: 'Driver@123' });
  check('new driver can replace with confirmation', (await request('/admin/drivers/' + newcomer._id + '/route', admin, 'PUT', await payload(newcomer._id, r2._id, 'replace'))).status, 200);
  check('replaced driver route cleared', (await Driver.findById(d1._id)).assignedRoute, null);
  check('replaced driver bus cleared', (await Driver.findById(d1._id)).assignedBus, null);
  check('unassigned driver dashboard empty', (await request('/driver/dashboard', t1)).data.assignedStudents, 0);
  check('unassigned driver attendance empty', (await request('/driver/attendance/today', t1)).data.length, 0);
  await Route.updateOne({ _id: r3._id }, { $set: { status: 'inactive' } });
  check('inactive target rejected', (await request('/admin/drivers/' + d1._id + '/route', admin, 'PUT', await payload(d1._id, r3._id, 'replace'))).status, 409);
  await Route.updateOne({ _id: r3._id }, { $set: { status: 'active' } });
  const a = await payload(d1._id, r2._id, 'replace'); const b = await payload(d3._id, r2._id, 'replace');
  const concurrent = await Promise.all([request('/admin/drivers/' + d1._id + '/route', admin, 'PUT', a), request('/admin/drivers/' + d3._id + '/route', admin, 'PUT', b)]);
  check('concurrent replacements have one winner', concurrent.map(r => r.status).sort(), [200, 409]);
  check('one driver owns target route', await Driver.countDocuments({ assignedRoute: r2._id }), 1);
  check('one driver owns target bus', await Driver.countDocuments({ assignedBus: r2.assignedBus }), 1);
  check('all pass IDs still preserved', JSON.stringify(await Assignment.find().sort({ _id: 1 }).lean()), assignmentSnapshot);
  console.log('PASS ' + checks + ' assignment, authorization, attendance and chart checks');
}
main().catch(error => { console.error(error.message.replace(/mongodb[^\s]+/g, '[URI]')); process.exitCode = 1; }).finally(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (mongoose.connection.readyState === 1) {
    assert.equal(mongoose.connection.name, database);
    assert.match(database, /^campus_bus_test_routes_\d+_[a-f0-9]{8}$/);
    await mongoose.connection.db.dropDatabase();
    console.log('Removed disposable test database only.');
  }
  await mongoose.disconnect();
});
