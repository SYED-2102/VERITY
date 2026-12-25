import React, { useEffect, useState } from "react";
import { api } from "../services/api.js";
import Brand from "./Brand.jsx";

export default function SplashScreen({ onReady }) {
  const [statusText, setStatusText] = useState("Connecting to your workspace…");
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
        setStatusText("Starting the interview service. This can take up to 50 seconds.");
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
    <main className="splash">
      <Brand />
      <div className="connecting" aria-hidden="true" />
      <p role="status">{statusText}</p>
      {attempts > 0 && <small>Connection attempt {attempts}</small>}
    </main>
  );
}
