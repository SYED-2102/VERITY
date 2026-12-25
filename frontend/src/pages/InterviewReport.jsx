import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Navbar from "../components/Navbar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";

export default function InterviewReport() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [interview, setInterview] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getInterview(id)
      .then((res) => setInterview(res.interview))
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) {
    return (
      <>
        <Navbar />
        <main className="container">
          <div className="alert-error">{error}</div>
        </main>
      </>
    );
  }

  if (!interview) {
    return (
      <>
        <Navbar />
        <main className="container">Loading evidence scorecard...</main>
      </>
    );
  }

  const answered = (interview.questions || []).filter((q) => q.answeredAt);
  const weakTopics = [
    ...new Set(
      answered
        .filter(
          (q) =>
            ((q.scores?.correctness || 0) +
              (q.scores?.clarity || 0) +
              (q.scores?.depth || 0)) /
              3 <
              3.0 || q.analysis?.confusion !== "none"
        )
        .map((q) => q.topic)
    )
  ];

  const violations = (
    interview.violations && interview.violations.length > 0
      ? interview.violations
      : (interview.integrityEvents || []).map((e) => ({
          type: e.type,
          timestamp: e.timestamp,
          details: e.detail || ""
        }))
  )
    .slice()
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const violationCounts = violations.reduce((acc, v) => {
    const key = v.type || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const terminationReasonLabels = {
    fullscreen_exit_limit: "Fullscreen Exit Limit Exceeded (3rd exit after 2 recovery chances)",
    camera_blur_timeout: "Continuous Camera Blur / Disconnect Exceeded 20 Seconds"
  };

  return (
    <>
      <Navbar />
      <main className="container" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "6px 12px", fontSize: "13px", marginBottom: "14px" }}
            onClick={() => navigate(user?.role === "recruiter" ? "/recruiter" : "/candidate")}
          >
            <ArrowLeft size={14} /> Back to Dashboard
          </button>

          <div className="card score-summary">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px"
              }}
            >
              <div>
                <div className="kicker">Evidence scorecard</div>
                <h1 className="workspace-title">{interview.role}</h1>
                <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: "4px" }}>
                  Mode: {interview.mode} · Experience: {interview.experience} · Questions Answered:{" "}
                  {answered.length}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "32px", fontWeight: 800, color: "#6ee7b7" }}>
                  {interview.overallScore ?? 0}%
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-secondary)" }}>Overall Score</div>
              </div>
            </div>

            {interview.summaryFeedback && (
              <p style={{ margin: "14px 0 0", fontSize: "14px", color: "var(--text-primary)" }}>
                {interview.summaryFeedback}
              </p>
            )}

            {weakTopics.length > 0 && (
              <div style={{ marginTop: "12px", display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                  Weak / Unsure Topics:
                </span>
                {weakTopics.map((t) => (
                  <span key={t} className="badge badge-amber">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Phase-II Integrity Telemetry Card */}
        <section className="card">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              flexWrap: "wrap",
              marginBottom: "10px"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={18} color="var(--accent)" />
              <h2 style={{ margin: 0, fontSize: "17px" }}>Integrity & Proctoring Telemetry</h2>
            </div>
            <span className={`badge ${violations.length === 0 ? "badge-green" : "badge-amber"}`}>
              Total Violations: {violations.length}
            </span>
          </div>

          {interview.terminationReason && (
            <div className="alert-error" style={{ marginBottom: "12px" }}>
              <strong>Auto-Terminated:</strong>{" "}
              {terminationReasonLabels[interview.terminationReason] || interview.terminationReason}{" "}
              <span style={{ opacity: 0.8 }}>({interview.terminationReason})</span>
            </div>
          )}

          {violations.length === 0 ? (
            <div style={{ fontSize: "13px", color: "#6ee7b7" }}>
              Clean session — zero fullscreen-exit, tab-switch, window-blur, camera, or gaze anomalies recorded.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {Object.entries(violationCounts).map(([type, count]) => (
                  <span key={type} className="badge badge-amber">
                    {type}: {count}
                  </span>
                ))}
              </div>

              <div
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }}
              >
                <div style={{ fontSize: "11px", color: "var(--text-secondary)", fontWeight: 600 }}>
                  CHRONOLOGICAL VIOLATION LOG ({violations.length})
                </div>
                {violations.map((v, idx) => (
                  <div
                    key={`${v.type}-${v.timestamp}-${idx}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "10px",
                      flexWrap: "wrap",
                      fontSize: "13px",
                      paddingTop: idx > 0 ? "8px" : 0,
                      borderTop: idx > 0 ? "1px solid var(--border)" : "none"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className="badge badge-red">{v.type}</span>
                      <span style={{ color: "var(--text-primary)" }}>
                        {v.details || "Integrity event recorded"}
                      </span>
                    </div>
                    <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                      {v.timestamp ? new Date(v.timestamp).toLocaleString() : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Per-Question Evidence Cards */}
        <section style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <h2 style={{ margin: 0, fontSize: "18px" }}>Per-Question Response Evidence</h2>
          {answered.map((q, idx) => (
            <div key={q._id || idx} className="card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: "8px"
                }}
              >
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <span className="badge badge-blue">Q{idx + 1} · {q.round.toUpperCase()}</span>
                  <span className="badge badge-blue">{q.topic}</span>
                  {q.difficulty && <span className="badge badge-blue">Difficulty {q.difficulty}/5</span>}
                  {q.isAdaptiveProbe && <span className="badge badge-amber">Adaptive Probe</span>}
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <span className="badge badge-green">Correct: {q.scores?.correctness}/5</span>
                  <span className="badge badge-green">Clarity: {q.scores?.clarity}/5</span>
                  <span className="badge badge-green">Depth: {q.scores?.depth}/5</span>
                  <span className="badge badge-blue">Confidence: {q.analysis?.confidence}/5</span>
                  <span
                    className={`badge ${
                      q.analysis?.confusion === "none" ? "badge-green" : "badge-amber"
                    }`}
                  >
                    Confusion: {q.analysis?.confusion || "none"}
                  </span>
                </div>
              </div>

              <div style={{ fontWeight: 600, marginBottom: "8px" }}>{q.text}</div>

              <div
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  padding: "12px",
                  fontSize: "13px",
                  marginBottom: "10px"
                }}
              >
                <div style={{ fontSize: "11px", color: "var(--text-secondary)", marginBottom: "4px" }}>
                  CANDIDATE RESPONSE ({q.analysis?.wordCount || 0} words · {q.analysis?.fillerCount || 0} filler words)
                </div>
                {q.transcript}
              </div>

              <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                <strong style={{ color: "var(--text-primary)" }}>Evidence Note:</strong>{" "}
                {q.analysis?.evidenceNote || "—"}
              </div>
              <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: "4px" }}>
                <strong style={{ color: "var(--text-primary)" }}>Evaluator Feedback:</strong>{" "}
                {q.analysis?.feedback || "—"}
              </div>
              {(q.analysis?.semanticSimilarity !== null && q.analysis?.semanticSimilarity !== undefined) && (
                <div style={{ fontSize: "12px", color: "var(--accent)", marginTop: "6px" }}>
                  NLP Semantic Similarity: {q.analysis.semanticSimilarity} · Updated Topic Elo:{" "}
                  {q.analysis.eloAfter}
                </div>
              )}
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
