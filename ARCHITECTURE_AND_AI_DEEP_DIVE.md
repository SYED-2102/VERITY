# Verity — Technical Architecture & AI Deep-Dive

This document provides an exhaustive, code-grounded technical reference for the **Verity** platform. Every algorithm, data flow, mathematical formula, security guardrail, and library import documented here maps directly to actual implementation files in the repository.

---

## 1. End-to-End Connection & Data Flow Map

```
[Candidate / Recruiter Browser]
       │
       │  HTTPS / REST (JWT Bearer Token / multipart/form-data)
       v
[Express API Gateway (backend/src/index.js)]
       │
       ├─► [Rate Limiter & Cache (backend/src/utils/trafficControl.js)]
       │         └─► Redis (if REDIS_URL present) or In-Memory Map
       │
       ├─► [Document Guard (backend/src/utils/documentGuard.js)]
       │         └─► Magic-byte check (%PDF- / PK OOXML), 5MB cap, injection sanitization
       │
       ├─► [MongoDB Atlas (Mongoose ODM)]
       │         └─► Collections: User, Job, Application, Interview
       │
       ├─► [Groq Cloud LLM & Whisper STT (backend/src/services/llm.js)]
       │         └─► openai/gpt-oss-120b & whisper-large-v3
       │
       └─► [Python FastAPI Service (nlp-evaluation-service/app/main.py)]
                 └─► HTTP POST /api/v1/grade-answer (4.5s fail-open timeout)
                           └─► LazyEmbedder (TF-IDF cosine or sentence-transformers)
                           └─► HybridLLMClient (Rubric grading & Elo update, K=32)
```

### Request Lifecycle Trace (`POST /api/interviews/:id/answer`)
1. **Authentication & Authorization**: The Express request hits `backend/src/routes/interviews.js` guarded by `requireAuth` and `requireRole("candidate")`. The JWT middleware (`backend/src/middleware/auth.js`) decodes the 7-day Bearer token and attaches `req.user`.
2. **Session Validation**: Verifies that the interview belongs to `req.user._id`, is not already `completed`, and that `questionIndex` is within bounds.
3. **Grading & Enrichment**:
   - The backend prepares grading text (combining code submissions, unit test results, and candidate explanations if `isCoding: true`, or raw answer text otherwise).
   - It dispatches an asynchronous HTTP POST request to the Python FastAPI microservice (`nlp-evaluation-service/app/main.py` via `backend/src/services/nlpClient.js`) with a strict **4.5-second fail-open timeout**.
   - If FastAPI responds within 4.5 seconds, it returns `scores` (`correctness`, `clarity`, `depth`), `semantic_similarity`, `composite_percentage`, and `updated_topic_elo`. If FastAPI times out or encounters an error, the backend falls back gracefully to internal heuristic grading.
4. **Adaptive Expansion**:
   - The backend updates `interview.topicElo` and evaluates whether the round needs expansion (`evaluateDynamicExpansion` in `backend/src/utils/adaptive.js`).
   - If round mean is borderline (`2.5 <= S <= 3.7`) or recent answers show confusion (`mild`/`high`) or low confidence (`<= 2`), additional follow-up questions are generated (up to the `5 / 12 / 5` ceiling).
5. **Persistence & Response**: Mongoose saves the updated interview document, and `sanitizeInterviewForClient()` returns the next state.

---

## 2. Complete Technology & Library Inventory

### Frontend SPA (`frontend/`)
- **Core Framework**: `react` (`^18.3.1`), `react-dom` (`^18.3.1`), `react-router-dom` (`^6.26.0`)
- **Build & Bundling**: `vite` (`^5.4.1`), `@vitejs/plugin-react` (`^4.3.1`)
- **Icons & UI**: `lucide-react` (`^0.427.0`)
- **Proctoring**: `@mediapipe/tasks-vision` (`^0.10.14`) for real-time FaceLandmarker WASM inference.
- **APIs**: Browser Web Speech API (`speechSynthesis`), MediaRecorder API, Web Audio API (`AudioContext`, `AnalyserNode`).

### Node.js Backend API Gateway (`backend/`)
- **Framework & Routing**: `express` (`^4.19.2`), `cors` (`^2.8.5`), `dotenv` (`^16.4.5`)
- **Database ODM**: `mongoose` (`^8.5.1`)
- **Authentication & Security**: `jsonwebtoken` (`9.0.2`), `bcryptjs` (`2.4.3`), `google-auth-library` (`9.11.0`)
- **File Uploads & Parsing**: `multer` (`1.4.5-lts.1`), `pdf-parse` (`1.1.1`), `mammoth` (`1.8.0`)
- **Distributed Caching & Rate Limiting**: `ioredis` (`^5.4.1`) with automatic in-memory fallback.

### Python FastAPI NLP Microservice (`nlp-evaluation-service/`)
- **Framework & ASGI Server**: `fastapi` (`>=0.111.0`), `uvicorn` (`>=0.30.0`)
- **Validation**: `pydantic` (`>=2.7.0`)
- **Numerical & Statistical Computations**: `numpy` (`>=1.26.0`), `scipy` (`>=1.13.0`)
- **HTTP Client**: `httpx` (`>=0.27.0`)
- **Dense Embeddings (Gated)**: `sentence-transformers` (`>=3.0.0`) using `all-MiniLM-L6-v2` (`_ensure_loaded()` in `app/grader.py`).

---

## 3. Deep Dive into the AI & Python Evaluation Microservice (`nlp-evaluation-service/`)

### File-by-File Breakdown
- **`app/main.py`**: FastAPI application exposing `/health`, `/api/v1/grade-answer`, and `/api/v1/next-question`. Instantiates `LazyEmbedder` and `HybridLLMClient` on startup.
- **`app/schemas.py`**: Pydantic data models (`GradeRequest`, `GradeResponse`, `NextQuestionRequest`, `NextQuestionResponse`) defining strict payload contracts.
- **`app/grader.py`**: Contains `LazyEmbedder`, `HybridLLMClient`, and `grade_and_update_elo`. Manages memory gating via `USE_LOCAL_EMBEDDINGS`.
- **`app/adaptive_engine.py`**: Implements `select_next_question_parameters()`, analyzing per-topic Elo mastery and recent score/confusion signals to select remediation or mastery escalation.
- **`evaluation/evaluate_judge.py`**: Offline benchmark suite evaluating synthetic Weak, Average, and Expert multi-domain responses (Operating Systems, DBMS, Computer Networks, System Design) against human scores using Spearman rank correlation ($\rho$), MAE, and run-to-run standard deviation ($\sigma$).

### Memory Gating & RAM Optimization (`USE_LOCAL_EMBEDDINGS`)
To ensure zero Out-Of-Memory (OOM) crashes on Render’s restricted 512 MB RAM free tier, `LazyEmbedder` defaults to `USE_LOCAL_EMBEDDINGS=false`. In this mode, cosine similarity is computed using lightweight NumPy TF-IDF token vectors (avoiding PyTorch and Hugging Face transformer weight downloads entirely, keeping RAM footprint under ~85 MB). When `USE_LOCAL_EMBEDDINGS=true`, `_ensure_loaded()` lazily instantiates `SentenceTransformer("all-MiniLM-L6-v2")` with manual `gc.collect()` cleanup.

### Mathematical Formulas Implemented in Code
1. **TF-IDF Cosine Similarity**:
   $$\text{TF}(w) = \frac{\text{count}(w)}{\sum_{t} \text{count}(t)}, \quad \text{IDF}(w) = \ln\left(\frac{N + 1}{\text{DF}(w) + 1}\right) + 1$$
   $$\text{Sim}(A, B) = \frac{\vec{A} \cdot \vec{B}}{\|\vec{A}\|_2 \|\vec{B}\|_2}$$
   *(Implemented in `LazyEmbedder.similarity` in `app/grader.py`).*

2. **Composite Percentage Score**:
   $$\text{Composite } P = \left(\frac{\text{Correctness} + \text{Clarity} + \text{Depth}}{15.0}\right) \times 100.0$$
   *(Implemented in `grade_and_update_elo` in `app/grader.py`).*

3. **Per-Topic Elo Mastery Update**:
   Expected score $E_s$:
   $$E_s = \frac{1}{1 + 10^{(\text{QuestionElo} - \text{TopicElo})/400.0}}$$
   Updated Elo ($K = 32$):
   $$\text{TopicElo}_{new} = \text{TopicElo}_{old} + 32.0 \times \left(\frac{P}{100.0} - E_s\right)$$
   *(Implemented in `grade_and_update_elo` in `app/grader.py`).*

4. **Adaptive Round Branching**:
   - Baseline: `2 / 5 / 2` (HR / Technical / Behavioral).
   - Ceiling: `5 / 12 / 5`.
   - Trigger condition: If round mean $S \in [2.5, 3.7]$ or `confusion` is active, triggers `remedial_probe` (step-down difficulty). If $S > 3.7$, triggers `mastery_escalation`.
   *(Implemented in `backend/src/utils/adaptive.js` and `nlp-evaluation-service/app/adaptive_engine.py`).*

5. **Token-Level Jaccard Deduplication**:
   $$\mathcal{J}(A, B) = \frac{|A \cap B|}{|A \cup B|}$$
   Questions with $\mathcal{J} \ge 0.5$ against the candidate's last 40 questions are rejected and regenerated.
   *(Implemented in `isQuestionUnique` in `backend/src/utils/adaptive.js`).*

6. **Offline Judge Benchmark Metrics (`evaluate_judge.py`)**:
   - Spearman Rank Correlation: $\rho = 1 - \frac{6 \sum d_i^2}{n(n^2 - 1)}$
   - Mean Absolute Error: $\text{MAE} = \frac{1}{n} \sum |y_i - \hat{y}_i|$
   - Run-to-Run Std Dev: $\sigma = \sqrt{\frac{1}{n}\sum (x_i - \bar{x})^2}$ across $N=3$ passes.
---

## 4. Security, Proctoring & Traffic Hardening Summary

- **File Security (`backend/src/utils/documentGuard.js`)**: Enforces 5 MB file size limit, verifies magic bytes (`%PDF-` for PDF, `0x50 0x4B` PK OOXML signature for DOCX), rejects scanned PDFs (`< 50` chars), and wraps untrusted text inside `<UNTRUSTED_DOCUMENT_DATA>` XML delimiters to defeat prompt injection.
- **Proctoring Suite (`frontend/src/hooks/useIntegrityProctor.js`)**: Runs MediaPipe `FaceLandmarker` WASM and 160x120 grayscale Laplacian sharpness variance (`threshold < 18`) every second. Continuous camera blur or face absence for 20 continuous seconds triggers automatic termination (`camera_blur_timeout` / `face_missing_timeout`).
- **Fullscreen Lock (`frontend/src/pages/InterviewRoom.jsx`)**: Enforces mandatory fullscreen mode. Exiting fullscreen freezes UI inputs (`fullscreenFrozen`), logs a violation with 2 recovery chances allowed (`MAX_FULLSCREEN_CHANCES = 2`), and auto-terminates on the 3rd exit.
- **Traffic Protection (`backend/src/utils/trafficControl.js`)**: Provides configurable API rate limiting (`/api/auth`, `/api/jobs`, `/api/interviews`) and job listing read-caching. Supports Redis (`REDIS_URL`) with an automatic in-memory fallback for zero-dependency Render deployments.

