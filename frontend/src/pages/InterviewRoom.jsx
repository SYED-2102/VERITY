import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Camera, Maximize2, Play, ShieldAlert } from "lucide-react";
import VoiceControls from "../components/VoiceControls.jsx";
import { useIntegrityProctor } from "../hooks/useIntegrityProctor.js";
import { api } from "../services/api.js";

const MAX_FULLSCREEN_CHANCES = 2;

function isDesktopDevice() {
  const ua = navigator.userAgent || "";
  const mobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const hasCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const hasFinePointer = window.matchMedia("(pointer: fine)").matches;
  const isNarrowViewport = window.innerWidth < 900;
  const canFullscreen = typeof document.documentElement.requestFullscreen === "function";
  return !mobileUA && !(hasCoarsePointer && !hasFinePointer) && !isNarrowViewport && canFullscreen;
}

const CODE_RUNNER_WORKER = `
self.onmessage = function(e) {
  const { code, functionName, args } = e.data;
  try {
    const fn = new Function('return ' + code)();
    const result = fn(...args);
    self.postMessage({ success: true, result });
  } catch (err) {
    self.postMessage({ success: false, error: err.message });
  }
};
`;

function CodeEditor({ question, onRunComplete }) {
  const [code, setCode] = useState(question.starterCode || "");
  const [results, setResults] = useState([]);
  const [running, setRunning] = useState(false);

  const runTests = () => {
    setRunning(true);
    const testCases = question.testCases || [];
    const newResults = [];
    let completed = 0;

    if (testCases.length === 0) {
      setRunning(false);
      return;
    }

    testCases.forEach((tc, idx) => {
      const blob = new Blob([CODE_RUNNER_WORKER], { type: 'application/javascript' });
      const worker = new Worker(URL.createObjectURL(blob));
      
      const timeout = setTimeout(() => {
        worker.terminate();
        newResults[idx] = { pass: false, error: "Execution timed out (3s limit)" };
        checkDone();
      }, 3000);

      worker.onmessage = (e) => {
        clearTimeout(timeout);
        worker.terminate();
        if (e.data.success) {
          const actual = e.data.result;
          const pass = JSON.stringify(actual) === JSON.stringify(tc.expected);
          newResults[idx] = { pass, actual };
        } else {
          newResults[idx] = { pass: false, error: e.data.error };
        }
        checkDone();
      };

      worker.postMessage({ code, functionName: question.functionName, args: tc.args });
    });

    function checkDone() {
      completed++;
      if (completed === testCases.length) {
        setResults(newResults);
        setRunning(false);
        const passCount = newResults.filter(r => r.pass).length;
        onRunComplete(code, `${passCount}/${testCases.length} tests passed`);
      }
    }
  };

  return (
    <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-secondary)" }}>JavaScript Code Editor</span>
        <button 
          type="button" 
          className="btn btn-secondary" 
          style={{ padding: "4px 10px", fontSize: "12px" }}
          onClick={runTests}
          disabled={running}
        >
          {running ? "Running..." : "Run Tests"}
        </button>
      </div>
      <textarea
        className="textarea"
        style={{ fontFamily: "monospace", fontSize: "13px", whiteSpace: "pre", overflow: "auto" }}
        rows={12}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="// Write your JavaScript solution here..."
      />
      {results.length > 0 && (
        <div style={{ background: "var(--bg-surface)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border)" }}>
          <div style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px" }}>Test Results:</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {results.map((r, i) => (
              <div key={i} style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                <span className={`badge ${r.pass ? "badge-blue" : "badge-red"}`} style={{ minWidth: "50px", textAlign: "center" }}>
                  {r.pass ? "PASS" : "FAIL"}
                </span>
                <span style={{ color: "var(--text-secondary)" }}>{question.testCases[i].description}</span>
                {r.error && <span style={{ color: "#fca5a5" }}>({r.error})</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function InterviewRoom() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [interview, setInterview] = useState(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState("");

  const [examStarted, setExamStarted] = useState(false);
  const [startingExam, setStartingExam] = useState(false);
  const [fullscreenFrozen, setFullscreenFrozen] = useState(false);
  const [fullscreenExits, setFullscreenExits] = useState(0);
  const [mobileBlocked, setMobileBlocked] = useState(false);

  const fullscreenExitsRef = useRef(0);
  const prevFullscreenRef = useRef(null);
  const terminationInProgressRef = useRef(false);
  const flushViolationsRef = useRef(async () => {});
  const viewportLeaveTimerRef = useRef(null);
  const copyPasteWarningRef = useRef(null);

  const handleAutoTerminate = useCallback(
    async (terminationReason) => {
      if (terminationInProgressRef.current) return;
      terminationInProgressRef.current = true;
      try {
        await flushViolationsRef.current();
        await api.completeInterview(id, { terminationReason });
      } catch (err) {
        setError(err.message);
      } finally {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        navigate(`/report/${id}`, { replace: true });
      }
    },
    [id, navigate]
  );

  const isActive = Boolean(examStarted && interview && interview.status === "in_progress");
  const {
    alertCount,
    cameraActive,
    enableCameraMonitor,
    videoRef,
    blurSeconds,
    cameraBlurred,
    faceMissingSeconds,
    flushViolations,
    recordViolation
  } = useIntegrityProctor(id, isActive, {
    onCameraBlurTimeout: () => handleAutoTerminate("camera_blur_timeout"),
    onFaceMissingTimeout: () => handleAutoTerminate("face_missing_timeout", "No face detected in camera frame for over 20 seconds")
  });
  flushViolationsRef.current = flushViolations;

  useEffect(() => {
    api
      .getInterview(id)
      .then((res) => {
        const iv = res.interview;
        if (iv.status === "completed") {
          navigate(`/report/${iv._id}`, { replace: true });
          return;
        }
        setInterview(iv);
        const firstUnanswered = (iv.questions || []).findIndex((q) => !q.answeredAt);
        setCurrentIdx(firstUnanswered >= 0 ? firstUnanswered : 0);
      })
      .catch((err) => setError(err.message));
  }, [id, navigate]);

  // Anti-lookup controls and viewport leave logging during exam
  useEffect(() => {
    if (!examStarted || !interview || interview.status !== "in_progress") return;

    const handleContextMenu = (e) => {
      e.preventDefault();
      showCopyPasteWarning();
      recordViolation("copy_paste_attempt", "Right-click context menu blocked", { immediate: true });
    };

    const handleCopy = (e) => {
      e.preventDefault();
      showCopyPasteWarning();
      recordViolation("copy_paste_attempt", "Copy operation blocked", { immediate: true });
    };

    const handleCut = (e) => {
      e.preventDefault();
      showCopyPasteWarning();
      recordViolation("copy_paste_attempt", "Cut operation blocked", { immediate: true });
    };

    const handlePaste = (e) => {
      e.preventDefault();
      showCopyPasteWarning();
      recordViolation("copy_paste_attempt", "Paste operation blocked", { immediate: true });
    };

    const handleKeyDown = (e) => {
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      if (isCtrlOrMeta && (e.key === "c" || e.key === "v" || e.key === "x")) {
        e.preventDefault();
        showCopyPasteWarning();
        recordViolation("copy_paste_attempt", `Keyboard shortcut blocked: ${e.key.toUpperCase()}`, { immediate: true });
      }
    };

    const handleMouseLeave = (e) => {
      // Only log when mouse leaves the document viewport (toward browser chrome)
      if (e.clientY <= 0 || e.clientX <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
        const now = Date.now();
        if (!viewportLeaveTimerRef.current || now - viewportLeaveTimerRef.current >= 5000) {
          viewportLeaveTimerRef.current = now;
          recordViolation("viewport_leave", "Mouse cursor left viewport toward browser toolbar", { immediate: true });
        }
      }
    };

    const showCopyPasteWarning = () => {
      if (copyPasteWarningRef.current) {
        clearTimeout(copyPasteWarningRef.current);
      }
      setError("Right-click and copy/paste are disabled during the exam");
      copyPasteWarningRef.current = setTimeout(() => setError(""), 3000);
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("copy", handleCopy);
    document.addEventListener("cut", handleCut);
    document.addEventListener("paste", handlePaste);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mouseleave", handleMouseLeave);

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("cut", handleCut);
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mouseleave", handleMouseLeave);
      if (copyPasteWarningRef.current) clearTimeout(copyPasteWarningRef.current);
    };
  }, [examStarted, interview, recordViolation]);

  useEffect(() => {
    if (!examStarted || !interview || interview.status !== "in_progress") return;
    prevFullscreenRef.current = document.fullscreenElement;

    const handleFullscreenChange = () => {
      const prevEl = prevFullscreenRef.current;
      const currentEl = document.fullscreenElement;
      prevFullscreenRef.current = currentEl;
      if (terminationInProgressRef.current) return;

      if (currentEl !== null) {
        setFullscreenFrozen(false);
        return;
      }

      // Guardrail: only count transitions from non-null fullscreenElement -> null
      if (prevEl !== null && currentEl === null) {
        const nextExits = fullscreenExitsRef.current + 1;
        fullscreenExitsRef.current = nextExits;
        setFullscreenExits(nextExits);
        setFullscreenFrozen(true);

        recordViolation(
          "fullscreen_exit",
          `Exited fullscreen during interview (exit #${nextExits})`,
          { immediate: true }
        );

        if (nextExits > MAX_FULLSCREEN_CHANCES) {
          handleAutoTerminate("fullscreen_exit_limit");
        }
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [examStarted, interview, recordViolation, handleAutoTerminate]);

  const handleStartExam = async () => {
    if (startingExam) return;
    
    // Check for desktop/laptop device
    if (!isDesktopDevice()) {
      setMobileBlocked(true);
      await api
        .logIntegrityEvents(id, [
          {
            type: "mobile_device_blocked",
            detail: "Attempted to start exam on mobile/tablet device",
            details: "Attempted to start exam on mobile/tablet device",
            timestamp: new Date().toISOString()
          }
        ])
        .catch(() => {});
      setError("This assessment must be taken on a desktop or laptop browser.");
      return;
    }
    
    setError("");
    setStartingExam(true);

    try {
      const requireCamera = Boolean(interview?.job?.requireCamera);
      
      // Request microphone permission upfront (with camera if required, audio-only if not)
      // This prevents mid-exam permission prompts that steal focus/exit fullscreen
      try {
        if (requireCamera) {
          await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } else {
          await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } catch (micErr) {
        // Microphone denied - log mic_denied and block exam start
        await api
          .logIntegrityEvents(id, [
            {
              type: "mic_denied",
              detail: "Candidate denied or lacked microphone access at pre-start check",
              details: "Candidate denied or lacked microphone access at pre-start check",
              timestamp: new Date().toISOString()
            }
          ])
          .catch(() => {});
        setError(
          "Microphone access is required for voice answering. Please grant microphone permissions in your browser and try again."
        );
        setStartingExam(false);
        return;
      }

      if (requireCamera) {
        const cameraOk = await enableCameraMonitor();
        if (!cameraOk) {
          await api
            .logIntegrityEvents(id, [
              {
                type: "camera_denied",
                detail: "Candidate denied or lacked camera access at pre-start check",
                details: "Candidate denied or lacked camera access at pre-start check",
                timestamp: new Date().toISOString()
              }
            ])
            .catch(() => {});
          setError(
            "Camera access is mandatory for this interview. Please grant webcam permissions in your browser and try again."
          );
          setStartingExam(false);
          return;
        }
      }

      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      // 500ms grace period after fullscreen resolves to prevent false window_blur logs
      await new Promise((r) => setTimeout(r, 500));
      
      prevFullscreenRef.current = document.fullscreenElement;
      setFullscreenFrozen(false);
      setExamStarted(true);
    } catch {
      setError(
        "Fullscreen mode is required to begin the exam. Please allow fullscreen access and click Start Exam again."
      );
    } finally {
      setStartingExam(false);
    }
  };

  const handleReenterFullscreen = async () => {
    setError("");
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      prevFullscreenRef.current = document.fullscreenElement;
      if (document.fullscreenElement) {
        setFullscreenFrozen(false);
      }
    } catch {
      setError("Could not re-enter fullscreen automatically. Please click Re-enter Fullscreen again.");
    }
  };

  const [codeSubmission, setCodeSubmission] = useState("");
  const [testPassSummary, setTestPassSummary] = useState("");

  const handleSubmitAnswer = async (e) => {
    e.preventDefault();
    if (!answerText.trim() || fullscreenFrozen) return;
    setError("");
    setSubmitting(true);
    try {
      const res = await api.submitAnswer(id, {
        questionIndex: currentIdx,
        answerText: answerText.trim(),
        codeSubmission: codeSubmission || undefined,
        testPassSummary: testPassSummary || undefined
      });

      if (res.completed) {
        terminationInProgressRef.current = true;
        await flushViolations();
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        navigate(`/report/${id}`, { replace: true });
        return;
      }

      setInterview(res.interview);
      setCurrentIdx(res.nextQuestionIndex ?? currentIdx + 1);
      setAnswerText("");
      setCodeSubmission("");
      setTestPassSummary("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEndEarly = async () => {
    if (fullscreenFrozen) return;
    try {
      terminationInProgressRef.current = true;
      await flushViolations();
      await api.completeInterview(id);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      navigate(`/report/${id}`, { replace: true });
    } catch (err) {
      terminationInProgressRef.current = false;
      setError(err.message);
    }
  };

  if (error && !interview) {
    return (
      <div className="container">
        <div className="alert-error">{error}</div>
      </div>
    );
  }

  if (!interview) {
    return (
      <div className="container" style={{ textAlign: "center", paddingTop: "80px" }}>
        Loading isolated interview room...
      </div>
    );
  }

  const question = interview.questions?.[currentIdx];
  if (!question) {
    return (
      <div className="container">
        <div className="card">All questions completed.</div>
      </div>
    );
  }

  const requireCamera = Boolean(interview.job?.requireCamera);

  if (!examStarted) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
        <header
          style={{
            borderBottom: "1px solid var(--border)",
            background: "var(--bg-surface)",
            padding: "14px 24px"
          }}
        >
          <div
            style={{
              maxWidth: "820px",
              margin: "0 auto",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <span style={{ fontSize: "20px", fontWeight: 800, color: "#60a5fa" }}>Verity</span>
            <span style={{ fontSize: "14px", color: "var(--text-secondary)" }}>
              {interview.role}
            </span>
          </div>
        </header>

        <main
          style={{
            maxWidth: "680px",
            width: "100%",
            margin: "0 auto",
            padding: "40px 20px",
            flex: 1
          }}
        >
          <div className="card" style={{ padding: "28px", display: "flex", flexDirection: "column", gap: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <h1 style={{ margin: 0, fontSize: "22px" }}>Interview Readiness Check</h1>
              <span className={`badge ${requireCamera ? "badge-amber" : "badge-blue"}`}>
                {requireCamera ? "Camera Proctoring Required" : "Camera Optional"}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>
              You are about to begin your <strong>{interview.role}</strong> interview ({interview.questions.length} initial questions, {interview.mode} mode).
            </p>

            <div className="card" style={{ background: "var(--bg-surface)", padding: "14px", fontSize: "13px" }}>
              <ul style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "8px", color: "var(--text-secondary)" }}>
                <li>
                  <strong style={{ color: "var(--text-primary)" }}>Mandatory Fullscreen Lock:</strong> The exam runs in fullscreen mode. Exiting fullscreen freezes the UI and logs a violation (2 recovery chances allowed; a 3rd exit automatically submits and terminates the interview).
                </li>
                <li>
                  <strong style={{ color: "var(--text-primary)" }}>Tab & Window Monitoring:</strong> Switching tabs or leaving the browser window is logged to your integrity scorecard.
                </li>
                <li>
                  <strong style={{ color: "var(--text-primary)" }}>Microphone Required:</strong> Microphone access must be granted before starting for voice answering. Denied microphone access will block exam start.
                </li>
                {requireCamera ? (
                  <li>
                    <strong style={{ color: "var(--text-primary)" }}>Mandatory Webcam Proctoring:</strong> Camera access must be granted before starting. Covering, blurring, or disconnecting your camera for 20 continuous seconds triggers automatic termination.
                  </li>
                ) : (
                  <li>
                    <strong style={{ color: "var(--text-primary)" }}>Optional Webcam Proctor:</strong> Camera is not required for this session, though you may optionally enable it inside the exam room.
                  </li>
                )}
              </ul>
            </div>

            {error && <div className="alert-error">{error}</div>}

            <button
              type="button"
              className="btn btn-primary"
              disabled={startingExam}
              onClick={handleStartExam}
              style={{ width: "100%", padding: "12px" }}
            >
              <Play size={16} />
              {startingExam
                ? requireCamera
                  ? "Verifying Camera, Microphone & Entering Fullscreen..."
                  : "Verifying Microphone & Entering Fullscreen..."
                : "Start Exam"}
            </button>
          </div>
        </main>
      </div>
    );
  }

  const remainingChances = Math.max(0, MAX_FULLSCREEN_CHANCES - fullscreenExits);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Top Distraction-Free Header */}
      <header
        style={{
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-surface)",
          padding: "14px 24px"
        }}
      >
        <div
          style={{
            maxWidth: "820px",
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span style={{ fontSize: "20px", fontWeight: 800, color: "#60a5fa" }}>Verity</span>
          <span style={{ fontSize: "14px", color: "var(--text-secondary)" }}>
            {interview.role}
          </span>
        </div>
      </header>

      <main
        style={{
          maxWidth: "820px",
          width: "100%",
          margin: "0 auto",
          padding: "28px 20px",
          flex: 1
        }}
      >
        {cameraBlurred && (
          <div
            className="alert-error"
            style={{
              marginBottom: "16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={18} />
              <span>
                <strong>Camera Warning:</strong> Camera feed appears blurred, covered, or disconnected. Clear the camera immediately or the exam will auto-terminate.
              </span>
            </div>
            <span className="badge badge-red">{blurSeconds}s / 20s</span>
          </div>
        )}

        {faceMissingSeconds > 0 && (
          <div
            className="alert-error"
            style={{
              marginBottom: "16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={18} />
              <span>
                <strong>Face Not Detected:</strong> No face visible in camera frame. Re-position yourself immediately or the exam will auto-terminate.
              </span>
            </div>
            <span className="badge badge-red">{faceMissingSeconds}s / 20s</span>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "18px",
            gap: "12px",
            flexWrap: "wrap"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "15px", color: "var(--text-secondary)", fontWeight: 600 }}>
              Question {currentIdx + 1} of {interview.questions.length}
            </span>
            <span className="badge badge-blue">
              <ShieldAlert size={12} /> Integrity Alerts: {alertCount}
            </span>
            {!cameraActive && !requireCamera && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={fullscreenFrozen}
                style={{ padding: "4px 10px", fontSize: "12px" }}
                onClick={enableCameraMonitor}
              >
                <Camera size={13} /> Enable Camera Proctor
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn-danger"
            disabled={fullscreenFrozen}
            style={{ padding: "6px 14px", fontSize: "13px" }}
            onClick={() => setConfirmEnd(true)}
          >
            End interview
          </button>
        </div>

        {cameraActive && (
          <div style={{ marginBottom: "12px" }}>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{
                width: "140px",
                height: "90px",
                objectFit: "cover",
                borderRadius: "8px",
                border: cameraBlurred ? "2px solid var(--danger)" : "1px solid var(--border)"
              }}
            />
          </div>
        )}

        {error && (
          <div className="alert-error" style={{ marginBottom: "14px" }}>
            {error}
          </div>
        )}

        <div className="card" style={{ padding: "26px", userSelect: "none" }}>
          <div
            style={{
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "#60a5fa",
              textTransform: "uppercase",
              marginBottom: "10px"
            }}
          >
            {question.round} ROUND {question.isAdaptiveProbe ? "· ADAPTIVE FOLLOW-UP" : ""}
          </div>

          <h2 style={{ margin: "0 0 18px", fontSize: "20px", lineHeight: 1.45 }}>
            {question.text}
          </h2>

          {question.isCoding && (
            <CodeEditor 
              question={question} 
              onRunComplete={(code, summary) => {
                setCodeSubmission(code);
                setTestPassSummary(summary);
              }}
            />
          )}

          <VoiceControls
            interviewId={id}
            questionText={question.text}
            disabled={submitting || fullscreenFrozen}
            onTranscriptReady={(t) =>
              setAnswerText((prev) => (prev ? `${prev} ${t}` : t))
            }
          />

          <form onSubmit={handleSubmitAnswer} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <textarea
              className="textarea"
              rows={8}
              required
              disabled={submitting || fullscreenFrozen}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Type your response here or use 'Answer by Voice' above..."
            />

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || fullscreenFrozen || !answerText.trim()}
              style={{ width: "100%", padding: "12px" }}
            >
              {submitting ? "Evaluating & calibrating next step..." : "Submit answer"}
            </button>
          </form>
        </div>
      </main>

      {fullscreenFrozen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 100, backdropFilter: "blur(6px)", background: "rgba(2, 6, 23, 0.9)" }}
        >
          <div className="modal-panel" style={{ maxWidth: "460px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px", color: "#fca5a5" }}>
              <AlertTriangle size={22} />
              <h3 style={{ margin: 0 }}>Fullscreen Exited — Exam Frozen</h3>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: "14px", color: "var(--text-secondary)" }}>
              You exited fullscreen mode. All inputs and controls are locked and this violation has been recorded.
            </p>
            <div className="alert-error" style={{ marginBottom: "16px" }}>
              {fullscreenExits <= MAX_FULLSCREEN_CHANCES
                ? `Warning ${fullscreenExits} of ${MAX_FULLSCREEN_CHANCES}. Remaining recovery chances after this: ${remainingChances}. A 3rd exit will immediately submit and terminate your exam.`
                : "Fullscreen exit limit reached. Terminating and submitting your interview..."}
            </div>
            {fullscreenExits <= MAX_FULLSCREEN_CHANCES && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleReenterFullscreen}
                style={{ width: "100%" }}
              >
                <Maximize2 size={16} /> Re-enter Fullscreen
              </button>
            )}
          </div>
        </div>
      )}

      {confirmEnd && !fullscreenFrozen && (
        <div className="modal-backdrop" onClick={() => setConfirmEnd(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: "420px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 8px" }}>End Interview Early?</h3>
            <p style={{ margin: "0 0 18px", fontSize: "14px", color: "var(--text-secondary)" }}>
              Your scorecard will be generated from the questions answered so far. You cannot resume this session afterward.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmEnd(false)}
              >
                Continue Interview
              </button>
              <button type="button" className="btn btn-danger" onClick={handleEndEarly}>
                End & Generate Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
