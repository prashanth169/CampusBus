import axios from 'axios';

const api = axios.create({
   baseURL: 'https://campusbus-ov81.onrender.com/api',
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

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const isLoginRequest = error.config.url.includes('/auth/login');
      if (!isLoginRequest) {
        localStorage.removeItem('campusbus_token');
        localStorage.removeItem('campusbus_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
  changePassword: (data) => api.post('/auth/change-password', data),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
};

export const busAPI = {
  getAll: (params) => api.get('/buses', { params }),
  getById: (id) => api.get(`/buses/${id}`),
  getLiveLocation: (id) => api.get(`/buses/${id}/location`),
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
  getAll: () => api.get('/stops'),
  create: (data) => api.post('/stops', data),
  update: (id, data) => api.put(`/stops/${id}`, data),
  delete: (id) => api.delete(`/stops/${id}`),
};

export const studentAPI = {
  getMyDashboard: () => api.get('/students/me/dashboard'),
  getAll: (params) => api.get('/students', { params }),
  getById: (id) => api.get(`/students/${id}`),
  create: (data) => api.post('/students', data),
  update: (id, data) => api.put(`/students/${id}`, data),
  delete: (id) => api.delete(`/students/${id}`),
};

export const driverAPI = {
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
  reportDelay: (id, data) => api.post(`/trips/${id}/delay`, data),
  reportEmergency: (id, data) => api.post(`/trips/${id}/emergency`, data),
  complete: (id) => api.post(`/trips/${id}/complete`),
  getActive: () => api.get('/trips/active'),
  getHistory: (params) => api.get('/trips/history', { params }),
  getById: (id) => api.get(`/trips/${id}`),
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
};

export const analyticsAPI = {
  getDashboardStats: () => api.get('/analytics/dashboard'),
  getSystemHealth: () => api.get('/analytics/system-health'),
};

export default api;
