import React from "react";
import { PRODUCT_NAME } from "./Brand.jsx";

/**
 * Animated AI Interviewer Avatar & Waveform Component
 * states: "idle" | "speaking" | "listening" | "thinking"
 */
export default function AIInterviewerAvatar({ state = "idle", statusText = "", micLevel = 0 }) {
  const isSpeaking = state === "speaking";
  const isListening = state === "listening";
  const isThinking = state === "thinking";

  const ringColor = isSpeaking
    ? "#ffad76"
    : isListening
    ? "#6ee7b7"
    : isThinking
    ? "#f59e0b"
    : "#b0b0b6";

  const bgGlow = isSpeaking
    ? "rgba(255, 173, 118, 0.12)"
    : isListening
    ? "rgba(16, 185, 129, 0.2)"
    : isThinking
    ? "rgba(245, 158, 11, 0.2)"
    : "rgba(148, 163, 184, 0.08)";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "18px",
        padding: "16px 20px",
        borderRadius: "14px",
        background: "rgba(var(--bg-surface-rgb), 0.75)",
        border: `1px solid ${ringColor}55`,
        boxShadow: `0 0 24px ${bgGlow}`,
        transition: "all 0.3s ease"
      }}
    >
      {/* Animated SVG Face / Orb */}
      <div
        className={`ai-avatar-orb ${state}`}
        style={{
          position: "relative",
          width: "68px",
          height: "68px",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center"
        }}
      >
        <div
          className="ai-avatar-ring"
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `2px solid ${ringColor}`,
            opacity: isSpeaking || isListening ? 0.9 : 0.4,
            transform: isListening ? `scale(${1 + Math.min(0.18, micLevel * 0.004)})` : undefined,
            transition: "transform 0.08s ease-out, border-color 0.3s ease"
          }}
        />
        <svg
          width="54"
          height="54"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ zIndex: 2 }}
        >
          <defs>
            <radialGradient id="aiOrbGrad" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#2c2c30" />
              <stop offset="100%" stopColor="#0f1012" />
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="28" fill="url(#aiOrbGrad)" stroke={ringColor} strokeWidth="2" />

          {/* Expressive AI Eyes */}
          <ellipse
            cx="22"
            cy="27"
            rx="3.2"
            ry={isThinking ? "1.5" : "3.8"}
            fill={isListening ? "#34d399" : "var(--accent)"}
            className="ai-eye"
          />
          <ellipse
            cx="42"
            cy="27"
            rx="3.2"
            ry={isThinking ? "1.5" : "3.8"}
            fill={isListening ? "#34d399" : "var(--accent)"}
            className="ai-eye"
          />

          {/* Speaking / Listening Voice Arc */}
          {isSpeaking ? (
            <path
              d="M21 40 Q26.5 46 32 40 T43 40"
              stroke="var(--accent)"
              strokeWidth="2.8"
              strokeLinecap="round"
              fill="none"
              className="ai-mouth-speaking"
            />
          ) : isListening ? (
            <circle cx="32" cy="41" r="3" fill="#34d399" className="ai-mouth-listening" />
          ) : isThinking ? (
            <g fill="#fbbf24">
              <circle cx="25" cy="41" r="1.8" />
              <circle cx="32" cy="41" r="1.8" />
              <circle cx="39" cy="41" r="1.8" />
            </g>
          ) : (
            <path d="M23 41 Q32 44 41 41" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          )}
        </svg>
      </div>

      {/* Status + Audio Waveform Bars */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
          <span
            style={{
              fontSize: "13px",
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: ringColor
            }}
          >
            {PRODUCT_NAME} AI Interviewer
          </span>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              backgroundColor: ringColor,
              boxShadow: `0 0 8px ${ringColor}`
            }}
          />
        </div>

        <div style={{ fontSize: "14px", color: "var(--text-primary)", fontWeight: 500, marginBottom: "8px" }}>
          {statusText ||
            (isSpeaking
              ? "Narrating question aloud..."
              : isListening
              ? "Listening to your spoken response..."
              : isThinking
              ? "Transcribing & calibrating response..."
              : "Ready")}
        </div>

        {/* Waveform Visualization */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", height: "20px" }}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((idx) => (
            <span
              key={idx}
              className={`ai-wave-bar ${isSpeaking ? "speaking" : isListening ? "listening" : ""}`}
              style={{
                animationDelay: `${idx * 0.08}s`,
                backgroundColor: ringColor,
                height: isListening && micLevel > 5 ? `${Math.min(20, 4 + ((micLevel * ((idx % 3) + 1)) % 16))}px` : undefined
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
