import React, { useEffect, useState } from "react";
import { api } from "../services/api.js";

export default function SplashScreen({ onReady }) {
  const [statusText, setStatusText] = useState("Connecting to Verity API Gateway...");
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    let active = true;

    async function pollHealth() {
      try {
        const res = await api.health();
        if (active && res?.status === "ok") {
          onReady();
          return;
        }
      } catch {
        if (!active) return;
        setAttempts((prev) => prev + 1);
        setStatusText("Waking up cloud backend container (this may take up to 50s on free tier)...");
        setTimeout(() => {
          if (active) pollHealth();
        }, 2500);
      }
    }

    pollHealth();
    return () => {
      active = false;
    };
  }, [onReady]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "16px",
        padding: "24px",
        textAlign: "center"
      }}
    >
      <div style={{ fontSize: "28px", fontWeight: 800, color: "#60a5fa", letterSpacing: "-0.02em" }}>
        Verity
      </div>
      <div style={{ color: "#94a3b8", fontSize: "14px", maxWidth: "380px" }}>{statusText}</div>
      {attempts > 0 && (
        <div style={{ fontSize: "12px", color: "#64748b" }}>Health check attempt #{attempts}</div>
      )}
    </div>
  );
}
