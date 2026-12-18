import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

// Clean up any legacy persistent localStorage credentials from older versions
try {
  localStorage.removeItem('nexora_token');
  localStorage.removeItem('nexora_user');
} catch {
  // Ignore storage errors
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 90000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('nexora_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl = String(error.config?.url || '');
    const path = window.location.pathname;
    if (
      error.response?.status === 401 &&
      !['/login', '/', '/forgot-password', '/reset-password'].includes(path) &&
      !reqUrl.includes('/auth/me')
    ) {
      sessionStorage.removeItem('nexora_token');
      sessionStorage.removeItem('nexora_user');
      localStorage.removeItem('nexora_session_active');
      const detail = String(error.response?.data?.detail || '').toLowerCase();
      const reason = detail.includes('inactivity') ? 'idle' : 'expired';
      window.location.href = `/login?reason=${reason}`;
    }
    return Promise.reject(error);
  }
);

export default api;
