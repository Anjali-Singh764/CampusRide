import api from "../../common/services/api.js";

function mapResponse(request, mapData) {
  return request.then((response) => ({
    ...response,
    data: {
      ...response.data,
      ...mapData(response.data.data),
    },
  }));
}

export const loginDriver = (credentials) =>
  api.post(
    "/auth/login",
    { ...credentials, role: "driver" },
    { skipAuth: true },
  );

export const getProfile = () =>
  mapResponse(
    Promise.all([
      api.get("/driver/profile"),
      api.get("/driver/bus"),
      api.get("/driver/route"),
    ]).then(([profile, bus, route]) => ({
      ...profile,
      data: {
        ...profile.data,
        data: {
          ...profile.data.data,
          assignedBus: bus.data.data,
          assignedRoute: route.data.data,
        },
      },
    })),
    (driver) => ({ driver }),
  );

export const getDashboard = () =>
  mapResponse(api.get("/driver/dashboard"), (data) => {
    const { driver, bus, route, assignedStudents, todayAttendance } = data;
    const boarded = Math.min(todayAttendance, assignedStudents);
    return {
      dashboard: {
        attendanceTrend: data.attendanceTrend || [],
        date: data.date,
        todayCounts: { boarded: data.todayAttendance, absent: data.absent, pending: data.pending },
        driverName: driver.name,
        driverId: driver.driverId,
        assignedBus: bus || {},
        assignedRoute: route
          ? {
              ...route,
              startPoint: route.startPoint,
              endPoint: route.endPoint,
            }
          : {},
        stats: {
          totalAssignedStudents: assignedStudents,
          boardedToday: boarded,
          remaining: Math.max(assignedStudents - boarded, 0),
          attendancePercentage: assignedStudents
            ? Math.round((boarded / assignedStudents) * 100)
            : 0,
        },
      },
    };
  });

export const getAssignedBus = () =>
  mapResponse(api.get("/driver/bus"), (bus) => ({ bus }));

export const getAssignedRoute = () =>
  mapResponse(api.get("/driver/route"), (route) => ({
    route: route
      ? {
          ...route,
          routeNumber: route.routeCode,
          stops: (route.pickupPoints || []).filter(point => point && point.status === 'active').map((point, index) => ({
            ...point,
            sequence: point.sequence ?? index + 1,
          })),
        }
      : null,
  }));

// Attendance is included in one response; avoid duplicate authentication and population queries.
export const getStudents = () => mapResponse(api.get('/driver/students'), assignments => ({
  students: assignments.map(({ student, busPassId, _id, pickupPoint, attendance }) => ({
    ...student, assignmentId: _id, busPassId, pickupPoint,
    status: attendance?.status === 'present' ? 'Boarded' : attendance?.status === 'absent' ? 'Absent' : 'Pending',
    time: attendance?.boardingTime || null,
  })),
}));
export const advanceTrip = (body) => api.post('/driver/trip/advance', body);

export const verifyPass = (busPassId) =>
  mapResponse(api.post("/driver/verify-bus-pass", { busPassId }), (assignment) => ({
    student: {
      ...assignment.student,
      busPassId: assignment.busPassId,
      status: assignment.student.transportStatus,
    },
  }));

export const recordAttendance = (busPassId) =>
  mapResponse(api.post("/driver/attendance", { busPassId }), (attendance) => ({
    attendance: { ...attendance, time: attendance.boardingTime },
  }));

export const getTodayAttendance = () => getStudents().then(response => {
  const students = response.data.students;
  const boarded = students.filter(s => s.status === "Boarded").length;
  return {
    ...response,
    data: {
      ...response.data,
      summary: {
        totalAssigned: students.length,
        boarded,
        remaining: students.filter(s => s.status === "Pending").length,
        absent: students.filter(s => s.status === "Absent").length,
        attendancePercentage: students.length ? Math.round(boarded / students.length * 100) : 0,
      },
    },
  };
});
