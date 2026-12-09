import React, { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../services/api';
import { initSocket, disconnectSocket, getSocket } from '../services/socket';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('campusbus_token'));
  const [loading, setLoading] = useState(true);
  const [socketStatus, setSocketStatus] = useState('disconnected'); // 'connected' | 'reconnecting' | 'disconnected'
  const [unreadCount, setUnreadCount] = useState(0);

  // Initialize or fetch user on mount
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
            logout();
          }
        } catch (error) {
          console.warn('Failed to restore session:', error.message);
          logout();
        }
      }
      setLoading(false);
    };

    fetchUser();
    return () => disconnectSocket();
  }, []);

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

  const login = async (email, password, role) => {
    const res = await authAPI.login({ email, password, role });
    if (res.data.success) {
      const { token: newToken, user: newUser, profile: newProfile } = res.data;
      localStorage.setItem('campusbus_token', newToken);
      localStorage.setItem('campusbus_user', JSON.stringify(newUser));
      setToken(newToken);
      setUser(newUser);
      setProfile(newProfile);
      setupSocketConnection(newToken);
      return { success: true, user: newUser };
    }
    return { success: false, message: res.data.message };
  };

  const logout = () => {
    localStorage.removeItem('campusbus_token');
    localStorage.removeItem('campusbus_user');
    disconnectSocket();
    setToken(null);
    setUser(null);
    setProfile(null);
    setSocketStatus('disconnected');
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
