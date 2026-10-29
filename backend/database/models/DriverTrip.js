const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', required: true },
  route: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
  date: { type: Date, required: true },
  departedStops: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PickupPoint' }],
  completedAt: { type: Date, default: null },
}, { timestamps: true });
schema.index({ bus: 1, route: 1, date: 1 }, { unique: true });
module.exports = mongoose.model('DriverTrip', schema);
