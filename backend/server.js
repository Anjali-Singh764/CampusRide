const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const connectDB = require('./common/config/db');
const app = require('./app');
async function start() {
  if (!process.env.JWT_SECRET) throw new Error('JWT configuration is required.');
  await connectDB();
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Campus Bus backend listening on port ${port}`));
}
start().catch(error => {
  const authFailed = error.code === 18 || error.code === 8000 || error.codeName === 'AuthenticationFailed';
  console.error(authFailed
    ? 'Backend startup failed: MongoDB authentication failed. Check the database username and password in backend/.env (MONGO_URI or MONGODB_URI).'
    : 'Backend startup failed. Check database connectivity and JWT configuration.');
  process.exitCode = 1;
});
