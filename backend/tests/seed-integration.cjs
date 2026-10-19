const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { seedDatabase } = require('../database/seed/seedDatabase');
const { day } = require('../common/utils/http');
const { dateFilter } = require('../common/services/attendanceAnalytics');
const Student = require('../database/models/Student');
const Attendance = require('../database/models/Attendance');
const BusAssignment = require('../database/models/BusAssignment');
const database = `campus_bus_test_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27019/campus_bus_seed_dev?replicaSet=campusdev');
uri.pathname = `/${database}`;
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
const app = require('../app');
let server, base, checks = 0;
function check(name, actual, expected) { assert.deepEqual(actual, expected, name); checks++; console.log(`PASS ${name}`); }
async function request(path, token, method = 'GET', body) {
  const res = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const json = await res.json();
  assert.doesNotMatch(JSON.stringify(json), /"password"|"emailVerificationToken"|"stack"/);
  return { status: res.status, ...json };
}
async function main() {
  const seed = await seedDatabase(uri.toString());
  check('first seed: exact students', seed.Student, 500);
  check('first seed: attendance', seed.Attendance, 15000);
  check('D2D count', seed.diplomaToDegree, 38);
  const again = await seedDatabase(uri.toString());
  check('repeat seed performs owned-data cleanup', again.cleanupPerformed, true);
  check('repeat seed no duplicates', again.duplicates, 0);
  check('repeat seed no orphans', again.orphans, 0);
  check('repeat seed no capacity violations', again.capacityViolations, 0);
  check('exact nine models', mongoose.modelNames().length, 9);
  check('pass IDs stored only in assignments', await Attendance.collection.countDocuments({ busPassId: { $exists: true } }), 0);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const tokens = {};
  for (const [role, email, password] of [['admin','transport.admin@gsfcuniversity.ac.in','Admin@123'], ['student',seed.sampleStudentEmail,'Student@123'], ['driver',seed.sampleDriverEmail,'Driver@123']]) {
    const result = await request('/auth/login', null, 'POST', { role, email, password });
    check(`${role} actual password login`, result.status, 200); tokens[role] = result.data.token;
  }
  check('unauthenticated access denied', (await request('/admin/dashboard')).status, 401);
  check('student cannot view admin', (await request('/admin/dashboard', tokens.student)).status, 403);
  const list = await request('/admin/students?page=1&limit=20',tokens.admin);
  check('student pagination total',list.pagination.total,500); check('student page size',list.data.length,20);
  const search=await request('/admin/students?search=25BT04',tokens.admin); check('enrollment search', search.data.length > 0 && search.data.every(s => s.studentId.includes('25BT04')), true);
  for (const [resource, count] of [['drivers',13],['buses',13],['routes',13],['pickup-points',67],['assignments',500],['transport-requests',500]]) check(`admin ${resource}`, (await request(`/admin/${resource}`,tokens.admin)).data.length,count);
  const dashboard=(await request('/admin/dashboard',tokens.admin)).data;
  check('admin dashboard count',dashboard.totalStudents,500); check('admin graph actual records',dashboard.attendanceTrend.length > 0,true);
  check('admin graph values',dashboard.attendanceTrend.every(d=>d.present+d.absent===500),true);
  const profile=(await request('/students/profile',tokens.student)).data;
  check('enrollment/email relationship',profile.collegeEmail,profile.studentId.toLowerCase()+'@gsfcuniversity.ac.in');
  const own=(await request('/students/assignment',tokens.student)).data;
  check('student permanent pass',own.busPassId,'GSFC-01-001');
  check('student request pickup matches assignment',(await request('/students/transport-request',tokens.student)).data.pickupPoint._id,own.pickupPoint._id);
  const records=(await request('/students/attendance',tokens.student)).data;
  check('student attendance contains thirty days',records.length,30); check('student isolation',records.every(r=>r.student===profile._id),true);
  const sd=(await request('/students/dashboard',tokens.student)).data;
  check('student graph only own records',sd.attendanceTrend.every(d=>d.present+d.absent===1),true);
  check('student percentage from records',sd.attendance.percentage,Math.round(records.filter(r=>r.status==='present').length/30*100));
  check('driver assigned bus',(await request('/driver/bus',tokens.driver)).data._id,own.bus._id);
  check('driver assigned route',(await request('/driver/route',tokens.driver)).data._id,own.route._id);
  const passengers=(await request('/driver/students',tokens.driver)).data;
  check('driver passenger count',passengers.length,39);
  check('driver pass verification',(await request('/driver/verify-bus-pass',tokens.driver,'POST',{busPassId:own.busPassId})).status,200);
  check('wrong bus pass denied',[403,404].includes((await request('/driver/verify-bus-pass',tokens.driver,'POST',{busPassId:'GSFC-02-001'})).status),true);
  check('driver today endpoint',(await request('/driver/attendance/today',tokens.driver)).status,200);
  const dd=(await request('/driver/dashboard',tokens.driver)).data; check('driver dashboard assigned count',dd.assignedStudents,39);
  const today=day();
  for (const [type,params] of [['daily',{date:seed.lastAttendanceDate}],['monthly',{month:today.getUTCMonth()+1,year:today.getUTCFullYear()}],['yearly',{year:today.getUTCFullYear()}]]) {
    const report=(await request('/admin/reports?'+new URLSearchParams({type,...params}),tokens.admin)).data;
    check(`${type} report matches MongoDB`,report.totals.records,await Attendance.countDocuments(dateFilter(params)));
  }
  const actual=(await request('/admin/attendance?date='+seed.lastAttendanceDate,tokens.admin)).data;
  check('admin date filter',actual.length,500);check('attendance resolves pass ID',actual.every(r=>/^GSFC-\d{2}-\d{3}$/.test(r.busPassId)),true);
  const missing=await request('/auth/signup',null,'POST',{role:'student',name:'Synthetic Invalid',phone:'9000000991',password:'Student@123',studentId:'25BT04D240',collegeEmail:'other@gsfcuniversity.ac.in',department:'Computer Science'});
  check('mismatched university email rejected',missing.status,400);
  // Concurrent allocations prove per-route sequencing remains unique after seeding.
  const newStudents=[];
  for(const serial of ['501','502']) {
    const studentId='26BT04'+serial;
    const signup=await request('/auth/signup',null,'POST',{role:'student',name:'Synthetic Extra '+serial,phone:'9000000'+serial,password:'Student@123',studentId,collegeEmail:studentId.toLowerCase()+'@gsfcuniversity.ac.in',department:'Computer Science'});
    check('new valid enrollment accepted '+serial,signup.status,201);
    const submitted=await request('/students/transport-request',signup.data.token,'POST',{pickupPointId:own.pickupPoint._id});
    check('new request '+serial,submitted.status,201);
    check('admin approval '+serial,(await request(`/admin/transport-requests/${submitted.data._id}/approve`,tokens.admin,'PUT')).status,200);
    newStudents.push(signup.data._id);
  }
  const allocations=await Promise.all(newStudents.map(studentId=>request('/admin/students/allocate',tokens.admin,'POST',{studentId,busId:own.bus._id,routeId:own.route._id,pickupPointId:own.pickupPoint._id,busPassId:'IGNORED'})));
  check('concurrent allocations succeed',allocations.map(r=>r.status),[201,201]);
  check('per-route sequence continues; frontend pass ignored',allocations.map(r=>r.data.busPassId).sort(),['GSFC-01-040','GSFC-01-041']);
  check('unique assigned students',await BusAssignment.countDocuments({status:'active'}),502);
  await assert.rejects(()=>seedDatabase(uri.toString()),/Unrecognized Student/);checks++;console.log('PASS seed refuses unknown records');
  check('refused cleanup preserved data',await Student.countDocuments(),502);
  console.log(JSON.stringify({checks,failed:0,database,seed},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  if(mongoose.connection.readyState===1){assert.match(database,/^campus_bus_test_\d+_[a-f0-9]{8}$/);assert.equal(mongoose.connection.name,database);await mongoose.connection.dropDatabase();}
  await mongoose.disconnect();
});
