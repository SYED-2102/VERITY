import React from "react";
import { Link } from "react-router-dom";

export function PrivacyPage() {
  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg-page)", color: "var(--text-main, #f8fafc)", padding: "40px 20px", display: "flex", justifyContent: "center" }}>
      <div style={{ maxWidth: "800px", width: "100%" }}>
        <div style={{ marginBottom: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <h1 style={{ fontSize: "28px", fontWeight: 800, color: "var(--accent)", margin: "0 0 6px" }}>Privacy Policy</h1>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary, #94a3b8)" }}>VeriSpoke — AI-Powered Hiring & Adaptive Interviewing Platform</p>
          </div>
          <Link to="/" className="btn btn-secondary" style={{ textDecoration: "none", fontSize: "14px" }}>Back to Login</Link>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: "20px", overflowWrap: "anywhere" }}>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>1. App Identity</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>VeriSpoke — AI-Powered Hiring & Adaptive Interviewing Platform.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>2. Data Collected</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Google account name, email, and verified Google ID via Google Sign-In; uploaded PDF/DOCX resumes; interview audio/text responses and browser proctoring telemetry during active exams.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>3. How Data Is Used</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Authentication, automated resume-to-job matching, and generating recruiter evaluation scorecards.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>4. Data Retention & Control</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Users can permanently purge their account and associated records anytime via the in-app Delete Account control.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>5. Contact</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Contact email: <a href="mailto:syedmujtaba2102@gmail.com" style={{ color: "var(--accent)", textDecoration: "none" }}>syedmujtaba2102@gmail.com</a>.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--bg-page)", color: "var(--text-main, #f8fafc)", padding: "40px 20px", display: "flex", justifyContent: "center" }}>
      <div style={{ maxWidth: "800px", width: "100%" }}>
        <div style={{ marginBottom: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <h1 style={{ fontSize: "28px", fontWeight: 800, color: "var(--accent)", margin: "0 0 6px" }}>Terms of Service</h1>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary, #94a3b8)" }}>VeriSpoke — AI-Powered Hiring & Adaptive Interviewing Platform</p>
          </div>
          <Link to="/" className="btn btn-secondary" style={{ textDecoration: "none", fontSize: "14px" }}>Back to Login</Link>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: "20px", overflowWrap: "anywhere" }}>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>1. Overview</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Acceptance of terms for VeriSpoke platform usage.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>2. Candidate & Recruiter Use</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Acceptable candidate/recruiter use policies and standards.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>3. Exam Integrity Rules</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Exam integrity rules and proctoring guidelines.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>4. Academic & Evaluation Terms</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Academic/evaluation platform terms and AI scoring disclaimers.</p>
          </section>
          <section>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>5. Contact</h2>
            <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6, color: "var(--text-secondary, #cbd5e1)" }}>Contact email: <a href="mailto:syedmujtaba2102@gmail.com" style={{ color: "var(--accent)", textDecoration: "none" }}>syedmujtaba2102@gmail.com</a>.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

export default PrivacyPage;
