const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const express = require('express');
const mongoose = require('mongoose');
const connectDB = require('./common/config/db');
const app = express();
let connection;
// Share cold-start initialization across concurrent requests; retry failed connections.
app.use(async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET) throw new Error('JWT configuration is required.');
    if (mongoose.connection.readyState !== 1) {
      connection ??= connectDB().finally(() => { connection = undefined; });
      await connection;
    }
    next();
  } catch {
    res.status(503).json({ success: false, message: 'Service temporarily unavailable.' });
  }
});
app.use(require('./app'));
module.exports = app;
