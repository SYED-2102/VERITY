import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import jobRoutes from "./routes/jobs.js";
import interviewRoutes from "./routes/interviews.js";
import { createRateLimiter } from "./utils/trafficControl.js";

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : "*",
    credentials: true
  })
);
app.use(express.json({ limit: "2mb" }));

// Rate Limiters (configurable via environment variables)
const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const authLimiter = createRateLimiter({
  windowMs: WINDOW_MS,
  max: Number(process.env.RATE_LIMIT_AUTH_MAX) || 30,
  keyPrefix: "rl:auth"
});
const jobsLimiter = createRateLimiter({
  windowMs: WINDOW_MS,
  max: Number(process.env.RATE_LIMIT_JOBS_MAX) || 120,
  keyPrefix: "rl:jobs"
});
const interviewsLimiter = createRateLimiter({
  windowMs: WINDOW_MS,
  max: Number(process.env.RATE_LIMIT_INTERVIEWS_MAX) || 100,
  keyPrefix: "rl:interviews"
});

// Health check endpoint (used by frontend splash screen to absorb cold starts)
app.get("/api/health", (req, res) => {
  const dbState = mongoose.connection.readyState === 1 ? "connected" : "disconnected";
  res.json({
    status: "ok",
    service: "verity-api-gateway",
    database: dbState,
    timestamp: new Date().toISOString()
  });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/jobs", jobsLimiter, jobRoutes);
app.use("/api/interviews", interviewsLimiter, interviewRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File exceeds the 5 MB upload ceiling." });
  }
  const status = err.statusCode || 500;
  const message = err.message || "Internal server error.";
  if (status >= 500) {
    console.error(`[Verity API Error] ${status}:`, err);
  }
  res.status(status).json({ error: message });
});

async function startServer() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("FATAL: MONGO_URI environment variable is missing. Copy backend/.env.example to backend/.env");
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB.");
    app.listen(PORT, () => {
      console.log(`Verity Express API Gateway listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("Failed to connect to MongoDB:", err.message);
    process.exit(1);
  }
}

startServer();
