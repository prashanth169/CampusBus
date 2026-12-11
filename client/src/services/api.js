import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('campusbus_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/resend-otp',
  '/auth/google',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
  '/auth/config',
  '/drivers/register',
];

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const url = error.config?.url || '';
      const isPublicAuthRequest = PUBLIC_AUTH_PATHS.some((p) => url.includes(p));
      if (!isPublicAuthRequest) {
        localStorage.removeItem('campusbus_token');
        localStorage.removeItem('campusbus_user');
        if (!window.location.pathname.startsWith('/login')) {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  getConfig: () => api.get('/auth/config'),
  registerStudent: (data) => api.post('/auth/register/student', data),
  verifyOtp: (data) => api.post('/auth/verify-otp', data),
  resendOtp: (data) => api.post('/auth/resend-otp', data),
  login: (data) => api.post('/auth/login', data),
  googleAuth: (data) => api.post('/auth/google', data),
  completeGoogleStudent: (data) => api.post('/auth/google/complete-student', data),
  logout: () => api.post('/auth/logout'),
  getMe: () => api.get('/auth/me'),
  updateProfile: (data) => api.put('/auth/profile', data),
  changePassword: (data) => api.post('/auth/change-password', data),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  verifyResetOtp: (data) => api.post('/auth/verify-reset-otp', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
};

export const collegeAPI = {
  getAll: (params) => api.get('/colleges', { params }),
  getById: (id) => api.get(`/colleges/${id}`),
  create: (data) => api.post('/colleges', data),
  update: (id, data) => api.put(`/colleges/${id}`, data),
};

export const busAPI = {
  getAll: (params) => api.get('/buses', { params }),
  getById: (id) => api.get(`/buses/${id}`),
  getLiveLocation: (id, params) => api.get(`/buses/${id}/location`, { params }),
  create: (data) => api.post('/buses', data),
  update: (id, data) => api.put(`/buses/${id}`, data),
  delete: (id) => api.delete(`/buses/${id}`),
};

export const routeAPI = {
  getAll: (params) => api.get('/routes', { params }),
  getById: (id) => api.get(`/routes/${id}`),
  previewRoad: (stopIds) => api.post('/routes/preview-road', { stopIds }),
  recalculate: (id) => api.post(`/routes/${id}/recalculate`),
  create: (data) => api.post('/routes', data),
  update: (id, data) => api.put(`/routes/${id}`, data),
  delete: (id) => api.delete(`/routes/${id}`),
};

export const stopAPI = {
  geocode: (q) => api.get('/stops/geocode', { params: { q } }),
  reverseGeocode: (lat, lng) => api.get('/stops/reverse-geocode', { params: { lat, lng } }),
  getAll: (params) => api.get('/stops', { params }),
  create: (data) => api.post('/stops', data),
  update: (id, data) => api.put(`/stops/${id}`, data),
  proposeRoadFix: (id) => api.post(`/stops/${id}/propose-road-fix`),
  approveRoadFix: (id, data) => api.post(`/stops/${id}/approve-road-fix`, data),
  delete: (id) => api.delete(`/stops/${id}`),
};

export const studentAPI = {
  getMyDashboard: () => api.get('/students/me/dashboard'),
  updateMyProfile: (data) => api.put('/students/me/profile', data),
  getTravelEta: (data) => api.post('/students/me/travel-eta', data),
  getAll: (params) => api.get('/students', { params }),
  getById: (id) => api.get(`/students/${id}`),
  create: (data) => api.post('/students', data),
  update: (id, data) => api.put(`/students/${id}`, data),
  delete: (id) => api.delete(`/students/${id}`),
};

export const driverAPI = {
  register: (data) => api.post('/drivers/register', data),
  registerGoogle: (data) => api.post('/drivers/register/google', data),
  getRequests: (params) => api.get('/drivers/requests', { params }),
  approveRequest: (id, data) => api.post(`/drivers/requests/${id}/approve`, data),
  rejectRequest: (id, data) => api.post(`/drivers/requests/${id}/reject`, data),
  getMyDashboard: () => api.get('/drivers/me/dashboard'),
  getAll: (params) => api.get('/drivers', { params }),
  getById: (id) => api.get(`/drivers/${id}`),
  create: (data) => api.post('/drivers', data),
  update: (id, data) => api.put(`/drivers/${id}`, data),
  delete: (id) => api.delete(`/drivers/${id}`),
};

export const tripAPI = {
  start: (data) => api.post('/trips/start', data),
  updateLocation: (id, data) => api.post(`/trips/${id}/location`, data),
  updateStops: (id, data) => api.put(`/trips/${id}/stops`, data),
  cancel: (id, data) => api.post(`/trips/${id}/cancel`, data),
  reportDelay: (id, data) => api.post(`/trips/${id}/delay`, data),
  reportEmergency: (id, data) => api.post(`/trips/${id}/emergency`, data),
  complete: (id) => api.post(`/trips/${id}/complete`),
  getActive: (params) => api.get('/trips/active', { params }),
  getHistory: (params) => api.get('/trips/history', { params }),
  getById: (id) => api.get(`/trips/${id}`),
};

export const scheduleAPI = {
  getAll: (params) => api.get('/schedules', { params }),
  getDaily: (params) => api.get('/schedules/daily', { params }),
  create: (data) => api.post('/schedules', data),
  update: (id, data) => api.put(`/schedules/${id}`, data),
  delete: (id) => api.delete(`/schedules/${id}`),
};

export const attendanceAPI = {
  getMy: () => api.get('/attendance/my'),
  getDaily: (params) => api.get('/attendance/daily', { params }),
  record: (data) => api.post('/attendance', data),
};

export const notificationAPI = {
  getNotifications: () => api.get('/notifications'),
  markAsRead: (id) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all'),
  broadcast: (data) => api.post('/notifications/broadcast', data),
  getVapidPublicKey: () => api.get('/notifications/vapid-public-key'),
  getPushStatus: () => api.get('/notifications/push/status'),
  subscribePush: (data) => api.post('/notifications/push/subscribe', data),
  updatePushPreferences: (data) => api.put('/notifications/push/preferences', data),
  unsubscribePush: (data) => api.post('/notifications/push/unsubscribe', data),
};

export const analyticsAPI = {
  getDashboardStats: (params) => api.get('/analytics/dashboard', { params }),
  getSystemHealth: () => api.get('/analytics/system-health'),
};

export default api;
