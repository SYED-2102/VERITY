import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EyeOff, FileUp, Play, Search, UserCheck } from "lucide-react";
import Navbar from "../components/Navbar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";

export default function CandidateHome() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");

  // Resume Upload & ATS Modal
  const [selectedJob, setSelectedJob] = useState(null);
  const [applying, setApplying] = useState(false);
  const [atsResult, setAtsResult] = useState(null);
  const [startingInterview, setStartingInterview] = useState(false);

  // Standalone Practice Interview Form
  const [practiceRole, setPracticeRole] = useState("Backend Developer");
  const [practiceExp, setPracticeExp] = useState("Fresher (0 yrs)");
  const [practiceTopics, setPracticeTopics] = useState("Node.js, Express, MongoDB, REST APIs");
  const [practiceMode, setPracticeMode] = useState("dynamic");

  // Phase-II Candidate Skill Profile Modal
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({
    skills: (user?.skillsProfile?.skills || []).join(", "),
    cgpa: user?.skillsProfile?.cgpa ?? "",
    experienceYears: user?.skillsProfile?.experienceYears ?? 0,
    bio: user?.skillsProfile?.bio || ""
  });

  const loadAll = async (q = searchQuery) => {
    try {
      const [jobsRes, appsRes, ivRes] = await Promise.all([
        api.getJobs(q ? `?q=${encodeURIComponent(q)}` : ""),
        api.getMyApplications(),
        api.getInterviews()
      ]);
      setJobs(jobsRes.jobs || []);
      setApplications(appsRes.applications || []);
      setInterviews(ivRes.interviews || []);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadAll("");
  }, []);

  const handleResumeUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedJob) return;
    setError("");
    setApplying(true);
    try {
      const res = await api.applyToJob(selectedJob._id, file);
      setAtsResult(res.application);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setApplying(false);
      e.target.value = "";
    }
  };

  const handleStartFromApplication = async (applicationId) => {
    setError("");
    setStartingInterview(true);
    try {
      const res = await api.createInterview({ applicationId });
      navigate(`/interview/${res.interview._id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setStartingInterview(false);
    }
  };

  const handleStartPractice = async (e) => {
    e.preventDefault();
    setError("");
    setStartingInterview(true);
    try {
      const res = await api.createInterview({
        role: practiceRole,
        experience: practiceExp,
        topics: practiceTopics
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        rounds: ["hr", "technical", "behavioral"],
        mode: practiceMode
      });
      navigate(`/interview/${res.interview._id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setStartingInterview(false);
    }
  };

  const handleHideInterview = async (id) => {
    try {
      await api.hideInterview(id);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await api.updateProfile({
        skills: profileForm.skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        cgpa: profileForm.cgpa === "" ? null : Number(profileForm.cgpa),
        experienceYears: Number(profileForm.experienceYears || 0),
        bio: profileForm.bio
      });
      await refreshUser();
      setShowProfileModal(false);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      <Navbar />
      <main className="container" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        {error && <div className="alert-error">{error}</div>}

        {/* Top Bar + Skill Profile */}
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
            <h1 style={{ margin: 0, fontSize: "24px" }}>Candidate Dashboard</h1>
            <p style={{ margin: "4px 0 0", color: "var(--text-secondary)", fontSize: "14px" }}>
              Upload your resume to verify ATS eligibility and launch your adaptive AI interview.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowProfileModal(true)}
          >
            <UserCheck size={15} /> Skill Profile
          </button>
        </div>

        {/* Open Jobs Board */}
        <section className="card">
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
            <h2 style={{ margin: 0, fontSize: "18px" }}>Open Positions</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadAll(searchQuery);
              }}
              style={{ display: "flex", gap: "8px" }}
            >
              <input
                className="input"
                style={{ width: "240px" }}
                placeholder="Search title, company, skill..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary">
                <Search size={15} />
              </button>
            </form>
          </div>

          {jobs.length === 0 ? (
            <div style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
              No open jobs found right now.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {jobs.map((job) => {
                const existingApp = applications.find((a) => a.job?._id === job._id);
                return (
                  <div
                    key={job._id}
                    className="card"
                    style={{ background: "var(--bg-surface)", padding: "16px" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                        flexWrap: "wrap"
                      }}
                    >
                      <div>
                        <h3 style={{ margin: 0, fontSize: "17px" }}>{job.title}</h3>
                        <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                          {job.company} · {job.location} · {job.experience} · Cutoff {job.atsCutoff}%
                          {job.minCgpa !== null && job.minCgpa !== undefined
                            ? ` · Min CGPA ${job.minCgpa}`
                            : ""}
                        </div>
                      </div>

                      {existingApp ? (
                        existingApp.status === "eligible" ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={startingInterview}
                            onClick={() =>
                              existingApp.interviewRef?._id
                                ? navigate(
                                    existingApp.interviewRef.status === "completed"
                                      ? `/report/${existingApp.interviewRef._id}`
                                      : `/interview/${existingApp.interviewRef._id}`
                                  )
                                : handleStartFromApplication(existingApp._id)
                            }
                          >
                            <Play size={14} />
                            {existingApp.interviewRef?.status === "completed"
                              ? "View Scorecard"
                              : existingApp.interviewRef
                              ? "Resume Interview"
                              : "Start Tailored Interview"}
                          </button>
                        ) : (
                          <span className="badge badge-red">
                            ATS Rejected ({existingApp.match?.score}%)
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setSelectedJob(job);
                            setAtsResult(null);
                            setError("");
                          }}
                        >
                          <FileUp size={15} /> Apply with Resume
                        </button>
                      )}
                    </div>

                    {job.skills?.length > 0 && (
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "10px" }}>
                        {job.skills.map((s) => (
                          <span key={s} className="badge badge-blue">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Practice / Standalone Adaptive Interview */}
        <section className="card">
          <h2 style={{ margin: "0 0 14px", fontSize: "18px" }}>Practice Adaptive AI Interview</h2>
          <form onSubmit={handleStartPractice} className="grid-2">
            <div>
              <label className="label">Target Role</label>
              <input
                className="input"
                required
                value={practiceRole}
                onChange={(e) => setPracticeRole(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Experience Level</label>
              <select
                className="select"
                value={practiceExp}
                onChange={(e) => setPracticeExp(e.target.value)}
              >
                <option>Fresher (0 yrs)</option>
                <option>1-3 yrs</option>
                <option>3-5 yrs</option>
                <option>5+ yrs</option>
              </select>
            </div>
            <div>
              <label className="label">Focus Topics (comma-separated)</label>
              <input
                className="input"
                value={practiceTopics}
                onChange={(e) => setPracticeTopics(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Question Mode</label>
              <select
                className="select"
                value={practiceMode}
                onChange={(e) => setPracticeMode(e.target.value)}
              >
                <option value="dynamic">Dynamic Adaptive (2/5/2 up to 5/12/5)</option>
                <option value="fixed">Fixed Rounds (3/6/3)</option>
              </select>
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary" disabled={startingInterview}>
                <Play size={15} />
                {startingInterview ? "Generating Rounds..." : "Start Practice Interview"}
              </button>
            </div>
          </form>
        </section>

        {/* Interview History */}
        <section className="card">
          <h2 style={{ margin: "0 0 14px", fontSize: "18px" }}>Interview History</h2>
          {interviews.length === 0 ? (
            <div style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
              No interview sessions yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {interviews.map((iv) => (
                <div
                  key={iv._id}
                  className="card"
                  style={{
                    background: "var(--bg-surface)",
                    padding: "14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                    flexWrap: "wrap"
                  }}
                >
                  <div>
                    <strong>{iv.role}</strong>{" "}
                    <span className="badge badge-blue">{iv.mode}</span>{" "}
                    <span
                      className={`badge ${
                        iv.status === "completed" ? "badge-green" : "badge-amber"
                      }`}
                    >
                      {iv.status}
                    </span>
                    {iv.overallScore !== null && iv.overallScore !== undefined && (
                      <span style={{ marginLeft: "8px", fontSize: "13px", color: "#6ee7b7" }}>
                        Score: {iv.overallScore}%
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: "6px 12px", fontSize: "13px" }}
                      onClick={() =>
                        navigate(
                          iv.status === "completed" ? `/report/${iv._id}` : `/interview/${iv._id}`
                        )
                      }
                    >
                      {iv.status === "completed" ? "View Scorecard" : "Resume"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: "6px 10px" }}
                      title="Hide from dashboard"
                      onClick={() => handleHideInterview(iv._id)}
                    >
                      <EyeOff size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ATS Resume Screening Modal */}
        {selectedJob && (
          <div className="modal-backdrop" onClick={() => setSelectedJob(null)}>
            <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
              <h2 style={{ margin: "0 0 6px" }}>Apply to {selectedJob.title}</h2>
              <p style={{ margin: "0 0 16px", fontSize: "13px", color: "var(--text-secondary)" }}>
                {selectedJob.company} · Minimum match cutoff: {selectedJob.atsCutoff}%
                {selectedJob.minCgpa ? ` · Minimum CGPA: ${selectedJob.minCgpa}` : ""}
              </p>

              {!atsResult ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <label
                    className="card"
                    style={{
                      borderStyle: "dashed",
                      textAlign: "center",
                      cursor: "pointer",
                      padding: "28px"
                    }}
                  >
                    <FileUp size={24} style={{ marginBottom: "8px", color: "#60a5fa" }} />
                    <div style={{ fontWeight: 600 }}>
                      {applying
                        ? "Validating file & running semantic ATS match..."
                        : "Click to upload PDF or DOCX resume (max 5 MB)"}
                    </div>
                    <input
                      type="file"
                      accept=".pdf,.docx"
                      hidden
                      disabled={applying}
                      onChange={handleResumeUpload}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setSelectedJob(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "10px"
                    }}
                  >
                    <div style={{ fontSize: "22px", fontWeight: 800 }}>
                      Match Score: {atsResult.match?.score}%
                    </div>
                    <span
                      className={`badge ${
                        atsResult.status === "eligible" ? "badge-green" : "badge-red"
                      }`}
                    >
                      {atsResult.status === "eligible"
                        ? "Eligible for Interview"
                        : "Resume Rejected"}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>
                    {atsResult.match?.feedback}
                  </p>

                  {atsResult.match?.matchedSkills?.length > 0 && (
                    <div>
                      <div className="label">Matched Skills</div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {atsResult.match.matchedSkills.map((s) => (
                          <span key={s} className="badge badge-green">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {atsResult.match?.missingSkills?.length > 0 && (
                    <div>
                      <div className="label">Missing / Gap Skills</div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {atsResult.match.missingSkills.map((s) => (
                          <span key={s} className="badge badge-amber">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setSelectedJob(null)}
                    >
                      Close
                    </button>
                    {atsResult.status === "eligible" && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={startingInterview}
                        onClick={() => handleStartFromApplication(atsResult._id)}
                      >
                        <Play size={15} />
                        {startingInterview ? "Starting..." : "Start Tailored Interview"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Phase-II Skill Profile Modal */}
        {showProfileModal && (
          <div className="modal-backdrop" onClick={() => setShowProfileModal(false)}>
            <form
              className="modal-panel"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveProfile}
              style={{ display: "flex", flexDirection: "column", gap: "14px" }}
            >
              <h2 style={{ margin: 0 }}>Candidate Skill Profile</h2>
              <div>
                <label className="label">Skills (comma-separated)</label>
                <input
                  className="input"
                  value={profileForm.skills}
                  onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">CGPA (0–10)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={profileForm.cgpa}
                    onChange={(e) => setProfileForm({ ...profileForm, cgpa: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Years of Experience</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    value={profileForm.experienceYears}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, experienceYears: e.target.value })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="label">Bio / Summary</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowProfileModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </>
  );
}
