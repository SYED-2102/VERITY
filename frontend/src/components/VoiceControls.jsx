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
  isCoding = false,
  onTranscriptReady,
  onAutoSubmit,
  onFallbackModeChange,
  disabled = false,
  frozen = false
}) {
  const speechSupported = isSpeechPipelineSupported();
  const [useTextFallback, setUseTextFallback] = useState(!speechSupported);

  const [avatarState, setAvatarState] = useState("idle"); // "idle" | "speaking" | "listening" | "thinking"
  const [statusText, setStatusText] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_ANSWER_SECONDS);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceError, setVoiceError] = useState("");

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const animFrameRef = useRef(null);
  const countdownIntervalRef = useRef(null);
  const ttsWatchdogRef = useRef(null);
  const activeRunIdRef = useRef(0);
  const isStoppingRef = useRef(false);

  useEffect(() => {
    onFallbackModeChange?.(useTextFallback);
  }, [useTextFallback, onFallbackModeChange]);

  const cleanupRecordingResources = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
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
      } catch {
        // ignore cleanup errors
      }
      mediaRecorderRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setRecording(false);
    setMicLevel(0);
  }, []);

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

  const stopRecordingAndProcess = useCallback((shouldProcess = true) => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      if (!shouldProcess) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
      }
      recorder.stop();
      recorder.stream?.getTracks().forEach((t) => t.stop());
    } else if (shouldProcess) {
      isStoppingRef.current = false;
    }

    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setRecording(false);
    setMicLevel(0);
  }, []);

  const startRecording = useCallback(
    async (runId) => {
      if (disabled || useTextFallback) return;
      if (runId !== activeRunIdRef.current) return;

      setVoiceError("");
      isStoppingRef.current = false;

      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceError("Microphone recording is unsupported in this browser.");
        setUseTextFallback(true);
        return;
      }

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

        recorder.onstop = async () => {
          if (runId !== activeRunIdRef.current) {
            isStoppingRef.current = false;
            return;
          }

          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          setAvatarState("thinking");
          setStatusText("Transcribing your answer...");
          setTranscribing(true);

          let transcriptText = "";
          try {
            if (blob.size >= 500) {
              const res = await api.transcribeAudio(interviewId, blob);
              transcriptText = (res?.transcript || "").trim();
            }
          } catch (err) {
            setVoiceError(err.message || "Audio transcription failed.");
          } finally {
            setTranscribing(false);
          }

          if (runId !== activeRunIdRef.current) {
            isStoppingRef.current = false;
            return;
          }

          if (transcriptText) {
            onTranscriptReady?.(transcriptText);
          }

          if (isCoding) {
            setAvatarState("idle");
            setStatusText("Explanation transcribed. Run tests and submit when ready.");
            isStoppingRef.current = false;
            return;
          }

          const finalSubmissionText = transcriptText || "[No spoken response recorded]";
          setAvatarState("speaking");
          setStatusText(TRANSITION_PHRASE);

          speakUtterance(TRANSITION_PHRASE, {
            volume: 1.0,
            onDone: async () => {
              if (runId !== activeRunIdRef.current) return;
              setAvatarState("thinking");
              setStatusText("Saving & calibrating next question...");
              await onAutoSubmit?.(finalSubmissionText);
              isStoppingRef.current = false;
            }
          });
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
          let spokeOnce = false;
          let lastSoundTime = Date.now();

          const monitorAudio = () => {
            if (runId !== activeRunIdRef.current || isStoppingRef.current) return;
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
            setMicLevel(Math.round(avg));

            if (avg > 12) {
              spokeOnce = true;
              lastSoundTime = Date.now();
            } else if (spokeOnce && Date.now() - lastSoundTime > 2600) {
              stopRecordingAndProcess(true);
              return;
            }
            animFrameRef.current = requestAnimationFrame(monitorAudio);
          };
          animFrameRef.current = requestAnimationFrame(monitorAudio);
        }

        recorder.start();
        setRecording(true);
        setAvatarState("listening");
        setStatusText("Listening... Speak your answer clearly.");
        setSecondsLeft(DEFAULT_ANSWER_SECONDS);

        countdownIntervalRef.current = setInterval(() => {
          setSecondsLeft((prev) => {
            if (prev <= 1) {
              if (countdownIntervalRef.current) {
                clearInterval(countdownIntervalRef.current);
                countdownIntervalRef.current = null;
              }
              stopRecordingAndProcess(true);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      } catch {
        setVoiceError("Microphone access denied or unavailable.");
        isStoppingRef.current = false;
      }
    },
    [disabled, interviewId, isCoding, onAutoSubmit, onTranscriptReady, speakUtterance, stopRecordingAndProcess, useTextFallback]
  );

  useEffect(() => {
    if (frozen) {
      cleanupRecordingResources();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setAvatarState("idle");
      setStatusText("Exam frozen until fullscreen is restored.");
    }
  }, [frozen, cleanupRecordingResources]);

  useEffect(() => {
    const runId = ++activeRunIdRef.current;
    cleanupRecordingResources();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setSecondsLeft(DEFAULT_ANSWER_SECONDS);
    setVoiceError("");
    isStoppingRef.current = false;

    if (!questionText || frozen) {
      setAvatarState("idle");
      setStatusText("");
      return;
    }

    if (useTextFallback || !speechSupported) {
      setAvatarState("idle");
      setStatusText("Manual text mode active.");
      return;
    }

    setAvatarState("speaking");
    setStatusText("AI Interviewer is reading the question...");

    speakUtterance(questionText, {
      volume: 1.0,
      onDone: () => {
        if (runId === activeRunIdRef.current) {
          startRecording(runId);
        }
      }
    });

    return () => {
      activeRunIdRef.current++;
      cleanupRecordingResources();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [questionIndex, questionText, frozen, useTextFallback, speechSupported, cleanupRecordingResources, speakUtterance, startRecording]);

  const handleSkipNarration = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (ttsWatchdogRef.current) {
      clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
    if (avatarState === "speaking" && !recording) {
      startRecording(activeRunIdRef.current);
    }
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
        setAvatarState("idle");
        setStatusText("Click Start Voice Answer when ready.");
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
                onClick={() => stopRecordingAndProcess(true)}
                disabled={disabled || frozen}
              >
                <Square size={14} /> Finish Speaking & Submit
              </button>
            ) : avatarState !== "speaking" && !transcribing ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "7px 14px", fontSize: "13px" }}
                onClick={() => startRecording(activeRunIdRef.current)}
                disabled={disabled || frozen}
              >
                <Mic size={14} /> Start Voice Answer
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
              background: "rgba(15, 23, 42, 0.85)",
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
