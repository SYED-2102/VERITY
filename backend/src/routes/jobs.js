import express from "express";
import multer from "multer";
import { Job } from "../models/Job.js";
import { Application } from "../models/Application.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateAndExtractDocument, MAX_FILE_BYTES } from "../utils/documentGuard.js";
import { parseJobDescriptionWithLLM, evaluateResumeAgainstJobWithLLM } from "../services/llm.js";
import { getCache, setCache, invalidateCachePattern } from "../utils/trafficControl.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES + 1024 } // allow guard to return explicit 400 error at > 5 MB
});

// GET /api/jobs (Read Caching)
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const { mine, q } = req.query;
    const cacheKey = `jobs_list:${req.user._id}:${req.user.role}:${mine || ""}:${q || ""}`;

    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const filter = {};

    if (mine === "true" && req.user.role === "recruiter") {
      filter.recruiter = req.user._id;
    } else {
      filter.status = "open";
    }

    if (q && String(q).trim()) {
      const regex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: regex }, { company: regex }, { skills: regex }, { location: regex }];
    }

    const jobs = await Job.find(filter)
      .populate("recruiter", "name email")
      .sort({ createdAt: -1 })
      .lean();

    const responsePayload = { jobs };
    await setCache(cacheKey, responsePayload, 30); // 30s cache

    return res.json(responsePayload);
  } catch (err) {
    next(err);
  }
});

// GET /api/jobs/my/applications (Candidate's own applications)
router.get("/my/applications", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const applications = await Application.find({ candidate: req.user._id })
      .populate("job", "title company location jobType experience atsCutoff minCgpa interview status requireCamera")
      .populate("interviewRef", "status overallScore completedAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ applications });
  } catch (err) {
    next(err);
  }
});

// GET /api/jobs/:id (Read Caching)
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const cacheKey = `job_detail:${req.params.id}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const job = await Job.findById(req.params.id).populate("recruiter", "name email").lean();
    if (!job) {
      return res.status(404).json({ error: "Job listing not found." });
    }

    const responsePayload = { job };
    await setCache(cacheKey, responsePayload, 60);

    return res.json(responsePayload);
  } catch (err) {
    next(err);
  }
});

// POST /api/jobs/parse-jd (Recruiter PDF/DOCX JD Auto-Fill)
router.post(
  "/parse-jd",
  requireAuth,
  requireRole("recruiter"),
  upload.single("file"),
  async (req, res, next) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ error: "Please upload a PDF or DOCX job description file." });
      }
      const doc = await validateAndExtractDocument(req.file.buffer);
      const parsed = await parseJobDescriptionWithLLM(doc.wrappedText);
      return res.json({ parsed, charCount: doc.charCount, format: doc.format });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/jobs (Recruiter Create Job)
router.post("/", requireAuth, requireRole("recruiter"), async (req, res, next) => {
  try {
    const {
      title,
      company,
      location,
      jobType,
      description,
      skills,
      minCgpa,
      experience,
      rounds,
      mode,
      atsCutoff,
      requireCamera
    } = req.body || {};

    if (!title || !company || !description) {
      return res.status(400).json({ error: "Title, company, and description are required." });
    }

    const validRounds = Array.isArray(rounds)
      ? rounds.filter((r) => ["hr", "technical", "behavioral"].includes(r))
      : ["hr", "technical", "behavioral"];

    if (validRounds.length === 0) {
      return res.status(400).json({ error: "Select at least one interview round." });
    }

    const parsedSkills = Array.isArray(skills)
      ? skills.map((s) => String(s).trim()).filter(Boolean)
      : String(skills || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    const job = await Job.create({
      recruiter: req.user._id,
      title: String(title).trim(),
      company: String(company).trim(),
      location: String(location || "Remote").trim(),
      jobType: jobType || "Full-time",
      description: String(description).trim(),
      skills: parsedSkills,
      minCgpa:
        minCgpa !== null && minCgpa !== undefined && minCgpa !== "" && !Number.isNaN(Number(minCgpa))
          ? Math.min(10, Math.max(0, Number(minCgpa)))
          : null,
      experience: experience || "Fresher (0 yrs)",
      interview: {
        rounds: validRounds,
        mode: mode === "fixed" ? "fixed" : "dynamic"
      },
      atsCutoff:
        atsCutoff !== undefined && !Number.isNaN(Number(atsCutoff))
          ? Math.min(100, Math.max(0, Number(atsCutoff)))
          : 50,
      requireCamera: Boolean(requireCamera),
      status: "open"
    });

    await invalidateCachePattern("jobs_list:");

    return res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/jobs/:id/status (Recruiter Toggle Open/Closed)
router.patch("/:id/status", requireAuth, requireRole("recruiter"), async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, recruiter: req.user._id });
    if (!job) {
      return res.status(404).json({ error: "Job not found or access denied." });
    }

    const nextStatus =
      req.body?.status === "open" || req.body?.status === "closed"
        ? req.body.status
        : job.status === "open"
        ? "closed"
        : "open";

    job.status = nextStatus;
    await job.save();

    await invalidateCachePattern("jobs_list:");
    await invalidateCachePattern(`job_detail:${req.params.id}`);

    return res.json({ job });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/jobs/:id
router.delete("/:id", requireAuth, requireRole("recruiter"), async (req, res, next) => {
  try {
    const job = await Job.findOneAndDelete({ _id: req.params.id, recruiter: req.user._id });
    if (!job) {
      return res.status(404).json({ error: "Job not found or access denied." });
    }
    await Application.deleteMany({ job: job._id });

    await invalidateCachePattern("jobs_list:");
    await invalidateCachePattern(`job_detail:${req.params.id}`);

    return res.json({ message: "Job deleted." });
  } catch (err) {
    next(err);
  }
});

// POST /api/jobs/:id/apply (Candidate Resume Upload & ATS Eligibility Gating)
router.post(
  "/:id/apply",
  requireAuth,
  requireRole("candidate"),
  upload.single("file"),
  async (req, res, next) => {
    try {
      const job = await Job.findById(req.params.id);
      if (!job) {
        return res.status(404).json({ error: "Job listing not found." });
      }
      if (job.status !== "open") {
        return res.status(400).json({ error: "This job posting is currently closed." });
      }

      const existing = await Application.findOne({ job: job._id, candidate: req.user._id });
      if (existing) {
        return res.status(409).json({
          error: "You have already applied to this job listing.",
          application: existing
        });
      }

      if (!req.file?.buffer) {
        return res.status(400).json({ error: "Please upload your resume in PDF or DOCX format." });
      }

      const doc = await validateAndExtractDocument(req.file.buffer);
      const evaluation = await evaluateResumeAgainstJobWithLLM(doc.wrappedText, job);

      const candidateCgpa = evaluation.extracted.cgpa;
      const cgpaFailed =
        job.minCgpa !== null &&
        job.minCgpa !== undefined &&
        (candidateCgpa === null || candidateCgpa < job.minCgpa);
      const scoreFailed = evaluation.match.score < job.atsCutoff;

      const status = cgpaFailed || scoreFailed ? "resume_rejected" : "eligible";

      let feedback = evaluation.match.feedback;
      if (cgpaFailed) {
        feedback = `CGPA requirement not met (minimum ${job.minCgpa}, detected ${
          candidateCgpa ?? "none"
        }). ${feedback}`;
      } else if (scoreFailed) {
        feedback = `Match score ${evaluation.match.score}% is below the ${job.atsCutoff}% cutoff. ${feedback}`;
      }

      const application = await Application.create({
        job: job._id,
        candidate: req.user._id,
        extracted: evaluation.extracted,
        match: {
          ...evaluation.match,
          feedback
        },
        status
      });

      return res.status(201).json({ application });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ error: "Duplicate application blocked." });
      }
      next(err);
    }
  }
);

// GET /api/jobs/:id/applicants (Phase-II Recruiter Applicant Ranking Dashboard)
router.get("/:id/applicants", requireAuth, requireRole("recruiter"), async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, recruiter: req.user._id }).lean();
    if (!job) {
      return res.status(404).json({ error: "Job not found or access denied." });
    }

    const apps = await Application.find({ job: job._id })
      .populate("candidate", "name email")
      .populate("interviewRef", "status overallScore completedAt integrityEvents questions")
      .lean();

    const ranked = apps
      .map((app) => {
        const interview = app.interviewRef;
        const atsScore = app.match?.score || 0;
        const interviewScore = interview?.overallScore ?? null;
        const compositeRankScore =
          interviewScore !== null ? Math.round(atsScore * 0.35 + interviewScore * 0.65) : atsScore * 0.35;

        return {
          ...app,
          compositeRankScore,
          integritySummary: interview
            ? {
                totalEvents: interview.integrityEvents?.length || 0,
                tabSwitches:
                  interview.integrityEvents?.filter((e) => e.type === "tab_switch" || e.type === "window_blur")
                    .length || 0,
                gazeAlerts:
                  interview.integrityEvents?.filter((e) => e.type === "gaze_away" || e.type === "face_missing")
                    .length || 0
              }
            : null
        };
      })
      .sort((a, b) => b.compositeRankScore - a.compositeRankScore);

    return res.json({ job, applicants: ranked });
  } catch (err) {
    next(err);
  }
});

// GET /api/jobs/:id/applicants/export (Phase-II One-Click CSV Scorecard Export)
router.get(
  "/:id/applicants/export",
  requireAuth,
  requireRole("recruiter"),
  async (req, res, next) => {
    try {
      const job = await Job.findOne({ _id: req.params.id, recruiter: req.user._id }).lean();
      if (!job) {
        return res.status(404).json({ error: "Job not found or access denied." });
      }

      const apps = await Application.find({ job: job._id })
        .populate("candidate", "name email")
        .populate("interviewRef", "status overallScore integrityEvents")
        .lean();

      const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

      const header = [
        "Candidate Name",
        "Email",
        "ATS Status",
        "ATS Match %",
        "CGPA",
        "Matched Skills",
        "Missing Skills",
        "Interview Status",
        "Interview Score %",
        "Integrity Alerts"
      ].join(",");

      const rows = apps.map((app) => {
        const interview = app.interviewRef;
        return [
          escapeCsv(app.candidate?.name || "Unknown"),
          escapeCsv(app.candidate?.email || ""),
          escapeCsv(app.status),
          escapeCsv(app.match?.score ?? 0),
          escapeCsv(app.extracted?.cgpa ?? "N/A"),
          escapeCsv((app.match?.matchedSkills || []).join("; ")),
          escapeCsv((app.match?.missingSkills || []).join("; ")),
          escapeCsv(interview?.status || "not_started"),
          escapeCsv(interview?.overallScore ?? "N/A"),
          escapeCsv(interview?.integrityEvents?.length ?? 0)
        ].join(",");
      });

      const csv = [header, ...rows].join("\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="verity-${job.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-applicants.csv"`
      );
      return res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
