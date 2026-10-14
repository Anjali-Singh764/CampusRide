const mongoose = require('mongoose');
const dns = require('node:dns');
// Optional process-only DNS override for networks that refuse Atlas SRV lookups.
if (process.env.MONGO_DNS_SERVERS) {
  dns.setServers(process.env.MONGO_DNS_SERVERS.split(',').map(value => value.trim()).filter(Boolean));
}
module.exports = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('Database configuration is required.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  console.log('MongoDB connected');
};
