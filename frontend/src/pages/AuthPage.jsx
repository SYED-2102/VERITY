import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, LockKeyhole, Mail, UserRound } from "lucide-react";
import Landing from "../components/Landing.jsx";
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
    <Landing>
      <div className="account-panel">
        <h2 id="account-title">
          {showResetPassword ? "Reset password" : mode === "login" ? "Welcome back" : "Create account"}
        </h2>
        <p className="account-switch">
          {mode === "login" ? "New to VeriSpoke?" : "Already have an account?"}{" "}
          <button
            type="button"
            className="text-action"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setShowResetPassword(false);
              setGoogleCredential(null);
              setError("");
            }}
          >
            {mode === "login" ? "Create account" : "Sign in"}
          </button>
        </p>

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}

        {showResetPassword ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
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
                  <label className="label" htmlFor="reset-password">New password</label>
                  <input
                    id="reset-password"
                    autoComplete="new-password"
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
                  <label className="label" htmlFor="reset-confirm">Confirm new password</label>
                  <input
                    id="reset-confirm"
                    autoComplete="new-password"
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
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div>
              <span className="label">Account role</span>
              <div className="role-choice" role="group" aria-label="Account role">
                <button
                  type="button"
                  className={`btn ${role === "candidate" ? "btn-primary" : "btn-secondary"}`}
                  aria-pressed={role === "candidate"}
                  onClick={() => setRole("candidate")}
                >
                  <UserRound size={16} /> Candidate
                </button>
                <button
                  type="button"
                  className={`btn ${role === "recruiter" ? "btn-primary" : "btn-secondary"}`}
                  aria-pressed={role === "recruiter"}
                  onClick={() => setRole("recruiter")}
                >
                  <BriefcaseBusiness size={16} /> Recruiter
                </button>
              </div>
            </div>

            {!googleCredential ? (
              <div style={{ marginTop: "12px" }}>
                <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", marginBottom: "10px" }}>
                  Verify your email with Google, then set a password.
                </div>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <GoogleSignInButton onSuccess={handleGoogleSuccess} text="signup_with" />
                </div>
              </div>
            ) : (
              <form onSubmit={handleGoogleRegister} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {googleEmail && (
                  <div className="badge badge-blue" style={{ alignSelf: "flex-start" }}>
                    Verified Email: {googleEmail}
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="new-password">Set account password</label>
                  <input
                    id="new-password"
                    autoComplete="new-password"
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
                  <label className="label" htmlFor="new-confirm">Confirm password</label>
                  <input
                    id="new-confirm"
                    autoComplete="new-password"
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
            )}
          </div>
        ) : (
          <div>
            <form onSubmit={handleSubmit} className="sign-in">
              <div>
                <label className="label" htmlFor="email">Email address</label>
                <div className="field-icon">
                  <Mail size={17} aria-hidden="true" />
                  <input
                    id="email"
                    autoComplete="email"
                    className="input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              </div>

              <div>
                <div className="password-label">
                  <label className="label" htmlFor="password">Password</label>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setShowResetPassword(true);
                      setGoogleCredential(null);
                      setError("");
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="field-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    id="password"
                    autoComplete="current-password"
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Please wait..." : <>Sign in <ArrowRight size={17} /></>}
              </button>
            </form>

            <div className="or-divider">or</div>
            <GoogleSignInButton onSuccess={handleGoogleSuccess} text="signin_with" />
          </div>
        )}
      </div>
    </Landing>
  );
}
