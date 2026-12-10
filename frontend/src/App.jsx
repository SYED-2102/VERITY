import React, { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import SplashScreen from "./components/SplashScreen.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import RecruiterHome from "./pages/RecruiterHome.jsx";
import CandidateHome from "./pages/CandidateHome.jsx";
import InterviewRoom from "./pages/InterviewRoom.jsx";
import InterviewReport from "./pages/InterviewReport.jsx";
import { PrivacyPage, TermsPage } from "./pages/PrivacyPage.jsx";

function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/" replace />;
  if (role && user.role !== role) {
    return <Navigate to={user.role === "recruiter" ? "/recruiter" : "/candidate"} replace />;
  }
  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <AuthPage />;
  return <Navigate to={user.role === "recruiter" ? "/recruiter" : "/candidate"} replace />;
}

export default function App() {
  const [backendReady, setBackendReady] = useState(false);

  if (!backendReady) {
    return <SplashScreen onReady={() => setBackendReady(true)} />;
  }

  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route
            path="/recruiter"
            element={
              <ProtectedRoute role="recruiter">
                <RecruiterHome />
              </ProtectedRoute>
            }
          />
          <Route
            path="/candidate"
            element={
              <ProtectedRoute role="candidate">
                <CandidateHome />
              </ProtectedRoute>
            }
          />
          <Route
            path="/interview/:id"
            element={
              <ProtectedRoute role="candidate">
                <InterviewRoom />
              </ProtectedRoute>
            }
          />
          <Route
            path="/report/:id"
            element={
              <ProtectedRoute>
                <InterviewReport />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

