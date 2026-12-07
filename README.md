# Verity — AI-Powered Hiring & Adaptive Interviewing Platform (Phase-I + Phase-II)

Complete decoupled full-stack codebase containing:
- `frontend/` — React 18 + Vite SPA (Recruiter Portal, Candidate ATS Screening, Distraction-Free Adaptive Interview Room, Voice TTS/Whisper Controls, Integrity Proctor, and Evidence Scorecard)
- `backend/` — Node.js 18+ / Express REST API Gateway (JWT RBAC, Magic-Byte PDF/DOCX Guard, Prompt-Injection Isolation, Semantic ATS Match, Parallel Round Generation, Jaccard Deduplication, Dynamic Adaptive Controller, Ranked Applicants & CSV Export)
- `nlp-evaluation-service/` — Python 3.10+ / FastAPI Microservice (`all-MiniLM-L6-v2` semantic similarity, Elo mastery updates, and `evaluate_judge.py` offline benchmark suite)
- `tests/` — Unit & security validation suite

---

## 1. Prerequisites to Install on Windows

Before running the project in VS Code, install these tools once:

1. **Node.js (v18 or v20 LTS):** Download from https://nodejs.org and run the installer (keep "Add to PATH" checked).
2. **Python (3.10 or 3.11+):** Download from https://www.python.org/downloads/ and **check "Add python.exe to PATH"** during installation.
3. **Database (MongoDB):**
   - **Easiest (Cloud Free Tier):** Create a free M0 cluster at https://www.mongodb.com/atlas, create a database user, allow network access (`0.0.0.0/0` for dev), and copy your `mongodb+srv://...` connection string.
   - **Or Local:** Install MongoDB Community Server locally (`mongodb://127.0.0.1:27017/verity`).
4. **Groq API Key (Free Tier):** Create an account at https://console.groq.com and generate an API key (`gsk_...`).

---

## 2. Open in VS Code & Configure `.env` Files

1. Open VS Code -> **File -> Open Folder** -> select this `verity` folder.
2. Open a terminal inside VS Code (**Terminal -> New Terminal**).

### A. Backend `.env`
Copy `backend/.env.example` to `backend/.env` and fill in your values:
```env
PORT=5000
CORS_ORIGIN=http://localhost:5173
MONGO_URI=your_mongodb_atlas_or_local_uri
JWT_SECRET=any_long_random_secret_string_here
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your_groq_api_key_here
LLM_MODEL=openai/gpt-oss-120b
GROQ_WHISPER_MODEL=whisper-large-v3
NLP_SERVICE_URL=http://127.0.0.1:8000
GOOGLE_CLIENT_ID=
```

### B. Frontend `.env`
Copy `frontend/.env.example` to `frontend/.env`:
```env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=
```

### C. Python Microservice `.env` *(optional — works with fallback even without its own key)*
Copy `nlp-evaluation-service/.env.example` to `nlp-evaluation-service/.env` and add `LLM_API_KEY` if you want LLM rubric scoring inside FastAPI directly.

---

## 3. Install Dependencies (One-Time Setup)

Run these commands in VS Code's PowerShell terminal:

```powershell
# 1. Install Backend dependencies
cd backend
npm install
cd ..

# 2. Install Frontend dependencies
cd frontend
npm install
cd ..

# 3. Create Python virtual environment & install NLP service dependencies
cd nlp-evaluation-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
deactivate
cd ..
```

---

## 4. Run All 3 Services (3 VS Code Terminals)

Open **3 split terminals** in VS Code:

**Terminal 1 — Python NLP Microservice (Port 8000):**
```powershell
cd nlp-evaluation-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Node.js Express Backend (Port 5000):**
```powershell
cd backend
npm run dev
```

**Terminal 3 — React + Vite Frontend (Port 5173):**
```powershell
cd frontend
npm run dev
```

Open your browser at **http://localhost:5173**.

---

## 5. Run Verification & Judge Benchmarks

**Backend 45-Case Functional & Security Suite:**
```powershell
cd backend
npm test
```

**Python Offline Judge Evaluation Benchmark (Spearman $\rho$, MAE, Std Dev):**
```powershell
cd nlp-evaluation-service
.\.venv\Scripts\python.exe evaluation/evaluate_judge.py
```
