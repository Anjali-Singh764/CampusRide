import api from '../../common/services/api';

const title = value => value ? value[0].toUpperCase() + value.slice(1) : '';
const date = value => value ? String(value).slice(0, 10) : '';
const identity = d => ({ ...d, id: d._id });
export const requestRow = d => ({ ...identity(d), studentId: d.student?._id, pickupPointId: d.pickupPoint?._id, routeId: d.requestedRoute?._id,
  student: d.student?.name || 'Unknown student', enrollmentNumber: d.student?.studentId || '', department: d.student?.department || '', email: d.student?.collegeEmail || '', phone: d.student?.phone || '',
  pickupPoint: d.pickupPoint?.name || '', status: title(d.status), requestDate: date(d.requestDate), busPassId: d.assignment?.busPassId || '', rejectionReason: d.rejectionReason || '' });
const transforms = {
  students: d => ({ ...identity(d), enrollmentNo: d.studentId, email: d.collegeEmail, status: d.transportStatus === 'approved' ? 'Active' : title(d.transportStatus), assignedBus: d.assignment?.bus?.busNumber || 'Unassigned', assignedRoute: d.assignment?.route?.routeName || 'Unassigned', pickupPoint: d.assignment?.pickupPoint?.name || 'Unassigned' }),
  drivers: d => ({ ...identity(d), assignedBusId: d.assignedBus?._id || '', assignedBus: d.assignedBus?.busNumber || 'Unassigned', status: title(d.status) }),
  buses: d => ({ ...identity(d), assignedDriverId: d.assignedDriver?._id || '', assignedDriver: d.assignedDriver?.name || 'Unassigned', assignedRouteId: d.assignedRoute?._id || '', status: title(d.status) }),
  routes: d => ({ ...identity(d), pickupPoints: d.pickupPoints?.length || 0, timing: d.timings || '', assignedBusId: d.assignedBus?._id || '', assignedBus: d.assignedBus?.busNumber || d.assignedBus?.registrationNumber || '', status: title(d.status) }),
  pickupPoints: d => ({ ...identity(d), pickupPoint: d.name, address: d.location, routeId: d.route?._id, route: d.route?.routeName || '', status: title(d.status), pickupTime: d.pickupTime || '' }),
  requests: requestRow,
  assignments: d => ({ ...identity(d), student: d.student?.name || 'Unknown student', enrollmentNumber: d.student?.studentId || '', bus: d.bus?.busNumber || '', route: d.route?.routeName || '', pickupPoint: d.pickupPoint?.name || '', assignedDate: date(d.assignedAt), status: title(d.status) }),
};
const endpoints = { pickupPoints: 'pickup-points', requests: 'transport-requests' };
export async function loadAdminData(resource, signal) {
  const { data: response } = await api.get(`/admin/${endpoints[resource] || resource}`, { signal });
  if (transforms[resource]) {
    if (!Array.isArray(response.data)) throw new Error('Invalid list response.');
    return response.data.map(transforms[resource]);
  }
  if (resource === 'profile') {
    const d = response.data;
    return { ...d, phone: d.phone || '', role: 'Administrator', employeeId: d.adminId, joinedDate: date(d.createdAt), officeLocation: '—' };
  }
  return response.data;
}
export const saveRecord = (resource, id, payload) => id ? api.put(`/admin/${endpoints[resource] || resource}/${id}`, payload) : api.post(`/admin/${endpoints[resource] || resource}`, payload);
export const deleteRecord = (resource, id) => api.delete(`/admin/${endpoints[resource] || resource}/${id}`);
export { api };
