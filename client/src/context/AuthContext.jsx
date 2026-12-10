import React, { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../services/api';
import { initSocket, disconnectSocket } from '../services/socket';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('campusbus_token'));
  const [loading, setLoading] = useState(true);
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [unreadCount, setUnreadCount] = useState(0);

  const setupSocketConnection = (authToken) => {
    const skt = initSocket(authToken);

    skt.on('connect', () => {
      setSocketStatus('connected');
    });

    skt.on('disconnect', () => {
      setSocketStatus('disconnected');
    });

    skt.on('reconnecting', () => {
      setSocketStatus('reconnecting');
    });

    skt.on('new_notification', () => {
      setUnreadCount((prev) => prev + 1);
    });
  };

  const applySession = (newToken, newUser, newProfile = null) => {
    localStorage.setItem('campusbus_token', newToken);
    localStorage.setItem('campusbus_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
    setProfile(newProfile);
    setupSocketConnection(newToken);
  };

  const clearSession = () => {
    localStorage.removeItem('campusbus_token');
    localStorage.removeItem('campusbus_user');
    disconnectSocket();
    setToken(null);
    setUser(null);
    setProfile(null);
    setUnreadCount(0);
    setSocketStatus('disconnected');
  };

  useEffect(() => {
    const fetchUser = async () => {
      const storedToken = localStorage.getItem('campusbus_token');
      if (storedToken) {
        try {
          const res = await authAPI.getMe();
          if (res.data.success) {
            setUser(res.data.user);
            setProfile(res.data.profile);
            setupSocketConnection(storedToken);
          } else {
            clearSession();
          }
        } catch (error) {
          console.warn('Failed to restore session:', error.message);
          clearSession();
        }
      }
      setLoading(false);
    };

    fetchUser();
    return () => disconnectSocket();
  }, []);

  const login = async (email, password, role) => {
    const res = await authAPI.login({ email, password, role });
    if (res.data.success) {
      applySession(res.data.token, res.data.user, res.data.profile);
      return { success: true, user: res.data.user };
    }
    return { success: false, message: res.data.message };
  };

  const googleLogin = async (payload) => {
    const res = await authAPI.googleAuth(payload);
    if (res.data.success && res.data.token) {
      applySession(res.data.token, res.data.user, res.data.profile);
    }
    return res.data;
  };

  const completeGoogleStudent = async (payload) => {
    const res = await authAPI.completeGoogleStudent(payload);
    if (res.data.success && res.data.token) {
      applySession(res.data.token, res.data.user, res.data.profile);
    }
    return res.data;
  };

  const verifyOtpLogin = async (email, otp) => {
    const res = await authAPI.verifyOtp({ email, otp });
    if (res.data.success && res.data.token) {
      applySession(res.data.token, res.data.user, res.data.profile);
    }
    return res.data;
  };

  const logout = async () => {
    try {
      if (localStorage.getItem('campusbus_token')) {
        await authAPI.logout().catch(() => {});
      }
    } finally {
      clearSession();
    }
  };

  const refreshUser = async () => {
    try {
      const res = await authAPI.getMe();
      if (res.data.success) {
        setUser(res.data.user);
        setProfile(res.data.profile);
      }
    } catch (e) {
      console.warn('Refresh user error:', e);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        token,
        loading,
        socketStatus,
        unreadCount,
        setUnreadCount,
        login,
        googleLogin,
        completeGoogleStudent,
        verifyOtpLogin,
        applySession,
        logout,
        refreshUser,
        isAuthenticated: !!user,
        isAdmin: user?.role === 'admin' || user?.role === 'superadmin',
        isSuperAdmin: user?.role === 'superadmin',
        isDriver: user?.role === 'driver',
        isStudent: user?.role === 'student',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
