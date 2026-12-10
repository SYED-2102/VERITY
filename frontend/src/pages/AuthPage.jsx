import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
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

  const handleGoogleSuccess = async (credential) => {
    setError("");
    setGoogleCredential(credential);
    const payload = decodeJwtPayload(credential);
    if (payload?.email) {
      setGoogleEmail(payload.email);
    }

    if (mode === "login" && !showResetPassword) {
      setSubmitting(true);
      try {
        const user = await googleLogin(credential, role);
        navigate(user.role === "recruiter" ? "/recruiter" : "/candidate");
      } catch (err) {
        setError(err.message || "Google Sign-In failed");
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleGoogleRegister = async (e) => {
    e.preventDefault();
    if (!googleCredential) return;
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const user = await googleRegister(googleCredential, password, role);
      navigate(user.role === "recruiter" ? "/recruiter" : "/candidate");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleResetPassword = async (e) => {
    e.preventDefault();
    if (!googleCredential) return;
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await googleResetPassword(googleCredential, password);
      setMode("login");
      setShowResetPassword(false);
      setGoogleCredential(null);
      setPassword("");
      setConfirmPassword("");
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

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
            className={`btn ${mode === "login" && !showResetPassword ? "btn-primary" : "btn-secondary"}`}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("login");
              setShowResetPassword(false);
              setGoogleCredential(null);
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
              setShowResetPassword(false);
              setGoogleCredential(null);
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

        {showResetPassword ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <h3 style={{ margin: "0 0 4px", fontSize: "16px" }}>Reset Password with Google Verification</h3>
            <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)" }}>
              Authenticate with your Google account to verify your identity before setting a new password.
            </p>

            {!googleCredential ? (
              <div style={{ marginTop: "12px", display: "flex", justifyContent: "center" }}>
                <GoogleSignInButton onSuccess={handleGoogleSuccess} text="continue_with" />
              </div>
            ) : (
              <form onSubmit={handleGoogleResetPassword} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {googleEmail && (
                  <div className="badge badge-blue" style={{ alignSelf: "flex-start" }}>
                    Verified Email: {googleEmail}
                  </div>
                )}
                <div>
                  <label className="label">New Password</label>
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
                <div>
                  <label className="label">Confirm New Password</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? "Resetting..." : "Set New Password"}
                </button>
              </form>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: "8px" }}
              onClick={() => {
                setShowResetPassword(false);
                setGoogleCredential(null);
                setError("");
              }}
            >
              Back to Sign In
            </button>
          </div>
        ) : mode === "register" ? (
          <div>
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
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

              <div>
                <label className="label">Confirm Password</label>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Creating Account..." : `Register as ${role === "recruiter" ? "Recruiter" : "Candidate"}`}
              </button>
            </form>

            {hasGoogleAuth && (
              <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
                <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", marginBottom: "10px" }}>
                  Or register with Google OAuth 2.0
                </div>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <GoogleSignInButton onSuccess={handleGoogleSuccess} text="signup_with" />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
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
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label className="label">Password</label>
                  <button
                    type="button"
                    style={{
                      background: "none",
                      border: "none",
                      color: "#60a5fa",
                      fontSize: "12px",
                      cursor: "pointer",
                      padding: 0
                    }}
                    onClick={() => {
                      setShowResetPassword(true);
                      setGoogleCredential(null);
                      setError("");
                    }}
                  >
                    Forgot Password?
                  </button>
                </div>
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
                {submitting ? "Please wait..." : "Sign In"}
              </button>
            </form>

            <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", marginBottom: "10px" }}>
                Or continue with Google OAuth 2.0
              </div>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <GoogleSignInButton onSuccess={handleGoogleSuccess} text="signin_with" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

      <div style={{ marginTop: "24px", display: "flex", gap: "16px", fontSize: "12px", color: "var(--text-secondary)" }}>
        <Link to="/privacy" style={{ color: "var(--text-secondary)", textDecoration: "none" }}>Privacy Policy</Link>
        <span>•</span>
        <Link to="/terms" style={{ color: "var(--text-secondary)", textDecoration: "none" }}>Terms of Service</Link>
      </div>
}
