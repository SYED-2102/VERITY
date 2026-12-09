import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../context/AuthContext.jsx";

function decodeJwtPayload(token) {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export default function AuthPage() {
  const { login, register, googleLogin, googleRegister, googleResetPassword } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState("candidate");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleCredential, setGoogleCredential] = useState(null);
  const [googleEmail, setGoogleEmail] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  const hasGoogleAuth = googleClientId.length > 0;
  const googleBtnRef = useRef(null);

  const handleGoogleSuccess = (response) => {
    if (response.credential) {
      setGoogleCredential(response.credential);
      const payload = decodeJwtPayload(response.credential);
      if (payload?.email) {
        setGoogleEmail(payload.email);
      }
    }
  };

  const handleGoogleFailure = () => {
    setError("Google sign-in failed. Please try again.");
  };

  useEffect(() => {
    if (hasGoogleAuth && googleBtnRef.current) {
      GoogleLogin.renderButton(googleBtnRef.current, {
        onSuccess: handleGoogleSuccess,
        onError: handleGoogleFailure,
      });
    }
  }, [hasGoogleAuth]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user =
        mode === "login"
          ? await login(email, password)
          : await register(name, email, password, role);

      navigate(user.role === "recruiter" ? "/recruiter" : "/candidate");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px"
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: "440px", padding: "28px" }}>
        <div style={{ marginBottom: "20px" }}>
          <div style={{ fontSize: "26px", fontWeight: 800, color: "#60a5fa" }}>Verity</div>
          <p style={{ margin: "6px 0 0", color: "var(--text-secondary)", fontSize: "14px" }}>
            AI-Powered Hiring & Adaptive Interviewing Platform
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
          <button
            type="button"
            className={`btn ${mode === "login" ? "btn-primary" : "btn-secondary"}`}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${mode === "register" ? "btn-primary" : "btn-secondary"}`}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="alert-error" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {mode === "register" && (
            <>
              <div>
                <label className="label">Full Name</label>
                <input
                  className="input"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                />
              </div>

              <div>
                <label className="label">Account Role</label>
                <div className="grid-2">
                  <button
                    type="button"
                    className={`btn ${role === "candidate" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setRole("candidate")}
                  >
                    Candidate
                  </button>
                  <button
                    type="button"
                    className={`btn ${role === "recruiter" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setRole("recruiter")}
                  >
                    Recruiter
                  </button>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="label">Email Address</label>
            <input
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "login"
              ? "Sign In"
              : `Register as ${role === "recruiter" ? "Recruiter" : "Candidate"}`}
          </button>
        </form>

        {hasGoogleAuth ? (
          <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", marginBottom: "10px" }}>
              Or continue with Google OAuth 2.0
            </div>
            <div ref={googleBtnRef} style={{ display: "flex", justifyContent: "center" }} />
          </div>
        ) : (
          <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center" }}>
              Google Sign-In is disabled: VITE_GOOGLE_CLIENT_ID is not configured
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
