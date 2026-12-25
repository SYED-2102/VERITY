import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, FileUp, Plus, Trash2, Users } from "lucide-react";
import Navbar from "../components/Navbar.jsx";
import { api } from "../services/api.js";

const INITIAL_JOB_FORM = {
  title: "",
  company: "",
  location: "Remote",
  jobType: "Full-time",
  description: "",
  skills: "",
  experience: "Fresher (0 yrs)",
  minCgpa: "",
  atsCutoff: 50,
  rounds: ["hr", "technical", "behavioral"],
  mode: "dynamic",
  requireCamera: false
};

export default function RecruiterHome() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_JOB_FORM);
  const [parsingJd, setParsingJd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Phase-II Applicant Ranking Modal state
  const [applicantsModal, setApplicantsModal] = useState(null);
  const [loadingApplicants, setLoadingApplicants] = useState(false);

  const loadJobs = async () => {
    try {
      const res = await api.getJobs("?mine=true");
      setJobs(res.jobs || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleJdUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setSuccessMsg("");
    setParsingJd(true);
    try {
      const res = await api.parseJD(file);
      const p = res.parsed || {};
      setForm((prev) => ({
        ...prev,
        title: p.title || prev.title,
        company: p.company || prev.company,
        location: p.location || prev.location,
        jobType: p.jobType || prev.jobType,
        description: p.description || prev.description,
        skills: Array.isArray(p.skills) ? p.skills.join(", ") : prev.skills,
        experience: p.experience || prev.experience,
        minCgpa: p.minCgpa !== null && p.minCgpa !== undefined ? String(p.minCgpa) : prev.minCgpa
      }));
      setSuccessMsg(`Auto-filled fields from ${file.name} (${res.format.toUpperCase()}). Review before saving.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setParsingJd(false);
      e.target.value = "";
    }
  };

  const toggleRound = (roundName) => {
    setForm((prev) => {
      const exists = prev.rounds.includes(roundName);
      const updated = exists
        ? prev.rounds.filter((r) => r !== roundName)
        : [...prev.rounds, roundName];
      return { ...prev, rounds: updated };
    });
  };

  const handleCreateJob = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setSaving(true);
    try {
      await api.createJob({
        ...form,
        minCgpa: form.minCgpa === "" ? null : Number(form.minCgpa),
        atsCutoff: Number(form.atsCutoff),
        requireCamera: Boolean(form.requireCamera)
      });
      setForm(INITIAL_JOB_FORM);
      setShowForm(false);
      setSuccessMsg("Job posting published.");
      await loadJobs();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (job) => {
    try {
      const next = job.status === "open" ? "closed" : "open";
      await api.toggleJobStatus(job._id, next);
      await loadJobs();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteJob = async (jobId) => {
    if (!window.confirm("Delete this job posting and its applications?")) return;
    try {
      await api.deleteJob(jobId);
      await loadJobs();
    } catch (err) {
      setError(err.message);
    }
  };

  const openApplicantsDashboard = async (job) => {
    setLoadingApplicants(true);
    setApplicantsModal({ job, applicants: [] });
    try {
      const res = await api.getJobApplicants(job._id);
      setApplicantsModal({ job: res.job, applicants: res.applicants || [] });
    } catch (err) {
      setError(err.message);
      setApplicantsModal(null);
    } finally {
      setLoadingApplicants(false);
    }
  };

  const handleExportCsv = async (job) => {
    try {
      const csvText = await api.exportJobApplicantsCsv(job._id);
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `verity-${job.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-applicants.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      <Navbar />
      <main className="container">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "20px",
            gap: "12px",
            flexWrap: "wrap"
          }}
        >
          <div>
            <div className="kicker">Recruiter workspace</div>
            <h1 className="workspace-title">Your job postings</h1>
          </div>
          <button
            type="button"
            className={`btn ${showForm ? "btn-secondary" : "btn-primary"}`}
            onClick={() => {
              setShowForm((s) => !s);
              setError("");
            }}
          >
            {showForm ? "Cancel" : <><Plus size={16} /> New job</>}
          </button>
        </div>

        {error && (
          <div className="alert-error" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}
        {successMsg && (
          <div className="alert-success" style={{ marginBottom: "16px" }}>
            {successMsg}
          </div>
        )}

        {showForm && (
          <form
            onSubmit={handleCreateJob}
            className="card"
            style={{ marginBottom: "24px", display: "flex", flexDirection: "column", gap: "16px" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px"
              }}
            >
              <h2 style={{ margin: 0, fontSize: "18px" }}>New job</h2>
              <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
                <FileUp size={15} />
                {parsingJd ? "Parsing JD with AI..." : "Auto-fill from PDF / DOCX"}
                <input
                  type="file"
                  accept=".pdf,.docx"
                  hidden
                  disabled={parsingJd}
                  onChange={handleJdUpload}
                />
              </label>
            </div>

            <div className="grid-2">
              <div>
                <label className="label">Job Title *</label>
                <input
                  className="input"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Frontend Developer"
                />
              </div>
              <div>
                <label className="label">Company *</label>
                <input
                  className="input"
                  required
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  placeholder="NovaTech Solutions"
                />
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label className="label">Location</label>
                <input
                  className="input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Employment Type</label>
                <select
                  className="select"
                  value={form.jobType}
                  onChange={(e) => setForm({ ...form, jobType: e.target.value })}
                >
                  <option>Full-time</option>
                  <option>Part-time</option>
                  <option>Internship</option>
                  <option>Contract</option>
                </select>
              </div>
            </div>

            <div>
              <label className="label">Job Description *</label>
              <textarea
                className="textarea"
                rows={5}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Responsibilities, required competencies, and qualifications..."
              />
            </div>

            <div>
              <label className="label">Required Skills (comma-separated)</label>
              <input
                className="input"
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
                placeholder="React, JavaScript, HTML5, CSS3, Git, REST APIs"
              />
            </div>

            <div className="grid-2">
              <div>
                <label className="label">Experience Tier</label>
                <select
                  className="select"
                  value={form.experience}
                  onChange={(e) => setForm({ ...form, experience: e.target.value })}
                >
                  <option>Fresher (0 yrs)</option>
                  <option>1-3 yrs</option>
                  <option>3-5 yrs</option>
                  <option>5+ yrs</option>
                </select>
              </div>
              <div>
                <label className="label">Minimum CGPA (optional, 0–10)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  value={form.minCgpa}
                  onChange={(e) => setForm({ ...form, minCgpa: e.target.value })}
                  placeholder="7.0"
                />
              </div>
            </div>

            <div>
              <label className="label">Resume match cutoff: {form.atsCutoff}%</label>
              <input
                type="range"
                min="0"
                max="100"
                value={form.atsCutoff}
                onChange={(e) => setForm({ ...form, atsCutoff: Number(e.target.value) })}
                style={{ width: "100%" }}
              />
              <div style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                Candidates whose resume scores below this are told their resume does not match and cannot start the interview.
              </div>
            </div>

            <div>
              <label className="label">Interview rounds</label>
              <div className="grid-2">
                {[
                  { id: "hr", label: "HR round" },
                  { id: "technical", label: "Technical round" },
                  { id: "behavioral", label: "Behavioral round" }
                ].map((r) => (
                  <label
                    key={r.id}
                    className="card"
                    style={{
                      padding: "12px",
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      cursor: "pointer",
                      borderColor: form.rounds.includes(r.id) ? "var(--accent)" : "var(--border)"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.rounds.includes(r.id)}
                      onChange={() => toggleRound(r.id)}
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Number of questions</label>
              <div className="grid-2">
                <label
                  className="card"
                  style={{
                    padding: "14px",
                    cursor: "pointer",
                    borderColor: form.mode === "fixed" ? "var(--accent)" : "var(--border)"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                    <input
                      type="radio"
                      name="mode"
                      checked={form.mode === "fixed"}
                      onChange={() => setForm({ ...form, mode: "fixed" })}
                    />
                    Fixed (3 / 6 / 3)
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>
                    Every candidate gets the same number of questions.
                  </p>
                </label>

                <label
                  className="card"
                  style={{
                    padding: "14px",
                    cursor: "pointer",
                    borderColor: form.mode === "dynamic" ? "var(--accent)" : "var(--border)"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                    <input
                      type="radio"
                      name="mode"
                      checked={form.mode === "dynamic"}
                      onChange={() => setForm({ ...form, mode: "dynamic" })}
                    />
                    Dynamic (2/5/2 up to 5/12/5)
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>
                    The AI asks more or fewer questions depending on each candidate's answers.
                  </p>
                </label>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <label
                className="card"
                style={{
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  cursor: "pointer",
                  borderColor: form.requireCamera ? "var(--accent)" : "var(--border)"
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(form.requireCamera)}
                  onChange={(e) => setForm({ ...form, requireCamera: e.target.checked })}
                />
                <span>Require Candidate Camera Proctoring</span>
              </label>

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Publishing..." : "Publish Job Posting"}
              </button>
            </div>
          </form>
        )}

        {jobs.length === 0 ? (
          <div className="card" style={{ textAlign: "center", color: "var(--text-secondary)" }}>
            No job postings yet. Click <strong>New job</strong> to create one or auto-fill from a PDF/DOCX JD.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {jobs.map((job) => (
              <div key={job._id} className="card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "12px",
                    flexWrap: "wrap"
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <h3 style={{ margin: 0, fontSize: "18px" }}>{job.title}</h3>
                      <span className={`badge ${job.status === "open" ? "badge-green" : "badge-red"}`}>
                        {job.status}
                      </span>
                      <span className="badge badge-blue">{job.interview?.mode || "dynamic"}</span>
                      {job.requireCamera && (
                        <span className="badge badge-amber">Camera Required</span>
                      )}
                    </div>
                    <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginTop: "4px" }}>
                      {job.company} · {job.location} · {job.experience} · Cutoff: {job.atsCutoff}%
                      {job.minCgpa !== null && job.minCgpa !== undefined ? ` · Min CGPA: ${job.minCgpa}` : ""}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: "7px 12px", fontSize: "13px" }}
                      onClick={() => openApplicantsDashboard(job)}
                    >
                      <Users size={14} /> Applicants
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: "7px 12px", fontSize: "13px" }}
                      onClick={() => handleToggleStatus(job)}
                    >
                      {job.status === "open" ? "Close Job" : "Reopen Job"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: "7px 10px" }}
                      onClick={() => handleDeleteJob(job._id)}
                      title="Delete job"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {job.skills?.length > 0 && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "12px" }}>
                    {job.skills.map((skill) => (
                      <span key={skill} className="badge badge-blue">
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {applicantsModal && (
          <div className="modal-backdrop" onClick={() => setApplicantsModal(null)}>
            <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "16px",
                  gap: "12px",
                  flexWrap: "wrap"
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: "18px" }}>
                    Ranked Applicants — {applicantsModal.job.title}
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--text-secondary)" }}>
                    Ranked by composite ATS (35%) + Adaptive Interview (65%) score
                  </p>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "13px" }}
                    onClick={() => handleExportCsv(applicantsModal.job)}
                  >
                    <Download size={14} /> Export CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "13px" }}
                    onClick={() => setApplicantsModal(null)}
                  >
                    Close
                  </button>
                </div>
              </div>

              {loadingApplicants ? (
                <div style={{ color: "var(--text-secondary)" }}>Loading applicants...</div>
              ) : applicantsModal.applicants.length === 0 ? (
                <div style={{ color: "var(--text-secondary)" }}>No candidates have applied to this job yet.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {applicantsModal.applicants.map((app, rankIdx) => (
                    <div key={app._id} className="card" style={{ padding: "14px" }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                          flexWrap: "wrap"
                        }}
                      >
                        <div>
                          <strong>
                            #{rankIdx + 1} {app.candidate?.name || "Candidate"}
                          </strong>{" "}
                          <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                            ({app.candidate?.email})
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          <span
                            className={`badge ${
                              app.status === "eligible" ? "badge-green" : "badge-red"
                            }`}
                          >
                            {app.status}
                          </span>
                          <span className="badge badge-blue">ATS: {app.match?.score ?? 0}%</span>
                          {app.interviewRef?.overallScore !== null &&
                            app.interviewRef?.overallScore !== undefined && (
                              <span className="badge badge-green">
                                Interview: {app.interviewRef.overallScore}%
                              </span>
                            )}
                          {app.integritySummary && app.integritySummary.totalEvents > 0 && (
                            <span className="badge badge-amber">
                              Integrity Alerts: {app.integritySummary.totalEvents}
                            </span>
                          )}
                        </div>
                      </div>

                      <p style={{ margin: "8px 0 0", fontSize: "13px", color: "var(--text-secondary)" }}>
                        {app.match?.feedback}
                      </p>

                      {app.interviewRef?._id && (
                        <div style={{ marginTop: "10px" }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() => navigate(`/report/${app.interviewRef._id}`)}
                          >
                            View Evidence Scorecard
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </>
  );
}
