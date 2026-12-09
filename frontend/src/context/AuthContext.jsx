import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "../services/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await api.login({ email, password });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async (name, email, password, role) => {
    const res = await api.register({ name, email, password, role });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const googleRegister = async (credential, password, role) => {
    const res = await api.googleRegister({ credential, password, role });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const googleResetPassword = async (credential, newPassword) => {
    const res = await api.googleResetPassword({ credential, newPassword });
    return res;
  };

  const googleLogin = async (credential, role) => {
    const res = await api.googleLogin({ credential, role });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
  };

  const deleteAccount = async () => {
    await api.deleteAccount();
    logout();
  };

  const refreshUser = async () => {
    const res = await api.me();
    setUser(res.user);
    return res.user;
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, googleRegister, googleResetPassword, googleLogin, logout, deleteAccount, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
