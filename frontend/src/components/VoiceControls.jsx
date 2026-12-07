import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { api } from "../services/api.js";

/**
 * Phase-II Conversational Voice Controls:
 * - Browser Web Speech API (TTS) question narration
 * - Microphone recording with Web Audio silence detection (auto-stop after 2.6s silence)
 * - Sends audio blob to /api/interviews/:id/transcribe (Groq Whisper)
 */
export default function VoiceControls({
  interviewId,
  questionText,
  onTranscriptReady,
  disabled = false
}) {
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const silenceTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const animFrameRef = useRef(null);

  useEffect(() => {
    if (!ttsEnabled || !questionText || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(questionText);
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [questionText, ttsEnabled]);

  useEffect(() => {
    return () => {
      stopRecordingInternal(false);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const stopRecordingInternal = (shouldTranscribe = true) => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      if (!shouldTranscribe) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
      }
      recorder.stop();
      recorder.stream?.getTracks().forEach((t) => t.stop());
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setVoiceError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size < 500) return;
        setTranscribing(true);
        try {
          const res = await api.transcribeAudio(interviewId, blob);
          if (res?.transcript) {
            onTranscriptReady(res.transcript);
          }
        } catch (err) {
          setVoiceError(err.message || "Audio transcription failed.");
        } finally {
          setTranscribing(false);
        }
      };

      // Silence detection via Web Audio AnalyserNode (auto-stops after 2.6s quiet following speech)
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

        const monitorSilence = () => {
          analyser.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
          if (avg > 12) {
            spokeOnce = true;
            lastSoundTime = Date.now();
          } else if (spokeOnce && Date.now() - lastSoundTime > 2600) {
            stopRecordingInternal(true);
            return;
          }
          animFrameRef.current = requestAnimationFrame(monitorSilence);
        };
        animFrameRef.current = requestAnimationFrame(monitorSilence);
      }

      recorder.start();
      setRecording(true);
    } catch (err) {
      setVoiceError("Microphone permission denied or unavailable.");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: "6px 12px", fontSize: "13px" }}
          onClick={() => setTtsEnabled((v) => !v)}
        >
          {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          {ttsEnabled ? "Voice Narration On" : "Narrate Question (TTS)"}
        </button>

        {!recording ? (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "6px 12px", fontSize: "13px" }}
            disabled={disabled || transcribing}
            onClick={startRecording}
          >
            <Mic size={15} />
            {transcribing ? "Transcribing via Whisper..." : "Answer by Voice"}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-danger"
            style={{ padding: "6px 12px", fontSize: "13px" }}
            onClick={() => stopRecordingInternal(true)}
          >
            <Square size={14} /> Stop Recording (Auto-stops on silence)
          </button>
        )}
      </div>

      {voiceError && (
        <div style={{ fontSize: "12px", color: "#fca5a5" }}>{voiceError}</div>
      )}
    </div>
  );
}
