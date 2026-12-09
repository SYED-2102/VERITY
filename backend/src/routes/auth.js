import express from "express";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";
import { User } from "../models/User.js";
import { Job } from "../models/Job.js";
import { Application } from "../models/Application.js";
import { Interview } from "../models/Interview.js";
import { requireAuth, signToken } from "../middleware/auth.js";

const router = express.Router();

let googleTokenVerifier = async (credential) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const err = new Error("Google OAuth is not configured on this server.");
    err.statusCode = 501;
    throw err;
  }
  const oauthClient = new OAuth2Client(clientId);
  const ticket = await oauthClient.verifyIdToken({
    idToken: credential,
    audience: clientId
  });
  return ticket.getPayload();
};

export async function verifyGoogleCredential(credential) {
  return googleTokenVerifier(credential);
}

export function setGoogleTokenVerifierForTesting(mockFn) {
  googleTokenVerifier = mockFn;
}

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    skillsProfile: user.skillsProfile || { skills: [], cgpa: null, experienceYears: 0, bio: "" },
    createdAt: user.createdAt
  };
}

// POST /api/auth/register (Email/password account creation)
router.post("/register", async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email and password are required." });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }
    if (role !== "candidate" && role !== "recruiter") {
      return res.status(400).json({ error: "Role must be candidate or recruiter." });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role
    });

    const token = signToken(user);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/google/register (Google-Verified Account Creation with Password)
router.post("/google/register", async (req, res, next) => {
  try {
    const { credential, password, role } = req.body || {};

    if (!credential) {
      return res.status(400).json({ error: "Missing Google ID token credential." });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }
    if (role !== "candidate" && role !== "recruiter") {
      return res.status(400).json({ error: "Role must be candidate or recruiter." });
    }

    const payload = await verifyGoogleCredential(credential);
    if (!payload?.email || payload.email_verified !== true) {
      return res.status(401).json({ error: "Google account email could not be verified." });
    }

    const normalizedEmail = String(payload.email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(payload.name || normalizedEmail.split("@")[0]).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      googleId: payload.sub || null,
      role
    });

    const token = signToken(user);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    next(err);
  }
});

// POST /api/auth/google/reset-password (Google-Verified Password Reset)
router.post("/google/reset-password", async (req, res, next) => {
  try {
    const { credential, newPassword } = req.body || {};

    if (!credential) {
      return res.status(400).json({ error: "Missing Google ID token credential." });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters." });
    }

    const payload = await verifyGoogleCredential(credential);
    if (!payload?.email || payload.email_verified !== true) {
      return res.status(401).json({ error: "Google account email could not be verified." });
    }

    const normalizedEmail = String(payload.email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ error: "No account found with this verified Google email." });
    }

    user.password = await bcrypt.hash(String(newPassword), 10);
    if (!user.googleId && payload.sub) {
      user.googleId = payload.sub;
    }
    await user.save();

    return res.json({ message: "Password reset successful" });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    next(err);
  }
});

// POST /api/auth/login
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user || !user.password) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const isMatch = await bcrypt.compare(String(password), user.password);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = signToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/google (Phase-II OAuth 2.0)
router.post("/google", async (req, res, next) => {
  try {
    const { credential, role } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: "Missing Google ID token credential." });
    }

    const payload = await verifyGoogleCredential(credential);
    if (!payload?.email) {
      return res.status(401).json({ error: "Unable to verify Google account email." });
    }

    const normalizedEmail = payload.email.toLowerCase().trim();
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      user = await User.create({
        name: payload.name || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        googleId: payload.sub,
        role: role === "recruiter" ? "recruiter" : "candidate"
      });
    } else if (!user.googleId) {
      user.googleId = payload.sub;
      await user.save();
    }

    const token = signToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    next(err);
  }
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

// PUT /api/auth/me/profile (Phase-II Candidate Skill Profile)
router.put("/me/profile", requireAuth, async (req, res, next) => {
  try {
    const { skills, cgpa, experienceYears, bio } = req.body || {};
    req.user.skillsProfile = {
      skills: Array.isArray(skills) ? skills.map((s) => String(s).trim()).filter(Boolean) : [],
      cgpa:
        cgpa !== null && cgpa !== undefined && cgpa !== "" && !Number.isNaN(Number(cgpa))
          ? Math.min(10, Math.max(0, Number(cgpa)))
          : null,
      experienceYears: Number.isFinite(Number(experienceYears))
        ? Math.max(0, Number(experienceYears))
        : 0,
      bio: String(bio || "").slice(0, 1000)
    };
    await req.user.save();
    return res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/auth/me (Cascading Account Deletion)
router.delete("/me", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user._id;

    if (req.user.role === "recruiter") {
      const jobs = await Job.find({ recruiter: userId }).select("_id");
      const jobIds = jobs.map((j) => j._id);
      if (jobIds.length > 0) {
        await Application.deleteMany({ job: { $in: jobIds } });
        await Job.deleteMany({ _id: { $in: jobIds } });
      }
    } else {
      await Application.deleteMany({ candidate: userId });
      await Interview.deleteMany({ candidate: userId });
    }

    await User.deleteOne({ _id: userId });
    return res.json({ message: "Account and all associated records permanently deleted." });
  } catch (err) {
    next(err);
  }
});

export default router;
