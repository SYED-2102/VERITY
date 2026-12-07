import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    password: {
      type: String,
      required: function () {
        return !this.googleId;
      }
    },
    googleId: {
      type: String,
      default: null,
      sparse: true
    },
    role: {
      type: String,
      enum: ["candidate", "recruiter"],
      required: true,
      default: "candidate"
    },
    // Phase-II Candidate Skill Profile
    skillsProfile: {
      skills: { type: [String], default: [] },
      cgpa: { type: Number, min: 0, max: 10, default: null },
      experienceYears: { type: Number, min: 0, default: 0 },
      bio: { type: String, default: "", maxlength: 1000 }
    }
  },
  { timestamps: true }
);

export const User = mongoose.model("User", userSchema);
