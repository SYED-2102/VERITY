import React, { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Keyboard, Mic, SkipForward, Square, Volume2 } from "lucide-react";
import AIInterviewerAvatar from "./AIInterviewerAvatar.jsx";
import { api } from "../services/api.js";

const DEFAULT_ANSWER_SECONDS = 45;
const TRANSITION_PHRASE = "Thank you. Let's move on to the next question.";
const MIN_ALLOWED_TTS_VOLUME = 0.51; // Strictly enforce > 50% TTS volume floor

/**
 * Enforces application TTS output volume floor strictly above 50%.
 */
export function enforceTtsVolumeFloor(requestedVolume = 1.0) {
  if (typeof requestedVolume !== "number" || Number.isNaN(requestedVolume) || requestedVolume <= 0.5) {
    return 1.0;
  }
  return Math.min(1.0, Math.max(MIN_ALLOWED_TTS_VOLUME, requestedVolume));
}

export function isSpeechPipelineSupported() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

export default function VoiceControls({
  interviewId,
  questionIndex,
  questionText,
  questionSessionRef,
  isCoding = false,
  onTranscriptReady,
  onAutoSubmit,
  onFallbackModeChange,
  disabled = false,
  frozen = false
}) {
  const speechSupported = isSpeechPipelineSupported();
  const [useTextFallback, setUseTextFallback] = useState(!speechSupported);

  const sessionKey = `${interviewId}_${questionIndex}`;
  const getSession = useCallback(() => {
    if (!questionSessionRef?.current) {
      return {
        narrated: false,
        remainingSeconds: DEFAULT_ANSWER_SECONDS,
        phase: "narrating",
        submitted: false
      };
    }
    if (!questionSessionRef.current[sessionKey]) {
      questionSessionRef.current[sessionKey] = {
        narrated: false,
        remainingSeconds: DEFAULT_ANSWER_SECONDS,
        phase: "narrating",
        submitted: false
      };
    }
    return questionSessionRef.current[sessionKey];
  }, [questionSessionRef, sessionKey]);

  const [avatarState, setAvatarState] = useState("idle"); // "idle" | "speaking" | "listening" | "thinking"
  const [statusText, setStatusText] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => getSession().remainingSeconds);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceError, setVoiceError] = useState("");

  // Refs for callbacks and props to prevent re-triggering effects on parent re-renders
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  const onAutoSubmitRef = useRef(onAutoSubmit);
  const onFallbackModeChangeRef = useRef(onFallbackModeChange);
  const questionTextRef = useRef(questionText);
  const frozenRef = useRef(frozen);
  const useTextFallbackRef = useRef(useTextFallback);
  const speechSupportedRef = useRef(speechSupported);

  useEffect(() => {
    onTranscriptReadyRef.current = onTranscriptReady;
    onAutoSubmitRef.current = onAutoSubmit;
    onFallbackModeChangeRef.current = onFallbackModeChange;
    questionTextRef.current = questionText;
    frozenRef.current = frozen;
    useTextFallbackRef.current = useTextFallback;
    speechSupportedRef.current = speechSupported;
  });

  useEffect(() => {
    onFallbackModeChangeRef.current?.(useTextFallback);
  }, [useTextFallback]);

  // Per-question state locks and single timer ref
  const narratedQuestionRef = useRef(null);
  const submittedQuestionRef = useRef(null);
  const timerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const animFrameRef = useRef(null);
  const ttsWatchdogRef = useRef(null);
  const activeRunIdRef = useRef(0);
  const isSubmittingPhase3Ref = useRef(false);

  const questionKey = `${questionIndex}:${questionText || ""}`;

  const speakUtterance = useCallback((text, { volume = 1.0, onDone } = {}) => {
    if (!("speechSynthesis" in window)) {
      onDone?.();
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.volume = enforceTtsVolumeFloor(volume);

    let finished = false;
    const finishOnce = () => {
      if (finished) return;
      finished = true;
      if (ttsWatchdogRef.current) {
        clearTimeout(ttsWatchdogRef.current);
        ttsWatchdogRef.current = null;
      }
      onDone?.();
    };

    utterance.onend = finishOnce;
    utterance.onerror = finishOnce;

    const maxDurationMs = Math.max(8000, text.length * 95);
    ttsWatchdogRef.current = setTimeout(finishOnce, maxDurationMs);

    window.speechSynthesis.speak(utterance);
  }, []);

  const startPhase2Answering = useCallback(
    async (key, runId) => {
      const session = getSession();
      if (runId !== activeRunIdRef.current || frozenRef.current || session.submitted) return;
      session.narrated = true;
      session.phase = "answering";
      setAvatarState("listening");
      setStatusText("Listening... Speak your answer clearly.");
      setRecording(true);

      if (!useTextFallback && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (runId !== activeRunIdRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          const recorder = new MediaRecorder(stream);
          chunksRef.current = [];
          mediaRecorderRef.current = recorder;

          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
          };

          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const monitorAudio = () => {
              if (runId !== activeRunIdRef.current) return;
              analyser.getByteFrequencyData(dataArray);
              const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
              setMicLevel(Math.round(avg));
              animFrameRef.current = requestAnimationFrame(monitorAudio);
            };
            animFrameRef.current = requestAnimationFrame(monitorAudio);
          }

          recorder.start();
        } catch {
          setVoiceError("Microphone access denied or unavailable.");
        }
      }

      if (!timerRef.current) {
        timerRef.current = setInterval(() => {
          const session = getSession();
          const next = Math.max(0, session.remainingSeconds - 1);
          session.remainingSeconds = next;
          setSecondsLeft(next);
          if (next <= 0) {
            if (timerRef.current) {
              clearInterval(timerRef.current);
              timerRef.current = null;
            }
            handlePhase3Submit(key, runId);
          }
        }, 1000);
      }
    },
    [getSession, useTextFallback]
  );

  const handleStopAndTranscribe = async () => {
    if (transcribing) return;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      setRecording(false);
      setAvatarState("thinking");
      setStatusText("Transcribing recorded audio...");
      setTranscribing(true);

      const blobPromise = new Promise((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          resolve(blob);
        };
      });

      recorder.stop();
      recorder.stream?.getTracks().forEach((t) => t.stop());
      mediaRecorderRef.current = null;

      const blob = await blobPromise;
      if (blob && blob.size >= 500) {
        try {
          const res = await api.transcribeAudio(interviewId, blob);
          const text = (res?.transcript || "").trim();
          if (text) {
            onTranscriptReadyRef.current?.(text);
          }
        } catch (err) {
          setVoiceError(err.message || "Audio transcription failed.");
        }
      }
      setTranscribing(false);
    }

    setAvatarState("idle");
    setStatusText("Audio transcribed. Resume recording or edit answer before timer ends.");
  };

  const handleResumeRecording = async () => {
    const runId = activeRunIdRef.current;
    if (recording || transcribing || disabled || frozen || secondsLeft <= 0) return;
    setVoiceError("");
    setRecording(true);
    setAvatarState("listening");
    setStatusText("Listening... Speak your answer clearly.");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (runId !== activeRunIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const monitorAudio = () => {
          if (runId !== activeRunIdRef.current) return;
          analyser.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
          setMicLevel(Math.round(avg));
          animFrameRef.current = requestAnimationFrame(monitorAudio);
        };
        animFrameRef.current = requestAnimationFrame(monitorAudio);
      }

      recorder.start();
    } catch {
      setVoiceError("Microphone access denied or unavailable.");
      setRecording(false);
    }
  };

  const handlePhase3Submit = useCallback(
    async (key, runId) => {
      if (submittedQuestionRef.current === key || isSubmittingPhase3Ref.current) {
        return;
      }
      const session = getSession();
      if (session.submitted) return;
      session.submitted = true;
      session.phase = "submitted";
      submittedQuestionRef.current = key;
      isSubmittingPhase3Ref.current = true;

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      setRecording(false);
      setAvatarState("thinking");
      setStatusText("Transcribing final audio segment...");

      let lastSpokenText = "";
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        const blobPromise = new Promise((resolve) => {
          recorder.onstop = () => {
            const blob = new Blob(chunksRef.current, { type: "audio/webm" });
            resolve(blob);
          };
        });

        recorder.stop();
        recorder.stream?.getTracks().forEach((t) => t.stop());
        mediaRecorderRef.current = null;

        const blob = await blobPromise;
        if (blob && blob.size >= 500) {
          try {
            const res = await api.transcribeAudio(interviewId, blob);
            lastSpokenText = (res?.transcript || "").trim();
          } catch {
            // ignore error on final submission
          }
        }
      }

      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }

      if (lastSpokenText) {
        onTranscriptReadyRef.current?.(lastSpokenText);
      }

      setAvatarState("speaking");
      setStatusText(TRANSITION_PHRASE);

      speakUtterance(TRANSITION_PHRASE, {
        volume: 1.0,
        onDone: async () => {
          setAvatarState("thinking");
          setStatusText("Submitting answer & advancing...");
          await onAutoSubmitRef.current?.(lastSpokenText);
          isSubmittingPhase3Ref.current = false;
        }
      });
    },
    [interviewId, speakUtterance]
  );

  useEffect(() => {
    const qText = questionTextRef.current;
    if (!qText || frozenRef.current) return;

    const session = getSession();
    if (session.submitted) return;

    const runId = ++activeRunIdRef.current;
    setSecondsLeft(session.remainingSeconds);
    setVoiceError("");
    setRecording(false);
    setTranscribing(false);

    if (session.narrated) {
      startPhase2Answering(questionKey, runId);
      return;
    }

    if (narratedQuestionRef.current === questionKey) {
      return;
    }
    narratedQuestionRef.current = questionKey;
    isSubmittingPhase3Ref.current = false;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    if (useTextFallbackRef.current || !speechSupportedRef.current) {
      startPhase2Answering(questionKey, runId);
      return;
    }

    setAvatarState("speaking");
    setStatusText("AI Interviewer is reading the question...");

    speakUtterance(qText, {
      volume: 1.0,
      onDone: () => {
        if (runId === activeRunIdRef.current) {
          startPhase2Answering(questionKey, runId);
        }
      }
    });
  }, [interviewId, questionIndex]);

  useEffect(() => {
    return () => {
      activeRunIdRef.current++;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (ttsWatchdogRef.current) {
        clearTimeout(ttsWatchdogRef.current);
        ttsWatchdogRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        try {
          if (recorder.state !== "inactive") {
            recorder.ondataavailable = null;
            recorder.onstop = null;
            recorder.stop();
          }
          recorder.stream?.getTracks().forEach((t) => t.stop());
        } catch {}
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleSkipNarration = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (ttsWatchdogRef.current) {
      clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
    startPhase2Answering(questionKey, activeRunIdRef.current);
  };

  const handleReplayQuestion = () => {
    if (!questionText || recording || transcribing || disabled) return;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setAvatarState("speaking");
    setStatusText("Replaying question...");
    speakUtterance(questionText, {
      volume: 1.0,
      onDone: () => {
        setAvatarState("listening");
        setStatusText("Listening... Speak your answer clearly.");
      }
    });
  };

  const timerColor =
    secondsLeft <= 7 ? "var(--danger)" : secondsLeft <= 15 ? "var(--warning)" : "var(--success)";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginBottom: "18px" }}>
      <AIInterviewerAvatar state={avatarState} statusText={statusText} micLevel={micLevel} />

      {!useTextFallback && speechSupported && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            padding: "12px 16px",
            borderRadius: "10px",
            background: "var(--bg-surface)",
            border: "1px solid var(--border)"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {avatarState === "speaking" && !recording && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "7px 12px", fontSize: "13px" }}
                onClick={handleSkipNarration}
                disabled={disabled || frozen}
              >
                <SkipForward size={14} /> Skip Narration & Answer Now
              </button>
            )}

            {recording ? (
              <button
                type="button"
                className="btn btn-danger"
                style={{ padding: "7px 14px", fontSize: "13px" }}
                onClick={handleStopAndTranscribe}
                disabled={disabled || frozen || transcribing}
              >
                <Square size={14} /> Stop & Transcribe
              </button>
            ) : avatarState !== "speaking" && !transcribing && secondsLeft > 0 ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "7px 14px", fontSize: "13px" }}
                onClick={handleResumeRecording}
                disabled={disabled || frozen}
              >
                <Mic size={14} /> Resume Voice Recording
              </button>
            ) : null}

            {!recording && avatarState !== "speaking" && !transcribing && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "7px 12px", fontSize: "13px" }}
                onClick={handleReplayQuestion}
                disabled={disabled || frozen}
              >
                <Volume2 size={14} /> Replay Question
              </button>
            )}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 12px",
              borderRadius: "8px",
              background: "rgba(var(--bg-surface-rgb), 0.85)",
              border: `1px solid ${recording ? timerColor : "var(--border)"}`
            }}
          >
            <Clock size={15} style={{ color: recording ? timerColor : "var(--text-secondary)" }} />
            <span
              style={{
                fontVariantNumeric: "tabular-nums",
                fontWeight: 700,
                fontSize: "15px",
                color: recording ? timerColor : "var(--text-primary)"
              }}
            >
              0:{String(secondsLeft).padStart(2, "0")}
            </span>
            <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
              {recording ? "Time Remaining" : "Answer Timer"}
            </span>
          </div>
        </div>
      )}

      {/* Fallback text input toggle accessible ONLY when speech APIs are unsupported */}
      {!speechSupported && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.35)"
          }}
        >
          <span style={{ fontSize: "13px", color: "#fcd34d" }}>
            Speech/Recording APIs unsupported in this browser. Use text input fallback.
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "6px 12px", fontSize: "12px" }}
            onClick={() => setUseTextFallback((v) => !v)}
          >
            <Keyboard size={14} /> {useTextFallback ? "Text Fallback Active" : "Enable Text Fallback"}
          </button>
        </div>
      )}

      {voiceError && <div className="alert-error">{voiceError}</div>}
    </div>
  );
}
