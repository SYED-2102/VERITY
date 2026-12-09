import express from "express";
import multer from "multer";
import { Interview } from "../models/Interview.js";
import { Application } from "../models/Application.js";
import { Job } from "../models/Job.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  FIXED_ROUND_COUNTS,
  DYNAMIC_BASELINE_COUNTS,
  DYNAMIC_MAX_COUNTS,
  evaluateDynamicExpansion,
  isQuestionUnique
} from "../utils/adaptive.js";
import {
  generateAllRoundsParallel,
  generateAdaptiveFollowupQuestion,
  gradeAnswerWithLLM,
  transcribeAudioWithGroqWhisper
} from "../services/llm.js";
import { gradeViaNlpMicroservice } from "../services/nlpClient.js";

const router = express.Router();
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

function sanitizeInterviewForClient(interviewObj) {
  const isCompleted = interviewObj.status === "completed";
  return {
    _id: interviewObj._id,
    candidate: interviewObj.candidate,
    job: interviewObj.job,
    application: interviewObj.application,
    role: interviewObj.role,
    experience: interviewObj.experience,
    topics: interviewObj.topics,
    mode: interviewObj.mode,
    config: interviewObj.config,
    status: interviewObj.status,
    overallScore: isCompleted ? interviewObj.overallScore : null,
    summaryFeedback: isCompleted ? interviewObj.summaryFeedback : "",
    integrityEvents: isCompleted ? (interviewObj.integrityEvents || []) : [],
    violations: isCompleted
      ? interviewObj.violations && interviewObj.violations.length > 0
        ? interviewObj.violations
        : (interviewObj.integrityEvents || []).map((e) => ({
            type: e.type,
            timestamp: e.timestamp,
            details: e.detail || ""
          }))
      : [],
    terminationReason: isCompleted ? interviewObj.terminationReason || "" : "",
    completedAt: interviewObj.completedAt,
    createdAt: interviewObj.createdAt,
    questions: (interviewObj.questions || []).map((q, idx) => ({
      index: idx,
      _id: q._id,
      text: q.text,
      topic: q.topic,
      round: q.round,
      difficulty: isCompleted ? q.difficulty : undefined,
      isAdaptiveProbe: q.isAdaptiveProbe,
      isCoding: Boolean(q.isCoding),
      starterCode: q.isCoding ? q.starterCode || "" : "",
      functionName: q.isCoding ? q.functionName || "" : "",
      testCases: q.isCoding ? q.testCases || [] : [],
      codeSubmission: isCompleted ? q.codeSubmission || "" : undefined,
      testPassSummary: isCompleted ? q.testPassSummary || "" : undefined,
      transcript: q.transcript,
      answeredAt: q.answeredAt,
      // Strict mid-interview state isolation: never leak rubric/scores/confusion until completed
      scores: isCompleted ? q.scores : undefined,
      analysis: isCompleted ? q.analysis : undefined
    }))
  };
}

function finalizeInterviewMetrics(interview) {
  const answered = interview.questions.filter((q) => q.answeredAt && q.scores?.correctness);
  if (answered.length === 0) {
    interview.overallScore = 0;
    interview.summaryFeedback = "Interview ended before any answers were submitted.";
  } else {
    const totalPct = answered.reduce((sum, q) => {
      const avg = (q.scores.correctness + q.scores.clarity + q.scores.depth) / 3;
      return sum + (avg / 5) * 100;
    }, 0);
    interview.overallScore = Math.round(totalPct / answered.length);

    const weakTopics = [
      ...new Set(
        answered
          .filter(
            (q) =>
              (q.scores.correctness + q.scores.clarity + q.scores.depth) / 3 < 3.0 ||
              q.analysis?.confusion !== "none"
          )
          .map((q) => q.topic)
      )
    ];

    interview.summaryFeedback =
      weakTopics.length > 0
        ? `Completed ${answered.length} questions with an overall score of ${interview.overallScore}%. Focus areas to strengthen: ${weakTopics.join(", ")}.`
        : `Strong performance across ${answered.length} questions with an overall score of ${interview.overallScore}%.`;
  }

  interview.status = "completed";
  interview.completedAt = new Date();
}

// POST /api/interviews (Create standalone OR application-linked adaptive interview)
router.post("/", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const { applicationId, role, experience, topics, rounds, mode } = req.body || {};

    let linkedApp = null;
    let resolvedRole = role;
    let resolvedExp = experience || "Fresher (0 yrs)";
    let resolvedTopics = Array.isArray(topics) ? topics : [];
    let resolvedRounds = Array.isArray(rounds) && rounds.length > 0 ? rounds : ["hr", "technical", "behavioral"];
    let resolvedMode = mode === "fixed" ? "fixed" : "dynamic";
    let resumeContext = "";
    let jobId = null;

    if (applicationId) {
      linkedApp = await Application.findOne({
        _id: applicationId,
        candidate: req.user._id
      }).populate("job");

      if (!linkedApp) {
        return res.status(404).json({ error: "Application not found." });
      }
      if (linkedApp.status !== "eligible") {
        return res.status(403).json({
          error: "Your resume did not meet the eligibility cutoff for this job."
        });
      }
      if (linkedApp.interviewRef) {
        const existingInterview = await Interview.findById(linkedApp.interviewRef).lean();
        if (existingInterview) {
          return res.json({ interview: sanitizeInterviewForClient(existingInterview) });
        }
      }

      const job = linkedApp.job;
      jobId = job._id;
      resolvedRole = job.title;
      resolvedExp = job.experience;
      resolvedTopics = job.skills?.length ? job.skills : linkedApp.extracted?.skills || [job.title];
      resolvedRounds = job.interview?.rounds?.length ? job.interview.rounds : ["hr", "technical", "behavioral"];
      resolvedMode = job.interview?.mode || "dynamic";
      resumeContext = [
        linkedApp.extracted?.summary || "",
        `Skills: ${(linkedApp.extracted?.skills || []).join(", ")}`
      ]
        .filter(Boolean)
        .join(" | ");
    } else {
      if (!resolvedRole || !String(resolvedRole).trim()) {
        return res.status(400).json({ error: "Target role is required." });
      }
      resolvedRounds = resolvedRounds.filter((r) => ["hr", "technical", "behavioral"].includes(r));
      if (resolvedRounds.length === 0) {
        return res.status(400).json({ error: "At least one valid round must be selected." });
      }
    }

    // Fetch last 10 interviews for candidate to extract last 40 questions per round for Jaccard deduplication
    const pastInterviews = await Interview.find({ candidate: req.user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("questions.text questions.round")
      .lean();

    const historyByRound = { hr: [], technical: [], behavioral: [] };
    for (const prev of pastInterviews) {
      for (const q of prev.questions || []) {
        if (historyByRound[q.round] && historyByRound[q.round].length < 40) {
          historyByRound[q.round].push(q.text);
        }
      }
    }

    const countsByRound =
      resolvedMode === "fixed" ? FIXED_ROUND_COUNTS : DYNAMIC_BASELINE_COUNTS;

    const generatedQuestions = await generateAllRoundsParallel(
      {
        role: String(resolvedRole).trim(),
        experience: resolvedExp,
        topics: resolvedTopics,
        rounds: resolvedRounds,
        countsByRound,
        resumeContext
      },
      historyByRound
    );

    const interview = await Interview.create({
      candidate: req.user._id,
      job: jobId,
      application: linkedApp?._id || null,
      role: String(resolvedRole).trim(),
      experience: resolvedExp,
      topics: resolvedTopics,
      mode: resolvedMode,
      config: {
        rounds: resolvedRounds,
        baselineCounts: countsByRound,
        maxCounts: resolvedMode === "fixed" ? FIXED_ROUND_COUNTS : DYNAMIC_MAX_COUNTS
      },
      status: "in_progress",
      resumeContext,
      questions: generatedQuestions
    });

    if (linkedApp) {
      linkedApp.interviewRef = interview._id;
      await linkedApp.save();
    }

    return res.status(201).json({ interview: sanitizeInterviewForClient(interview.toObject()) });
  } catch (err) {
    next(err);
  }
});

// GET /api/interviews (History)
router.get("/", requireAuth, async (req, res, next) => {
  try {
    let query = {};
    if (req.user.role === "candidate") {
      query = { candidate: req.user._id, hiddenForCandidate: false };
    } else {
      const myJobs = await Job.find({ recruiter: req.user._id }).select("_id");
      query = { job: { $in: myJobs.map((j) => j._id) } };
    }

    const interviews = await Interview.find(query)
      .populate("candidate", "name email")
      .populate("job", "title company requireCamera")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      interviews: interviews.map((iv) => sanitizeInterviewForClient(iv))
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/interviews/:id
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const interview = await Interview.findById(req.params.id)
      .populate("candidate", "name email")
      .populate("job", "title company recruiter requireCamera")
      .lean();

    if (!interview) {
      return res.status(404).json({ error: "Interview session not found." });
    }

    const isCandidateOwner =
      req.user.role === "candidate" &&
      interview.candidate?._id?.toString() === req.user._id.toString();
    const isJobRecruiter =
      req.user.role === "recruiter" &&
      interview.job?.recruiter?.toString() === req.user._id.toString();

    if (!isCandidateOwner && !isJobRecruiter) {
      return res.status(403).json({ error: "Access denied to this interview." });
    }

    return res.json({ interview: sanitizeInterviewForClient(interview) });
  } catch (err) {
    next(err);
  }
});

// POST /api/interviews/:id/transcribe (Phase-II Groq Whisper Audio Transcription)
router.post(
  "/:id/transcribe",
  requireAuth,
  requireRole("candidate"),
  audioUpload.single("audio"),
  async (req, res, next) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ error: "Audio recording buffer is required." });
      }
      const transcript = await transcribeAudioWithGroqWhisper(
        req.file.buffer,
        req.file.originalname || "answer.webm",
        req.file.mimetype || "audio/webm"
      );
      return res.json({ transcript });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/interviews/:id/answer
router.post("/:id/answer", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const { questionIndex, answerText, codeSubmission, testPassSummary } = req.body || {};
    const idx = Number(questionIndex);
    const cleanedAnswer = String(answerText || "").trim();
    const cleanedCode = String(codeSubmission || "").trim();
    const cleanedTestSummary = String(testPassSummary || "").trim();

    if (!Number.isInteger(idx) || idx < 0) {
      return res.status(400).json({ error: "Valid questionIndex is required." });
    }
    if (!cleanedAnswer && !cleanedCode) {
      return res.status(400).json({ error: "Answer text or code submission cannot be empty." });
    }

    const interview = await Interview.findOne({
      _id: req.params.id,
      candidate: req.user._id
    });

    if (!interview) {
      return res.status(404).json({ error: "Interview session not found." });
    }
    if (interview.status === "completed") {
      return res.status(400).json({ error: "Interview is already completed." });
    }
    if (idx >= interview.questions.length) {
      return res.status(400).json({ error: "Question index out of bounds." });
    }

    const currentQuestion = interview.questions[idx];
    if (currentQuestion.answeredAt) {
      return res.status(409).json({ error: "This question has already been answered." });
    }

    const gradingAnswerText = currentQuestion.isCoding
      ? [
          cleanedCode ? `JavaScript Code Submission:\n${cleanedCode}` : "",
          cleanedTestSummary ? `Automated Unit Test Result: ${cleanedTestSummary}` : "",
          cleanedAnswer ? `Candidate Explanation: ${cleanedAnswer}` : ""
        ]
          .filter(Boolean)
          .join("\n\n")
      : cleanedAnswer;

    // Primary LLM grading + optional decoupled Python FastAPI Elo & semantic similarity enrichment
    const currentTopicElo = interview.topicElo.get(currentQuestion.topic) ?? 1200;
    const questionElo = 1000 + (currentQuestion.difficulty || 2) * 100;

    const [llmResult, nlpResult] = await Promise.all([
      gradeAnswerWithLLM({
        questionText: currentQuestion.text,
        referenceRubric: currentQuestion.referenceRubric,
        candidateAnswer: gradingAnswerText,
        round: currentQuestion.round,
        topic: currentQuestion.topic
      }),
      gradeViaNlpMicroservice({
        questionText: currentQuestion.text,
        referenceRubric: currentQuestion.referenceRubric,
        candidateAnswer: gradingAnswerText,
        topicElo: currentTopicElo,
        questionElo
      })
    ]);

    currentQuestion.transcript = gradingAnswerText;
    if (currentQuestion.isCoding) {
      currentQuestion.codeSubmission = cleanedCode;
      currentQuestion.testPassSummary = cleanedTestSummary;
    }
    currentQuestion.scores = llmResult.scores;
    currentQuestion.analysis = {
      ...llmResult.analysis,
      semanticSimilarity: nlpResult?.semantic_similarity ?? null,
      eloAfter: nlpResult?.updated_topic_elo ?? null
    };
    currentQuestion.answeredAt = new Date();

    if (nlpResult?.updated_topic_elo) {
      interview.topicElo.set(currentQuestion.topic, nlpResult.updated_topic_elo);
    }

    // Dynamic Mode: check if the current round just finished its currently queued questions
    const roundName = currentQuestion.round;
    const roundQuestions = interview.questions.filter((q) => q.round === roundName);
    const allInRoundAnswered = roundQuestions.every((q) => Boolean(q.answeredAt));

    if (interview.mode === "dynamic" && allInRoundAnswered) {
      const maxLimit = interview.config?.maxCounts?.[roundName] || DYNAMIC_MAX_COUNTS[roundName] || 5;
      const decision = evaluateDynamicExpansion(roundQuestions, maxLimit);

      if (decision.expand) {
        const askedTexts = interview.questions.map((q) => q.text);
        const roundHistory = roundQuestions.map((q) => ({
          question: q.text,
          topic: q.topic,
          transcript: q.transcript,
          scores: q.scores,
          confusion: q.analysis?.confusion || "none"
        }));

        let probe = await generateAdaptiveFollowupQuestion({
          role: interview.role,
          round: roundName,
          experience: interview.experience,
          targetTopic: decision.targetTopic,
          difficulty: decision.nextDifficulty,
          mode: decision.mode,
          askedTexts,
          roundHistory
        });

        if (!isQuestionUnique(probe.text, askedTexts, 0.5)) {
          probe = await generateAdaptiveFollowupQuestion({
            role: interview.role,
            round: roundName,
            experience: interview.experience,
            targetTopic: `${decision.targetTopic} (practical scenario)`,
            difficulty: decision.nextDifficulty,
            mode: decision.mode,
            askedTexts,
            roundHistory
          });
        }

        // Insert adaptive probe immediately after the last question of this round
        let insertAt = idx + 1;
        while (
          insertAt < interview.questions.length &&
          interview.questions[insertAt].round === roundName
        ) {
          insertAt++;
        }
        interview.questions.splice(insertAt, 0, probe);
      }
    }

    const nextUnansweredIndex = interview.questions.findIndex((q) => !q.answeredAt);
    const isNowComplete = nextUnansweredIndex === -1;

    if (isNowComplete) {
      finalizeInterviewMetrics(interview);
    }

    await interview.save();

    return res.json({
      completed: isNowComplete,
      nextQuestionIndex: isNowComplete ? null : nextUnansweredIndex,
      totalQuestions: interview.questions.length,
      interview: sanitizeInterviewForClient(interview.toObject())
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/interviews/:id/integrity (Phase-II Client-Side Telemetry Ingestion)
router.post("/:id/integrity", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const { events } = req.body || {};
    if (!Array.isArray(events) || events.length === 0) {
      return res.status(400).json({ error: "events array is required." });
    }

    const allowed = new Set([
      "fullscreen_exit",
      "tab_switch",
      "window_blur",
      "camera_blur",
      "camera_blur_timeout",
      "face_missing",
      "face_missing_timeout",
      "multiple_faces",
      "camera_denied",
      "mic_denied",
      "gaze_away",
      "copy_paste_attempt",
      "viewport_leave",
      "mobile_device_blocked"
    ]);

    const validEvents = events.filter((e) => allowed.has(e?.type)).slice(0, 50);

    if (validEvents.length === 0) {
      return res.json({ recorded: 0 });
    }

    const cleanEvents = validEvents.map((e) => ({
      type: e.type,
      timestamp: e.timestamp ? new Date(e.timestamp) : new Date(),
      detail: String(e.details ?? e.detail ?? "").slice(0, 200)
    }));

    const cleanViolations = cleanEvents.map((e) => ({
      type: e.type,
      timestamp: e.timestamp,
      details: e.detail
    }));

    await Interview.updateOne(
      { _id: req.params.id, candidate: req.user._id, status: "in_progress" },
      {
        $push: {
          integrityEvents: { $each: cleanEvents },
          violations: { $each: cleanViolations }
        }
      }
    );

    return res.json({ recorded: cleanEvents.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/interviews/:id/complete (End Interview Confirmation Guard)
router.post("/:id/complete", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const interview = await Interview.findOne({
      _id: req.params.id,
      candidate: req.user._id
    });
    if (!interview) {
      return res.status(404).json({ error: "Interview session not found." });
    }
    if (interview.status !== "completed") {
      const { terminationReason } = req.body || {};
      if (typeof terminationReason === "string" && terminationReason.trim()) {
        interview.terminationReason = terminationReason.trim().slice(0, 120);
      }
      finalizeInterviewMetrics(interview);
      await interview.save();
    }
    return res.json({ interview: sanitizeInterviewForClient(interview.toObject()) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/interviews/:id/hide (Candidate Soft-Delete while preserving audit trail)
router.patch("/:id/hide", requireAuth, requireRole("candidate"), async (req, res, next) => {
  try {
    const interview = await Interview.findOneAndUpdate(
      { _id: req.params.id, candidate: req.user._id },
      { hiddenForCandidate: true },
      { new: true }
    );
    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }
    return res.json({ message: "Interview removed from your dashboard history." });
  } catch (err) {
    next(err);
  }
});

export default router;
