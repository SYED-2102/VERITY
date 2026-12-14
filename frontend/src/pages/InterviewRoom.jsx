import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Camera, CheckCircle2, Maximize2, Mic, Play, ShieldAlert, Volume2 } from "lucide-react";
import VoiceControls, { enforceTtsVolumeFloor, isSpeechPipelineSupported } from "../components/VoiceControls.jsx";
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
  const [textFallbackActive, setTextFallbackActive] = useState(!isSpeechPipelineSupported());

  // Pre-interview Speaker & Mic Check state
  const [speakerConfirmed, setSpeakerConfirmed] = useState(!isSpeechPipelineSupported());
  const [speakerTested, setSpeakerTested] = useState(false);
  const [micCheckActive, setMicCheckActive] = useState(false);
  const [micCheckLevel, setMicCheckLevel] = useState(0);
  const questionSessionRef = useRef({});
  const [micTestPassed, setMicTestPassed] = useState(false);
  const micTestStreamRef = useRef(null);
  const micTestCtxRef = useRef(null);
  const micTestAnimRef = useRef(null);

  const stopMicCheck = useCallback(() => {
    if (micTestAnimRef.current) {
      cancelAnimationFrame(micTestAnimRef.current);
      micTestAnimRef.current = null;
    }
    if (micTestStreamRef.current) {
      micTestStreamRef.current.getTracks().forEach((t) => t.stop());
      micTestStreamRef.current = null;
    }
    if (micTestCtxRef.current && micTestCtxRef.current.state !== "closed") {
      micTestCtxRef.current.close().catch(() => {});
      micTestCtxRef.current = null;
    }
    setMicCheckActive(false);
    setMicCheckLevel(0);
  }, []);

  useEffect(() => {
    return () => stopMicCheck();
  }, [stopMicCheck]);

  const handleTestSpeaker = () => {
    setSpeakerTested(true);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.55);
        gain.connect(ctx.destination);

        const osc1 = ctx.createOscillator();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(523.25, now);
        osc1.frequency.setValueAtTime(659.25, now + 0.18);
        osc1.connect(gain);
        osc1.start(now);
        osc1.stop(now + 0.55);
      }
    } catch {
      // ignore audio context warning
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        "Welcome to Verity. Audio check 1, 2, 3. Please ensure your output volume is above 50 percent."
      );
      utterance.volume = enforceTtsVolumeFloor(1.0);
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleToggleMicCheck = async () => {
    if (micCheckActive) {
      stopMicCheck();
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micTestStreamRef.current = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        micTestCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
          const level = Math.min(100, Math.round(avg * 1.8));
          setMicCheckLevel(level);
          if (level > 12) {
            setMicTestPassed(true);
          }
          micTestAnimRef.current = requestAnimationFrame(tick);
        };
        micTestAnimRef.current = requestAnimationFrame(tick);
      } else {
        setMicTestPassed(true);
      }
      setMicCheckActive(true);
    } catch {
      setError("Could not access microphone for audio test. Please grant browser microphone permission.");
    }
  };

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
            maxWidth: "720px",
            width: "100%",
            margin: "0 auto",
            padding: "40px 20px",
            flex: 1
          }}
        >
          <div className="card" style={{ padding: "28px", display: "flex", flexDirection: "column", gap: "20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <h1 style={{ margin: 0, fontSize: "22px" }}>Interview Readiness & Hardware Check</h1>
              <span className={`badge ${requireCamera ? "badge-amber" : "badge-blue"}`}>
                {requireCamera ? "Camera Proctoring Required" : "Camera Optional"}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>
              You are about to begin your <strong>{interview.role}</strong> interview ({interview.questions.length} initial questions, {interview.mode} mode). Complete the pre-interview audio check below before entering fullscreen.
            </p>

            {/* Speaker & Mic Check Step */}
            <div className="card" style={{ background: "var(--bg-surface)", padding: "18px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>
                1. Speaker & Audio Output Check (&gt;50% Volume Recommended)
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleTestSpeaker}
                  style={{ padding: "8px 14px", fontSize: "13px" }}
                >
                  <Volume2 size={15} /> Test Speaker Chime & Voice Prompt
                </button>
                {speakerTested && (
                  <span className="badge badge-green">
                    <CheckCircle2 size={13} /> Chime played. Confirm output volume &gt; 50%.
                  </span>
                )}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer", color: "var(--text-primary)" }}>
                <input
                  type="checkbox"
                  checked={speakerConfirmed}
                  onChange={(e) => setSpeakerConfirmed(e.target.checked)}
                  style={{ width: "16px", height: "16px", accentColor: "var(--accent)" }}
                />
                I confirm I can hear the test prompt clearly and my master volume is above 50%.
              </label>
            </div>

            <div className="card" style={{ background: "var(--bg-surface)", padding: "18px", display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>
                2. Microphone & Voice Input Check
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleToggleMicCheck}
                  style={{ padding: "8px 14px", fontSize: "13px" }}
                >
                  <Mic size={15} /> {micCheckActive ? "Stop Mic Test" : "Start Mic Live Test"}
                </button>
                {micTestPassed && (
                  <span className="badge badge-green">
                    <CheckCircle2 size={13} /> Microphone Level Detected ({micCheckLevel}%)
                  </span>
                )}
              </div>
              {micCheckActive && (
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>Input Level:</span>
                  <div style={{ flex: 1, height: "8px", background: "var(--bg-input)", borderRadius: "4px", overflow: "hidden" }}>
                    <div style={{ width: `${micCheckLevel}%`, height: "100%", background: "var(--success)", transition: "width 0.1s ease" }} />
                  </div>
                  <span style={{ fontSize: "12px", fontVariantNumeric: "tabular-nums", width: "36px" }}>{micCheckLevel}%</span>
                </div>
              )}
            </div>

            {error && <div className="alert-error">{error}</div>}

            <button
              type="button"
              className="btn btn-primary"
              disabled={startingExam || !speakerConfirmed}
              onClick={handleStartExam}
              style={{ width: "100%", padding: "12px" }}
            >
              <Play size={16} />
              {startingExam
                ? "Verifying Hardware & Entering Fullscreen..."
                : !speakerConfirmed
                ? "Please Confirm Speaker Audio Volume >50% to Continue"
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
            key={`voice-${interview._id}-${currentIdx}`}
            interviewId={id}
            questionIndex={currentIdx}
            questionText={question.text}
            questionSessionRef={questionSessionRef}
            isCoding={Boolean(question.isCoding)}
            frozen={fullscreenFrozen}
            disabled={submitting || fullscreenFrozen}
            onTranscriptReady={(t) =>
              setAnswerText((prev) => (prev ? `${prev} ${t}` : t))
            }
            onAutoSubmit={async (finalTranscript) => {
              const cleaned = finalTranscript || answerText.trim();
              if (!cleaned) return;
              setSubmitting(true);
              setError("");
              try {
                const res = await api.submitAnswer(id, {
                  questionIndex: currentIdx,
                  answerText: cleaned,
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
            }}
            onFallbackModeChange={(fallbackActive) => setTextFallbackActive(fallbackActive)}
          />

          <form onSubmit={handleSubmitAnswer} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <textarea
              className="textarea"
              rows={8}
              required={textFallbackActive}
              disabled={submitting || fullscreenFrozen}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder={
                textFallbackActive
                  ? "Type your response here..."
                  : "Spoken response will transcribe here automatically. You can also type or edit anytime..."
              }
            />

            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting || fullscreenFrozen || !answerText.trim()}
              onClick={handleSubmitAnswer}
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
