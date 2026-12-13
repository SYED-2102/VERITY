# Verity — AI-Powered Hiring & Adaptive Interviewing Platform

Verity is a decoupled, full-stack technical hiring and adaptive AI interviewing platform combining security-hardened ATS resume screening, dynamic multi-round interview generation, real-time conversational voice & rubric evaluation, Elo mastery calibration, and browser-native integrity proctoring.

**Live Demo:** [https://verity-psi-three.vercel.app](https://verity-psi-three.vercel.app)

---

## 1. Decoupled 3-Tier Microservice Architecture

```
+-----------------------------------------------------------------------------------+
|  TIER 1: React 18 + Vite SPA (frontend/ -> Vercel)                                |
|  - SplashScreen Cold-Start Health Poller (/api/health)                            |
|  - Recruiter Portal (JD PDF/DOCX Auto-Fill, Job Config, Ranked Applicants, CSV)   |
|  - Candidate Portal (ATS Resume Screening, Practice Mode, Interview History)      |
|  - Proctored Interview Room (Fullscreen Lock, MediaPipe FaceLandmarker WASM,      |
|    Laplacian Blur Detector, Web Speech TTS, MediaRecorder + 2.6s Silence Cutoff)  |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / REST (JWT Bearer + FormData)
                                          v
+-----------------------------------------------------------------------------------+
|  TIER 2: Node.js 18+ / Express API Gateway (backend/ -> Render)                   |
|  - JWT RBAC (candidate / recruiter) & Google OAuth 2.0 Verification               |
|  - Document Guard (5 MB limit, %PDF- / PK OOXML magic-byte check,                 |
|    <UNTRUSTED_DOCUMENT_DATA> prompt-injection isolation)                          |
|  - Parallel Round Generator & Cross-Session Jaccard Deduplicator (< 0.5)          |
|  - Dynamic Adaptive Round Controller (2/5/2 baseline -> up to 5/12/5 probes)      |
|  - Fail-Open NLP Client + Groq Whisper STT Proxy                                  |
+-------------------+-----------------------------------+---------------------------+
                    | Mongoose ODM                      | HTTP POST (4.5s timeout,
                    |                                   | fail-open fallback)
                    v                                   v
+---------------------------------------+   +---------------------------------------+
|  MongoDB Atlas                        |   |  TIER 3: Python FastAPI NLP Service   |
|  - Users (RBAC + skillsProfile)       |   |  (nlp-evaluation-service/ -> Render)  |
|  - Jobs (ATS cutoff, requireCamera)   |   |  - /api/v1/grade-answer               |
|  - Applications (unique job+candidate)|   |  - /api/v1/next-question              |
|  - Interviews (questions, topicElo,   |   |  - TF-IDF Cosine (USE_LOCAL_EMBEDDINGS|
|    integrityEvents, violations)       |   |    =false) or all-MiniLM-L6-v2        |
+---------------------------------------+   |  - Elo Mastery Update (K = 32)        |
                                            +-------------------+-------------------+
                    |                                           |
                    +-------------------+   +-------------------+
                                        |   |
                                        v   v
                    +---------------------------------------+
                    |  Groq Cloud Inference                 |
                    |  - openai/gpt-oss-120b (JSON grading, |
                    |    JD parsing, ATS, adaptive probes)  |
                    |  - whisper-large-v3 (Audio STT)       |
                    +---------------------------------------+
```

---

## 2. Technology Stack

| Layer | Technology & Libraries | Purpose |
| :--- | :--- | :--- |
| **Frontend SPA** | React `18.3.1`, Vite `5.4.1`, React Router DOM `6.26.0`, Lucide React `0.427.0`, `@mediapipe/tasks-vision` `0.10.14`, Web Speech API, Web Audio API | Role-based UI, MediaPipe `FaceLandmarker` WASM proctoring, Laplacian camera sharpness checks, TTS narration, silence-gated voice recording |
| **Backend API Gateway** | Node.js 18+ (ESM), Express `4.19.2`, Mongoose `8.5.1`, `jsonwebtoken` `9.0.2`, `bcryptjs` `2.4.3`, `google-auth-library` `9.11.0`, `multer` `1.4.5-lts.1`, `pdf-parse` `1.1.1`, `mammoth` `1.8.0`, `cors` `2.8.5`, `dotenv` `16.4.5` | Auth & RBAC, magic-byte PDF/DOCX extraction, prompt-injection isolation, parallel question generation, Jaccard deduplication, adaptive expansion, CSV export |
| **Python NLP Microservice** | Python 3.10+, FastAPI `>=0.111.0`, Uvicorn `>=0.30.0`, Pydantic `>=2.7.0`, NumPy `>=1.26.0`, SciPy `>=1.13.0`, HTTPX `>=0.27.0`, Sentence-Transformers `>=3.0.0` (`all-MiniLM-L6-v2`, gated) | Stateless rubric grading anchor, TF-IDF cosine similarity (default on 512 MB Render tier) / dense embeddings (`USE_LOCAL_EMBEDDINGS=true`), Elo rating updates (`K=32`), statistical benchmark |
| **Database** | MongoDB Atlas (M0 Cloud or local MongoDB) | Persistent storage for `User`, `Job`, `Application` (unique `(job, candidate)` index), and `Interview` (`topicElo`, `integrityEvents`, `violations`) |
| **LLM & Speech Inference** | Groq OpenAI-compatible REST API (`openai/gpt-oss-120b`, `whisper-large-v3`) | JD structured parsing, semantic ATS evaluation, round/probe generation, evidence-cited rubric grading, and multi-format audio transcription |

## 3. Complete Feature Inventory

### Authentication, RBAC & Account Lifecycle
- **JWT RBAC (`candidate` / `recruiter`)**: Password hashing with `bcryptjs`, 7-day signed JWT Bearer tokens (`src/middleware/auth.js`), and strict route-level role enforcement (`requireRole`).
- **Google OAuth 2.0**: Optional ID-token verification via `google-auth-library` (`POST /api/auth/google`).
- **Candidate Skill Profile & Cascading Deletion**: Candidates maintain a structured skill/CGPA/experience profile (`PUT /api/auth/me/profile`). Deleting an account (`DELETE /api/auth/me`) cascades across owned jobs, applications, and interview sessions.

### Recruiter Job Configuration & Ranked Applicant Pipeline
- **AI Job Description Auto-Fill (`POST /api/jobs/parse-jd`)**: Upload a PDF or DOCX job description to automatically extract title, company, location, employment type, required skills, experience tier, and minimum CGPA.
- **Granular Interview & Proctoring Controls**: Configure `atsCutoff` (0–100%), optional `minCgpa` (0–10), active rounds (`hr`, `technical`, `behavioral`), question mode (`fixed` 3/6/3 vs. `dynamic` 2/5/2 up to 5/12/5), open/closed status toggles, and the **per-job `requireCamera` proctoring toggle**.
- **Composite Applicant Ranking & CSV Export**: `GET /api/jobs/:id/applicants` ranks candidates by composite score (`0.35 * ATS + 0.65 * Interview`), surfaces integrity event summaries, and provides one-click CSV scorecard export (`GET /api/jobs/:id/applicants/export`).

### Hardened Document Ingestion & Semantic ATS Gating
- **Magic-Byte Binary Validation (`backend/src/utils/documentGuard.js`)**: Enforces a 5 MB upload ceiling and inspects raw binary headers (`%PDF-` for PDF, `0x50 0x4B` PK OOXML signature for DOCX), rejecting renamed or spoofed binaries.
- **Scanned-Document & Ceiling Guards**: Rejects documents yielding fewer than 50 extracted characters (scanned/image-only PDFs) and caps extracted text at 40,000 characters.
- **Prompt-Injection Isolation**: Escapes any premature closing tags (`[REDACTED_TAG]`) and isolates all untrusted document text inside `<UNTRUSTED_DOCUMENT_DATA>...</UNTRUSTED_DOCUMENT_DATA>` delimiters with strict system-level refusal rules against embedded override directives.
- **Semantic ATS Gating**: Recognizes standard technical synonyms (e.g., `ReactJS = React.js = React`, `Postgres = PostgreSQL`), validates `minCgpa` and `atsCutoff`, sets `eligible` vs. `resume_rejected`, and prevents duplicate applications via a compound unique MongoDB index.

### Dynamic Multi-Round Interview Engine & Elo Calibration
- **Parallel Round Generation & Jaccard Deduplication (`< 0.5`)**: Generates HR, Technical, and Behavioral rounds concurrently (`Promise.all`) using thematic seeds while filtering out any question whose token Jaccard similarity is `>= 0.5` against the candidate's last 10 interviews (up to 40 historical questions per round).
- **Dynamic Adaptive Controller**: Evaluates completed answers per round. When round mean falls in `2.5–3.7` or recent answers exhibit confusion (`mild`/`high`) or low confidence (`<= 2`), inserts either a `remedial_probe` (step-down difficulty) or `difficulty_step` follow-up up to `5 / 12 / 5` questions.
- **Mid-Interview State Isolation**: `sanitizeInterviewForClient()` strips `difficulty`, `scores`, `analysis`, `overallScore`, `summaryFeedback`, `integrityEvents`, and `violations` from API responses until `status === "completed"`.
- **Fail-Open Python NLP Enrichment**: Calls `/api/v1/grade-answer` with a 4.5s timeout to compute `semantic_similarity` (NumPy TF-IDF cosine on Render's 512 MB tier, or `all-MiniLM-L6-v2` when `USE_LOCAL_EMBEDDINGS=true`) and updates per-topic Elo (`K = 32`).

### Conversational Voice Pipeline (TTS + Groq Whisper)
- **Question Narration (TTS)**: Optional browser Web Speech API (`speechSynthesis`) read-aloud toggle per question.
- **Silence-Gated Voice Recording**: Captures `audio/webm` via `MediaRecorder` and monitors live microphone energy with a Web Audio `AnalyserNode`, automatically stopping after **2.6 seconds of post-speech silence** and transcribing server-side via Groq `whisper-large-v3` (`POST /api/interviews/:id/transcribe`).

### Full Integrity & Proctoring Suite
- **Desktop-Only Enforcement**: `isDesktopDevice()` checks user-agent, coarse vs. fine pointer media queries, viewport width (`>= 900px`), and `requestFullscreen` support; blocks mobile/tablet attempts and logs `mobile_device_blocked`.
- **Upfront Hardware Permissions**: Acquires microphone (and webcam when `requireCamera` is enabled) *before* entering fullscreen so mid-exam permission dialogs cannot steal focus; denies start and logs `mic_denied` / `camera_denied` on refusal.
- **Fullscreen Lock with UI Freeze & 2-Chance Auto-Quit**: Entering the exam locks fullscreen. Exiting fullscreen freezes all inputs (`fullscreenFrozen`) and logs `fullscreen_exit` with 2 recovery chances (`MAX_FULLSCREEN_CHANCES = 2`); a 3rd exit immediately submits and terminates the session (`fullscreen_exit_limit`).
- **20-Second Continuous Camera Blur & Face-Missing Auto-Termination**:
  - Computes 160x120 grayscale Laplacian sharpness variance every second; variance `< 18` or a muted/ended video track for 20 continuous seconds triggers `camera_blur_timeout` auto-termination.
  - Runs MediaPipe `FaceLandmarker` WASM every second; 20 continuous seconds with 0 faces triggers `face_missing_timeout` auto-termination. Also logs `multiple_faces` and `gaze_away` (`yawRatio > 0.45`).
- **Anti-Lookup & Focus Telemetry**: Blocks right-click context menu and `copy` / `cut` / `paste` (`Ctrl/Cmd + C/V/X`) with `copy_paste_attempt`, logs `viewport_leave` (5s debounce) when the cursor exits toward browser chrome, and batches `tab_switch` (`visibilitychange`) and `window_blur` events every 5 seconds.

### Evidence Scorecard & Telemetry Audit
- Displays overall score, weak/unsure topic badges, per-question rubric scores (`correctness`, `clarity`, `depth`, `confidence`, `confusion`), word/filler counts, quoted `evidenceNote`, `evaluatorFeedback`, `semanticSimilarity`, updated `topicElo`, termination reason banner, and chronological violation log.

### Phase-II Upgrades (Google-Verified Auth, Multi-Turn Context, Coding Challenges, Multi-Domain Benchmarks)

#### Google-Verified Account Creation & Password Reset
- **`POST /api/auth/google/register`**: Google ID-token verified registration. Requires `{ credential, password, role }`. Verifies `email_verified: true`, validates password (min 6 chars), hashes with `bcryptjs`, creates `User` with `googleId`. Returns `{ token, user }`. Disables unverified email/password registration (`POST /api/auth/register` returns HTTP 403).
- **`POST /api/auth/google/reset-password`**: Google ID-token verified password reset. Requires `{ credential, newPassword }`. Verifies `email_verified: true`, locates existing user by email (HTTP 404 if not found), validates new password (min 6 chars), hashes and updates. Returns `{ message: "Password reset successful" }`.
- **Frontend (`GoogleSignInButton.jsx`)**: AuthPage has Sign In and Create Account tabs plus Google Password Reset. Register tab uses `<GoogleSignInButton>` for verification, displays decoded Google email badge, and prompts for password setup. Sign In tab supports standard Email + Password form, Google Sign-In, and Password Reset via Google.

#### Multi-Turn Conversational Context in Dynamic Probes
- **Dynamic Follow-Up Generator** (`generateAdaptiveFollowupQuestion`): Now receives `roundHistory` (last 5 answered questions in the current round with question text, candidate transcript, scores, confusion). System prompt mandates that follow-ups **explicitly reference or challenge concrete claims** from prior answers (no generic probes).
- **Expansion Trigger** (`interviews.js`): On round completion, passes `roundHistory` to the probe generator for both `remedial_probe` and `difficulty_step` modes.

#### Client-Side Sandboxed JavaScript Coding Challenge
- **Technical Round Generation** (`requestRoundQuestionsFromLLM`): When generating Technical questions (`count >= 2`), LLM is instructed to include **exactly 1 coding question** with: `isCoding: true`, `starterCode` (pure JS function skeleton), `functionName`, and exactly 3 deterministic `testCases` (`args`, `expected`, `description`).
- **Frontend (`InterviewRoom.jsx`)**: Detects `isCoding` questions, renders Monaco-style code editor panel. On submit, executes candidate's function against test cases inside a **dedicated Web Worker** with a hard **3-second timeout** (terminates infinite loops safely on client). Submits `codeSubmission` + `testPassSummary` (e.g., "2/3 tests passed") to grading payload.
- **Backend**: Accepts `codeSubmission` and `testPassSummary` in `/answer`, composes grading text including code + test results, stores both in question document.

#### Multi-Domain Judge Benchmark Expansion
- **Domains**: Operating Systems, DBMS, Computer Networks, System Design.
- **Tiers per Domain**: Weak (~1.3), Average (~3.0), Expert (~4.8) — 2 items per tier = 24 total items.
- **Per-Domain & Overall Metrics**: Reports Spearman rho, MAE, and run-to-run std dev for each domain and overall.
- **Run**: `cd nlp-evaluation-service && .\.venv\Scripts\python.exe evaluation/evaluate_judge.py`

## 4. REST API Endpoints

### Express API Gateway (`backend/`)
| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Gateway & MongoDB health check (used by `SplashScreen`) |
| `POST` | `/api/auth/register` | Public | **Disabled** — returns HTTP 403 (requires Google verification) |
| `POST` | `/api/auth/login` | Public | Email/password login returning 7-day JWT |
| `POST` | `/api/auth/google` | Public | Google OAuth 2.0 ID-token verification (login for existing users) |
| `POST` | `/api/auth/google/register` | Public | Google-verified account creation with password (`credential`, `password`, `role`) |
| `POST` | `/api/auth/google/reset-password` | Public | Google-verified password reset (`credential`, `newPassword`) |
| `GET` | `/api/auth/me` | Authenticated | Fetch sanitized current user profile |
| `PUT` | `/api/auth/me/profile` | Authenticated | Update candidate `skillsProfile` (`skills`, `cgpa`, `experienceYears`, `bio`) |
| `DELETE` | `/api/auth/me` | Authenticated | Cascading account and associated record deletion |
| `GET` | `/api/jobs` | Authenticated | List open jobs (`?q=`) or recruiter's own jobs (`?mine=true`) |
| `GET` | `/api/jobs/my/applications` | `candidate` | List candidate's applications and linked interview statuses |
| `GET` | `/api/jobs/:id` | Authenticated | Fetch single job posting details |
| `POST` | `/api/jobs/parse-jd` | `recruiter` | Parse PDF/DOCX job description via LLM auto-fill |
| `POST` | `/api/jobs` | `recruiter` | Create job posting (cutoff, CGPA, rounds, mode, `requireCamera`) |
| `PATCH` | `/api/jobs/:id/status` | `recruiter` | Toggle job status (`open` / `closed`) |
| `DELETE` | `/api/jobs/:id` | `recruiter` | Delete job posting and its applications |
| `POST` | `/api/jobs/:id/apply` | `candidate` | Upload PDF/DOCX resume for magic-byte check & semantic ATS gating |
| `GET` | `/api/jobs/:id/applicants` | `recruiter` | Ranked applicants (35% ATS + 65% Interview) + integrity counts |
| `GET` | `/api/jobs/:id/applicants/export` | `recruiter` | Download CSV scorecard of all applicants for a job |
| `POST` | `/api/interviews` | `candidate` | Create application-linked or practice adaptive interview |
| `GET` | `/api/interviews` | Authenticated | List candidate history or recruiter's job interviews |
| `GET` | `/api/interviews/:id` | Owner / Job Recruiter | Fetch interview (sanitized if `in_progress`, full scorecard if `completed`) |
| `POST` | `/api/interviews/:id/transcribe` | `candidate` | Transcribe `audio/webm` answer via Groq `whisper-large-v3` |
| `POST` | `/api/interviews/:id/answer` | `candidate` | Grade answer, enrich via FastAPI NLP, and run dynamic round expansion |
| `POST` | `/api/interviews/:id/integrity` | `candidate` | Ingest batched proctoring violations (`integrityEvents` & `violations`) |
| `POST` | `/api/interviews/:id/complete` | `candidate` | Finalize interview early or on proctor auto-termination |
| `PATCH` | `/api/interviews/:id/hide` | `candidate` | Soft-hide interview from candidate dashboard (preserves audit trail) |

### Python FastAPI NLP Microservice (`nlp-evaluation-service/`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health check (`{"status": "ok", "service": "nlp-evaluation-service"}`) |
| `POST` | `/api/v1/grade-answer` | Computes `semantic_similarity` (TF-IDF cosine or `all-MiniLM-L6-v2`), LLM/heuristic 1–5 rubric scores, `composite_percentage`, and `updated_topic_elo` (`K=32`) |
| `POST` | `/api/v1/next-question` | Returns `recommended_topic`, `recommended_difficulty`, `target_question_elo`, and adaptive strategy (`remedial_step_down`, `mastery_escalation`, `calibration_probe`) |

---

## 5. Environment Variables & Local Setup

### Prerequisites
- **Node.js** 18+ LTS
- **Python** 3.10+
- **MongoDB** (Atlas M0 free cluster or local `mongodb://127.0.0.1:27017/verity`)
- **Groq API Key** from [console.groq.com](https://console.groq.com)

### Environment Files
Copy each `.env.example` to `.env` (never commit `.env` files):

**`backend/.env`**
```env
PORT=5000
CORS_ORIGIN=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/verity
JWT_SECRET=change_this_to_a_long_random_secret_string
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your_groq_api_key_here
LLM_MODEL=openai/gpt-oss-120b
GROQ_WHISPER_MODEL=whisper-large-v3
NLP_SERVICE_URL=http://127.0.0.1:8000
GOOGLE_CLIENT_ID=
```

**`frontend/.env`**
```env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=
```

**`nlp-evaluation-service/.env`**
```env
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your_groq_api_key_here
LLM_MODEL=openai/gpt-oss-120b
EMBEDDING_MODEL=all-MiniLM-L6-v2
USE_LOCAL_EMBEDDINGS=false
```
> **Memory Note:** `USE_LOCAL_EMBEDDINGS=false` uses lightweight NumPy TF-IDF cosine similarity without importing `torch` or `transformers`, keeping RAM usage well under Render's 512 MB free-tier limit. Set `USE_LOCAL_EMBEDDINGS=true` locally when running dense `all-MiniLM-L6-v2` embeddings.

### Install & Run Locally (3 Terminals)
```powershell
# 1. Install dependencies
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
cd nlp-evaluation-service && python -m venv .venv && .\.venv\Scripts\Activate.ps1 && pip install -r requirements.txt && deactivate && cd ..

# Terminal 1 — Python FastAPI NLP Microservice (Port 8000)
cd nlp-evaluation-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Express API Gateway (Port 5000)
cd backend
npm run dev

# Terminal 3 — React + Vite SPA (Port 5173)
cd frontend
npm run dev
```

---

## 6. Validation Benchmarks

### Backend Functional & Security Test Suite (`45/45` Passing)
```powershell
cd backend
npm test
```
Covers magic-byte PDF/DOCX validation, `> 5 MB` rejection, `< 50` char scanned-PDF rejection, `<UNTRUSTED_DOCUMENT_DATA>` prompt-injection escaping, Jaccard deduplication (`< 0.5`), dynamic round expansion boundaries, delivery filler/word metrics, RBAC/state isolation, and endpoint guards (**45/45 tests passing**).

### Offline Judge Evaluation Benchmark (`evaluate_judge.py`)
`evaluate_judge.py` automatically sets `USE_LOCAL_EMBEDDINGS=true` to benchmark `all-MiniLM-L6-v2` + `HybridLLMClient` across Weak, Average, and Expert synthetic response tiers (3 passes each):
```powershell
cd nlp-evaluation-service
.\.venv\Scripts\python.exe evaluation/evaluate_judge.py
```
- **Spearman Rank Correlation ($\rho$):** `0.8857`
- **Mean Absolute Error ($\text{MAE}$):** `0.4093`
- **Mean Run-to-Run Std Dev ($\sigma$):** `0.0524`

---

## 7. Cloud Deployment Guide (Render + Vercel)

### 1. Python NLP Microservice on Render (Web Service — 512 MB Free Tier)
- **Root Directory:** `nlp-evaluation-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:**
  - `USE_LOCAL_EMBEDDINGS=false` *(critical: prevents PyTorch/Transformers 512 MB OOM crash)*
  - `LLM_BASE_URL=https://api.groq.com/openai/v1`
  - `LLM_API_KEY=<your_groq_key>`
  - `LLM_MODEL=openai/gpt-oss-120b`

### 2. Node.js Express Backend on Render (Web Service)
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Environment Variables:**
  - `MONGO_URI=<mongodb_atlas_srv_uri>`
  - `JWT_SECRET=<strong_random_secret>`
  - `CORS_ORIGIN=https://verity-psi-three.vercel.app`
  - `NLP_SERVICE_URL=https://<your-render-nlp-service>.onrender.com`
  - `LLM_BASE_URL=https://api.groq.com/openai/v1`
  - `LLM_API_KEY=<your_groq_key>`
  - `LLM_MODEL=openai/gpt-oss-120b`
  - `GROQ_WHISPER_MODEL=whisper-large-v3`
  - `GOOGLE_CLIENT_ID=<optional_oauth_client_id>`

### 3. React + Vite Frontend on Vercel
- **Root Directory:** `frontend`
- **Framework Preset:** Vite (`npm run build`, output directory `dist`)
- **Environment Variables:**
  - `VITE_API_URL=https://<your-render-backend-service>.onrender.com`
  - `VITE_GOOGLE_CLIENT_ID=<optional_oauth_client_id>`
- Cold starts on Render's free tier are handled automatically by `SplashScreen.jsx` polling `GET /api/health` until the API gateway responds.

