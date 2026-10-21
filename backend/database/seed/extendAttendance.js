const mongoose = require('mongoose');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { buildData } = require('./seedDatabase');
const { day, sameId } = require('../../common/utils/http');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const BusAssignment = require('../models/BusAssignment');
const digest = records => crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');
async function extendAttendance(uri, through, apply = false) {
  const target = new URL(uri);
  if (process.env.NODE_ENV === 'production' || !/^campus_bus_(seed_dev|test)(?:_[a-z0-9_]+)?$/.test(target.pathname.slice(1))) throw Error('Only dedicated demo/test databases are supported.');
  const end = day(through);
  if (end > day()) throw Error('Cannot generate future attendance.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const data = await buildData(end);
  const seededIds = data.Student.map(s => s._id);
  const students = await Student.find({ _id: { $in: seededIds } }).lean();
  const byStudent = new Map(students.map(s => [String(s._id), s]));
  const assignments = await BusAssignment.find({ _id: { $in: data.BusAssignment.map(a => a._id) }, status: 'active' }).populate('bus route pickupPoint').lean();
  const byAssignment = new Map(assignments.map(a => [String(a._id), a]));
  const allBefore = await Attendance.find().sort({ _id: 1 }).lean();
  const existing = new Set(allBefore.map(r => String(r.student) + '/' + r.date.toISOString().slice(0, 10)));
  const seededDates = allBefore.filter(r => byStudent.has(String(r.student))).map(r => r.date.getTime());
  if (!seededDates.length) throw Error('No existing seeded attendance to extend. Run the dedicated seed first.');
  const latest = new Date(Math.max(...seededDates));
  const earliest = new Date(Math.min(...seededDates));
  // Build records for missing weekdays in the current 30-day demo window only.
  const inserts = [];
  for (const record of data.Attendance) {
    const dateKey = record.date.toISOString().slice(0, 10);
    if (record.date < earliest || existing.has(String(record.student) + '/' + dateKey)) continue;
    const student = byStudent.get(String(record.student));
    const expected = data.Student.find(s => sameId(s._id, record.student));
    const a = byAssignment.get(String(record.assignment));
    if (!student || student.studentId !== expected.studentId || student.transportStatus !== 'approved' || !a) continue;
    if (!sameId(a.student, student._id) || !sameId(a.bus, record.bus) || !sameId(a.route, record.route) || !sameId(a.pickupPoint, record.pickupPoint)) throw Error('A demo assignment changed; review attendance before extending.');
    if (a.bus.status !== 'active' || a.route.status !== 'active' || !a.route.assignedDriver || !sameId(a.route.assignedDriver, a.bus.assignedDriver)) throw Error('A demo route has no consistent active bus/driver assignment.');
    record.driver = a.route.assignedDriver;
    await new Attendance(record).validate();
    inserts.push(record);
  }
  const summary = { database: mongoose.connection.name, through, previousLatest: latest.toISOString().slice(0, 10), before: allBefore.length, missing: inserts.length, dates: [...new Set(inserts.map(r => r.date.toISOString().slice(0, 10)))], applied: apply };
  if (apply && inserts.length) {
    await mongoose.connection.transaction(async session => {
      for (let i = 0; i < inserts.length; i += 500) await Attendance.bulkWrite(inserts.slice(i, i + 500).map(doc => ({ updateOne: { filter: { student: doc.student, date: doc.date }, update: { $setOnInsert: doc }, upsert: true, timestamps: false } })), { session });
    });
  }
  const preserved = await Attendance.find({ _id: { $in: allBefore.map(r => r._id) } }).sort({ _id: 1 }).lean();
  assert.equal(digest(preserved), digest(allBefore), 'Existing attendance must remain unchanged');
  summary.after = await Attendance.countDocuments();
  summary.existingRecordsPreserved = true;
  return summary;
}
if (require.main === module) {
  if (process.env.MONGO_DNS_SERVERS) require('node:dns').setServers(process.env.MONGO_DNS_SERVERS.split(',').map(s => s.trim()));
  const through = process.argv.find(arg => arg.startsWith('--through='))?.slice(10) || day().toISOString().slice(0, 10);
  extendAttendance(process.env.MONGO_URI || process.env.MONGODB_URI, through, process.argv.includes('--apply'))
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error(error.message.replace(/mongodb[^\s]+/g, '[URI]')); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
module.exports = { extendAttendance };
