// Read-only verification against the configured database; never seeds or deletes records.
const assert = require('node:assert/strict');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
const mongoose = require('mongoose');
const connect = require('../common/config/db');
const app = require('../app');
const Attendance = require('../database/models/Attendance');
const { day } = require('../common/utils/http');
let server, base, token, checks = 0;
function check(name, value, expected) { assert.deepEqual(value, expected, name); checks++; console.log('PASS ' + name); }
async function get(params, authorized = true) {
  const response = await fetch(base + '/api/admin/attendance/records?' + new URLSearchParams(params), { headers: authorized ? { Authorization: 'Bearer ' + token } : {} });
  const raw = await response.text();
  assert.doesNotMatch(raw, /"password"|"emailVerificationToken"|"stack"/);
  return { status: response.status, bytes: Buffer.byteLength(raw), ...JSON.parse(raw) };
}
(async () => {
  await connect();
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = 'http://127.0.0.1:' + server.address().port;
  const logged = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'admin', email: 'transport.admin@gsfcuniversity.ac.in', password: 'Admin@123' }) });
  token = (await logged.json()).data.token;
  const date = day().toISOString().slice(0, 10);
  const first = await get({ date, page: 1, limit: 50 });
  check('protected endpoint', (await get({ date }, false)).status, 401);
  check('valid page succeeds', first.status, 200);
  check('bounded first page', first.data.length, Math.min(50, await Attendance.countDocuments({ date: day() })));
  check('total includes every matching record', first.pagination.total, await Attendance.countDocuments({ date: day() }));
  check('every returned record matches requested date', first.data.every(r => r.date === date), true);
  check('initial payload under 100 KB', first.bytes < 100000, true);
  check('today present count exact', first.summary.todayPresent, await Attendance.countDocuments({ date: day(), status: 'present' }));
  check('historical total exact', first.summary.totalRecords, await Attendance.countDocuments());
  const second = await get({ date, page: 2, limit: 50 });
  check('pages do not overlap', second.data.some(r => first.data.some(f => f.id === r.id)), false);
  const allDates = await get({ page: 1, limit: 50 });
  check('all dates remains paginated', allDates.data.length <= 50, true);
  check('all dates total preserved', allDates.pagination.total, await Attendance.countDocuments());
  check('oversized page rejected', (await get({ limit: 10000 })).status, 400);
  check('invalid page rejected', (await get({ page: -1 })).status, 400);
  check('invalid date rejected', (await get({ date: '2026-02-31' })).status, 400);
  check('invalid bus rejected', (await get({ busId: 'invalid' })).status, 400);
  check('unmatched search empty', (await get({ search: 'NO-STUDENT-EXISTS-12345678' })).pagination.total, 0);
  if (first.data.length) {
    const row = first.data[0];
    const search = await get({ date, search: row.busPassId });
    check('pass search exact result', search.data.some(r => r.id === row.id), true);
    const raw = await Attendance.findById(row.id);
    const total = await Attendance.countDocuments({ student: raw.student });
    const present = await Attendance.countDocuments({ student: raw.student, status: 'present' });
    check('percentage uses complete history', row.attendanceRate, Math.round(present / total * 100));
    const filtered = await get({ date, busId: String(raw.bus), routeId: String(raw.route) });
    check('bus and route filtering exact', filtered.pagination.total, await Attendance.countDocuments({ date: day(), bus: raw.bus, route: raw.route }));
  }
  const exported = await get({ date, export: true });
  check('export includes all matching rows, not only visible page', exported.data.length, first.pagination.total);
  check('export IDs are unique', new Set(exported.data.map(r => r.id)).size, exported.data.length);
  console.log('PASS ' + checks + ' read-only attendance performance and correctness checks');
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(async () => { if (server) await new Promise(r => server.close(r)); await mongoose.disconnect(); });
