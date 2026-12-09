import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    topic: { type: String, default: "General" },
    round: {
      type: String,
      enum: ["hr", "technical", "behavioral"],
      required: true
    },
    difficulty: {
      type: Number,
      min: 1,
      max: 5,
      default: 2
    },
    referenceRubric: {
      type: String,
      default: ""
    },
    isAdaptiveProbe: {
      type: Boolean,
      default: false
    },
    isCoding: {
      type: Boolean,
      default: false
    },
    starterCode: {
      type: String,
      default: ""
    },
    functionName: {
      type: String,
      default: ""
    },
    testCases: {
      type: [
        new mongoose.Schema(
          {
            args: { type: [mongoose.Schema.Types.Mixed], default: [] },
            expected: { type: mongoose.Schema.Types.Mixed, default: null },
            description: { type: String, default: "" }
          },
          { _id: false }
        )
      ],
      default: []
    },
    codeSubmission: {
      type: String,
      default: ""
    },
    testPassSummary: {
      type: String,
      default: ""
    },
    transcript: {
      type: String,
      default: ""
    },
    scores: {
      correctness: { type: Number, min: 0, max: 5, default: null },
      clarity: { type: Number, min: 0, max: 5, default: null },
      depth: { type: Number, min: 0, max: 5, default: null }
    },
    analysis: {
      confidence: { type: Number, min: 1, max: 5, default: null },
      confusion: {
        type: String,
        enum: ["none", "mild", "high"],
        default: "none"
      },
      fillerCount: { type: Number, default: 0 },
      wordCount: { type: Number, default: 0 },
      feedback: { type: String, default: "" },
      evidenceNote: { type: String, default: "" },
      semanticSimilarity: { type: Number, default: null },
      eloAfter: { type: Number, default: null }
    },
    answeredAt: {
      type: Date,
      default: null
    }
  },
  { _id: true }
);

const VIOLATION_TYPES = [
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
];

const integrityEventSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: VIOLATION_TYPES,
      required: true
    },
    timestamp: { type: Date, default: Date.now },
    detail: { type: String, default: "" }
  },
  { _id: false }
);

const violationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: VIOLATION_TYPES,
      required: true
    },
    timestamp: { type: Date, default: Date.now },
    details: { type: String, default: "" }
  },
  { _id: false }
);

const interviewSchema = new mongoose.Schema(
  {
    candidate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      default: null,
      index: true
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      default: null
    },
    role: {
      type: String,
      required: true,
      trim: true
    },
    experience: {
      type: String,
      default: "Fresher (0 yrs)"
    },
    topics: {
      type: [String],
      default: []
    },
    mode: {
      type: String,
      enum: ["fixed", "dynamic"],
      default: "dynamic"
    },
    config: {
      rounds: {
        type: [String],
        enum: ["hr", "technical", "behavioral"],
        default: ["hr", "technical", "behavioral"]
      },
      baselineCounts: {
        hr: { type: Number, default: 2 },
        technical: { type: Number, default: 5 },
        behavioral: { type: Number, default: 2 }
      },
      maxCounts: {
        hr: { type: Number, default: 5 },
        technical: { type: Number, default: 12 },
        behavioral: { type: Number, default: 5 }
      }
    },
    status: {
      type: String,
      enum: ["created", "in_progress", "completed"],
      default: "in_progress"
    },
    hiddenForCandidate: {
      type: Boolean,
      default: false
    },
    resumeContext: {
      type: String,
      default: ""
    },
    questions: {
      type: [questionSchema],
      default: []
    },
    topicElo: {
      type: Map,
      of: Number,
      default: {}
    },
    // Phase-II Integrity & Proctoring Telemetry
    integrityEvents: {
      type: [integrityEventSchema],
      default: []
    },
    violations: {
      type: [violationSchema],
      default: []
    },
    terminationReason: {
      type: String,
      default: ""
    },
    overallScore: {
      type: Number,
      default: null
    },
    summaryFeedback: {
      type: String,
      default: ""
    },
    completedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

export const Interview = mongoose.model("Interview", interviewSchema);
