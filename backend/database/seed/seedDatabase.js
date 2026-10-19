const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
const { routes, firstNames, lastNames, driverNames } = require('./data');
const { studentEmail, enrollmentPattern, busPassId } = require('../../common/utils/identifiers');
const { day } = require('../../common/utils/http');
const names = ['Admin', 'Route', 'PickupPoint', 'Bus', 'Driver', 'Student', 'TransportRequest', 'BusAssignment', 'Attendance'];
const models = Object.fromEntries(names.map(name => [name, require(`../models/${name}`)]));
const oid = (kind, value) => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(`campus-dev-seed-v1:${kind}:${value}`).digest('hex').slice(0, 24));
const key = value => String(value?._id || value);

function academicDays(reference = day()) {
  const days = [];
  for (let d = new Date(reference); days.length < 30; d.setUTCDate(d.getUTCDate() - 1)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.unshift(new Date(d));
  }
  return days;
}

async function buildData(reference) {
  const data = Object.fromEntries(names.map(name => [name, []]));
  const days = academicDays(reference);
  const assignedAt = new Date(days[0].getTime() - 86400000);
  const [studentPassword, driverPassword, adminPassword] = await Promise.all(['Student@123', 'Driver@123', 'Admin@123'].map(p => bcrypt.hash(p, 10)));
  const admin = { _id: oid('admin', 1), adminId: 'ADM-SEED-001', name: 'Synthetic Transport Admin', email: 'transport.admin@gsfcuniversity.ac.in', phone: '9000000900', password: adminPassword, department: 'Transportation' };
  data.Admin.push(admin);
  routes.forEach(([registration, stops], i) => {
    const n = i + 1;
    const bus = { _id: oid('bus', n), busNumber: registration, registrationNumber: registration, capacity: 50, status: 'active', assignedDriver: oid('driver', n) };
    const route = { _id: oid('route', n), routeCode: `ROUTE-${n}`, routeName: `${stops[0]} - GSFC University`, startPoint: stops[0], endPoint: 'GSFC University', assignedBus: bus._id, assignedDriver: bus.assignedDriver, status: 'active', description: 'campus-dev-seed-v1; synthetic pickup times; destination follows final pickup.', timings: '06:50 - 08:10 (development timings)', pickupPoints: [] };
    stops.forEach((name, j) => {
      const minutes = 410 + j * 10;
      const point = { _id: oid('pickup', `${n}-${j}`), name, location: `${name}, Vadodara`, route: route._id, sequence: j + 1, pickupTime: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, status: 'active' };
      route.pickupPoints.push(point._id); data.PickupPoint.push(point);
    });
    data.Route.push(route); data.Bus.push(bus);
    data.Driver.push({ _id: bus.assignedDriver, driverId: `DRV-SEED-${String(n).padStart(3, '0')}`, name: driverNames[i], email: `${driverNames[i].toLowerCase().replace(' ', '.')}@gsfcuniversity.ac.in`, phone: String(9000000700 + n), licenseNumber: `GJ06-SEED-${String(n).padStart(6, '0')}`, password: driverPassword, isVerified: true, assignedBus: bus._id, assignedRoute: route._id, status: 'active' });
  });
  for (let i = 0; i < 500; i++) {
    const bt = i < 300, d2d = bt && i % 8 === 0;
    const year = d2d ? 24 + i % 3 : bt ? 23 + i % 4 : 24 + i % 3;
    const course = bt ? 'BT04' : i < 400 ? 'BC03' : 'BB03';
    const studentId = `${year}${course}${d2d ? 'D' : ''}${String(i + 1).padStart(3, '0')}`;
    const student = { _id: oid('student', i), studentId, collegeEmail: studentEmail(studentId), name: `${firstNames[i % 25]} ${lastNames[Math.floor(i / 25)]}`, phone: String(9000000000 + i), department: bt ? ['Computer Science', 'Mechanical Eng.', 'Civil Engineering'][i % 3] : i < 400 ? 'BCA' : 'BBA', semester: (26 - year) * 2 + (d2d ? 3 : 1), password: studentPassword, transportStatus: 'approved', isVerified: true };
    const route = data.Route[i % 13], bus = data.Bus[i % 13];
    const sequence = Math.floor(i / 13) + 1;
    const pickupPoint = route.pickupPoints[Math.floor(i / 13) % route.pickupPoints.length];
    const pass = busPassId(route.routeCode, sequence);
    data.Student.push(student);
    data.TransportRequest.push({ _id: oid('request', i), student: student._id, pickupPoint, requestedRoute: route._id, status: 'approved', requestDate: new Date(assignedAt.getTime() - 86400000), reviewedAt: assignedAt, reviewedBy: admin._id });
    data.BusAssignment.push({ _id: oid('assignment', i), student: student._id, bus: bus._id, route: route._id, pickupPoint, busPassId: pass, assignedBy: admin._id, assignedAt, status: 'active' });
    const presentDays = i % 20 === 0 ? 29 + i % 2 : i % 7 === 0 ? 18 + i % 5 : 23 + i % 6;
    days.forEach((date, j) => {
      const present = (j * 7 + i) % 30 < presentDays;
      const boardingTime = present ? new Date(date.getTime() + (90 + i % 40) * 60000) : null;
      data.Attendance.push({ _id: oid('attendance', `${i}-${date.toISOString().slice(0, 10)}`), student: student._id, driver: bus.assignedDriver, bus: bus._id, route: route._id, pickupPoint, assignment: oid('assignment', i), date, status: present ? 'present' : 'absent', boardingTime, markedAt: new Date(date.getTime() + 3 * 3600000) });
    });
  }
  return data;
}

function validateData(data) {
  for (const [name, expected] of Object.entries({ Admin: 1, Student: 500, Driver: 13, Bus: 13, Route: 13, TransportRequest: 500, BusAssignment: 500, Attendance: 15000 })) assert.equal(data[name].length, expected, `${name} count`);
  const maps = Object.fromEntries(names.map(name => [name, new Map(data[name].map(d => [key(d), d]))]));
  function unique(list, field) { assert.equal(new Set(list.map(d => key(d[field]))).size, list.length, `unique ${field}`); }
  unique(data.Student, 'studentId'); unique(data.Student, 'collegeEmail'); unique(data.Student, 'phone'); unique(data.Driver, 'email'); unique(data.Driver, 'licenseNumber'); unique(data.Bus, 'registrationNumber'); unique(data.BusAssignment, 'busPassId');
  for (const s of data.Student) { assert.match(s.studentId, enrollmentPattern); assert.equal(s.collegeEmail, studentEmail(s.studentId)); }
  const byStudent = new Map(data.BusAssignment.map(a => [key(a.student), a]));
  for (const a of data.BusAssignment) {
    for (const [field, model] of Object.entries({ student: 'Student', bus: 'Bus', route: 'Route', pickupPoint: 'PickupPoint', assignedBy: 'Admin' })) assert(maps[model].has(key(a[field])), `${field} exists`);
    const r = maps.Route.get(key(a.route));
    assert.equal(key(r.assignedBus), key(a.bus)); assert.equal(key(maps.PickupPoint.get(key(a.pickupPoint)).route), key(a.route));
    assert.match(a.busPassId, new RegExp(`^GSFC-${String(Number(r.routeCode.split('-')[1])).padStart(2, '0')}-\\d{3}$`));
  }
  for (const r of data.TransportRequest) { const a = byStudent.get(key(r.student)); assert.equal(key(r.pickupPoint), key(a.pickupPoint)); assert.equal(key(r.requestedRoute), key(a.route)); assert(maps.Admin.has(key(r.reviewedBy))); assert.equal(r.status, 'approved'); }
  for (const b of data.Bus) { assert(data.BusAssignment.filter(a => key(a.bus) === key(b) && a.status === 'active').length <= b.capacity); const d = maps.Driver.get(key(b.assignedDriver)); assert.equal(key(d.assignedBus), key(b)); }
  for (const r of data.Route) { const d = maps.Driver.get(key(r.assignedDriver)); assert.equal(key(d.assignedRoute), key(r)); assert.equal(key(d.assignedBus), key(r.assignedBus)); r.pickupPoints.forEach(p => assert.equal(key(maps.PickupPoint.get(key(p)).route), key(r))); }
  const attendanceKeys = new Set();
  for (const a of data.Attendance) {
    const assignment = byStudent.get(key(a.student)); assert(assignment);
    for (const field of ['bus', 'route', 'pickupPoint']) assert.equal(key(a[field]), key(assignment[field]));
    assert.equal(key(a.assignment), key(assignment)); assert.equal(a.busPassId, undefined);
    assert.equal(key(a.driver), key(maps.Bus.get(key(a.bus)).assignedDriver));
    const date = new Date(a.date); assert(![0, 6].includes(date.getUTCDay())); assert(date >= new Date(assignment.assignedAt));
    const k = `${key(a.student)}:${date.toISOString()}`; assert(!attendanceKeys.has(k)); attendanceKeys.add(k);
  }
  return { ...Object.fromEntries(names.map(n => [n, data[n].length])), diplomaToDegree: data.Student.filter(s => /BT04D/.test(s.studentId)).length, duplicates: 0, orphans: 0, capacityViolations: 0 };
}

async function seedDatabase(uri, reference = day()) {
  const target = new URL(uri);
  const database = decodeURIComponent(target.pathname.slice(1));
  if (process.env.NODE_ENV === 'production' || !/^campus_bus_(seed_dev|test)(?:_[a-z0-9_]+)?$/.test(database)) throw new Error('Seeding requires a dedicated campus_bus_seed_dev or campus_bus_test database. No data changed.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  assert.equal(mongoose.connection.name, database);
  const data = await buildData(reference);
  validateData(data);
  for (const name of names) {
    await models[name].init();
    // Validate every document before any cleanup, including bulk password hashes.
    for (const doc of data[name]) await new models[name](doc).validate();
    const allowed = data[name].map(d => d._id);
    // Attendance IDs vary by day; ownership is verified through seeded student IDs.
    const unknown = name === 'Attendance'
      ? await models[name].exists({ student: { $nin: data.Student.map(s => s._id) } })
      : await models[name].exists({ _id: { $nin: allowed } });
    if (unknown) throw new Error(`Unrecognized ${name} records in ${database}. Cleanup refused; use a new dedicated development database.`);
  }
  const previous = await models.Student.countDocuments();
  await mongoose.connection.transaction(async session => {
    for (const name of [...names].reverse()) await models[name].deleteMany({}, { session });
    for (const name of names) await models[name].insertMany(data[name], { session, ordered: true });
  });
  const stored = Object.fromEntries(await Promise.all(names.map(async n => [n, await models[n].find().lean()])));
  return { database, cleanupPerformed: previous > 0, ...validateData(stored), firstAttendanceDate: data.Attendance[0].date.toISOString().slice(0, 10), lastAttendanceDate: academicDays(reference).at(-1).toISOString().slice(0, 10), sampleStudentEmail: data.Student[0].collegeEmail, sampleDriverEmail: data.Driver[0].email };
}
if (require.main === module) {
  seedDatabase(process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27019/campus_bus_seed_dev?replicaSet=campusdev')
    .then(summary => console.log(JSON.stringify(summary, null, 2)))
    .catch(error => { console.error(error.message.replace(/mongodb[^\s]+/g, '[database URI]')); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
module.exports = { seedDatabase, buildData, validateData, academicDays };
