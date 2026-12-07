import mongoose from "mongoose";

const applicationSchema = new mongoose.Schema(
  {
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true
    },
    candidate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    extracted: {
      skills: { type: [String], default: [] },
      cgpa: { type: Number, default: null },
      email: { type: String, default: "" },
      phone: { type: String, default: "" },
      experienceYears: { type: Number, default: 0 },
      summary: { type: String, default: "" }
    },
    match: {
      score: { type: Number, min: 0, max: 100, default: 0 },
      matchedSkills: { type: [String], default: [] },
      missingSkills: { type: [String], default: [] },
      feedback: { type: String, default: "" },
      promptVersion: { type: String, default: "ats-v1.0" }
    },
    status: {
      type: String,
      enum: ["eligible", "resume_rejected"],
      required: true
    },
    interviewRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Interview",
      default: null
    }
  },
  { timestamps: true }
);

// Prevent duplicate applications from the same candidate to the same job
applicationSchema.index({ job: 1, candidate: 1 }, { unique: true });

export const Application = mongoose.model("Application", applicationSchema);
