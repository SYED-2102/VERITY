const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "");

export function getToken() {
  return localStorage.getItem("verity_token");
}

export function setToken(token) {
  if (token) localStorage.setItem("verity_token", token);
  else localStorage.removeItem("verity_token");
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/csv")) {
    if (!res.ok) throw new Error("Failed to export CSV.");
    return res.text();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  baseUrl: API_BASE,
  health: () => request("/api/health"),

  // Auth
  register: (payload) =>
    request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  googleLogin: (payload) =>
    request("/api/auth/google", { method: "POST", body: JSON.stringify(payload) }),
  googleRegister: (payload) =>
    request("/api/auth/google/register", { method: "POST", body: JSON.stringify(payload) }),
  googleResetPassword: (payload) =>
    request("/api/auth/google/reset-password", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/api/auth/me"),
  updateProfile: (payload) =>
    request("/api/auth/me/profile", { method: "PUT", body: JSON.stringify(payload) }),
  deleteAccount: () => request("/api/auth/me", { method: "DELETE" }),

  // Jobs & ATS
  getJobs: (params = "") => request(`/api/jobs${params}`),
  getMyApplications: () => request("/api/jobs/my/applications"),
  parseJD: (file) => {
    const form = new FormData();
    form.append("file", file);
    return request("/api/jobs/parse-jd", { method: "POST", body: form });
  },
  createJob: (payload) =>
    request("/api/jobs", { method: "POST", body: JSON.stringify(payload) }),
  toggleJobStatus: (jobId, status) =>
    request(`/api/jobs/${jobId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  deleteJob: (jobId) => request(`/api/jobs/${jobId}`, { method: "DELETE" }),
  applyToJob: (jobId, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/api/jobs/${jobId}/apply`, { method: "POST", body: form });
  },
  getJobApplicants: (jobId) => request(`/api/jobs/${jobId}/applicants`),
  exportJobApplicantsCsv: (jobId) => request(`/api/jobs/${jobId}/applicants/export`),

  // Interviews
  createInterview: (payload) =>
    request("/api/interviews", { method: "POST", body: JSON.stringify(payload) }),
  getInterviews: () => request("/api/interviews"),
  getInterview: (id) => request(`/api/interviews/${id}`),
  submitAnswer: (id, payload) =>
    request(`/api/interviews/${id}/answer`, { method: "POST", body: JSON.stringify(payload) }),
  transcribeAudio: (id, audioBlob) => {
    const form = new FormData();
    form.append("audio", audioBlob, "answer.webm");
    return request(`/api/interviews/${id}/transcribe`, { method: "POST", body: form });
  },
  logIntegrityEvents: (id, events) =>
    request(`/api/interviews/${id}/integrity`, { method: "POST", body: JSON.stringify({ events }) }),
  completeInterview: (id, payload = {}) =>
    request(`/api/interviews/${id}/complete`, { method: "POST", body: JSON.stringify(payload) }),
  hideInterview: (id) =>
    request(`/api/interviews/${id}/hide`, { method: "PATCH" })
};
