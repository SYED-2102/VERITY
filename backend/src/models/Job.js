import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    recruiter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    company: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    location: {
      type: String,
      default: "Remote",
      trim: true
    },
    jobType: {
      type: String,
      enum: ["Full-time", "Part-time", "Internship", "Contract"],
      default: "Full-time"
    },
    description: {
      type: String,
      required: true,
      maxlength: 15000
    },
    skills: {
      type: [String],
      default: []
    },
    minCgpa: {
      type: Number,
      min: 0,
      max: 10,
      default: null
    },
    experience: {
      type: String,
      enum: ["Fresher (0 yrs)", "1-3 yrs", "3-5 yrs", "5+ yrs"],
      default: "Fresher (0 yrs)"
    },
    interview: {
      rounds: {
        type: [String],
        enum: ["hr", "technical", "behavioral"],
        default: ["hr", "technical", "behavioral"]
      },
      mode: {
        type: String,
        enum: ["fixed", "dynamic"],
        default: "dynamic"
      }
    },
    atsCutoff: {
      type: Number,
      min: 0,
      max: 100,
      default: 50
    },
    requireCamera: {
      type: Boolean,
      default: false
    },
    status: {
      type: String,
      enum: ["open", "closed"],
      default: "open",
      index: true
    }
  },
  { timestamps: true }
);

export const Job = mongoose.model("Job", jobSchema);
