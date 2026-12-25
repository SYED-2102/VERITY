import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import Brand from "./Brand.jsx";
import VoicePrint from "./VoicePrint.jsx";
import "./landing.css";

const guides = {
  candidate: [
    ["Pick a role", "Choose an open position and upload your résumé, or set up a practice interview with your own topics."],
    ["Talk through your thinking", "Answer out loud. In a dynamic interview, your answers can shape the follow-up questions."],
    ["Review your answers", "Open your scorecard to see what you explained well and where a more specific example would help."]
  ],
  recruiter: [
    ["Define the role", "Upload a job description or enter the details yourself. Choose the skills, screening threshold and interview rounds."],
    ["Choose the interview format", "Choose fixed rounds for consistency or dynamic rounds for follow-up questions. Decide whether the role requires a camera."],
    ["Compare applicants", "Review ranked applications, read the evidence behind each score and export the results as a CSV."]
  ]
};

const questions = [
  ["Can I practice without applying for a job?", "Yes. Sign in as a candidate, choose a target role and experience level, then add the topics you want to practice."],
  ["What do I need for an interview?", "Use a desktop or laptop browser that supports fullscreen. You’ll check your speakers and microphone before starting. Some roles also require a camera."],
  ["How do I apply for a role?", "Open a position in your candidate dashboard and upload your résumé as a PDF or DOCX up to 5 MB. If you meet the screening requirements, you can start the interview."],
  ["How are applications ranked?", "The recruiter’s ranking combines the résumé match (35%) and interview score (65%). The scorecard also shows feedback on individual answers."]
];

export default function Landing({ children }) {
  const [audience, setAudience] = useState("candidate");

  // Leave long-page scroll positions behind when entering a dashboard or policy page.
  useEffect(() => () => window.scrollTo(0, 0), []);

  return (
    <div className="landing" id="top">
      <header className="landing-bar landing-width">
        <a href="#top" aria-label="VeriSpoke home"><Brand /></a>
        <nav aria-label="About VeriSpoke">
          <a href="#guide" onClick={() => setAudience("candidate")}>For candidates</a>
          <a href="#guide" onClick={() => setAudience("recruiter")}>For recruiters</a>
          <a href="#faq">FAQ</a>
          <a href="#guide" className="mobile-link">Guide</a>
          <a href="#account" className="mobile-link">Account <ArrowDown size={14} /></a>
        </nav>
      </header>

      <main>
        <div className="landing-width intro">
          <div className="intro-layout">
            <div className="intro-story">
              <div className="kicker">Adaptive voice interviews</div>
              <h1>Every résumé<br />has a <em>voice.</em></h1>
              <p>Practice for your next role or find your next hire with AI interviews that adapt to each answer.</p>
              <VoicePrint />
            </div>
            <section id="account" aria-labelledby="account-title" tabIndex={-1}>
              {children}
            </section>
          </div>
          <div className="intro-base">
            <a href="#guide" className="guide-link"><ArrowDown size={16} /> How it works</a>
            <div className="legal-links">
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms of Service</Link>
            </div>
          </div>
        </div>

        <section id="guide" className="landing-width info-section">
          <div>
            <h2>How it works</h2>
            <div className="audience-choice" role="group" aria-label="Choose a guide">
              {Object.keys(guides).map((key) => (
                <button key={key} type="button" aria-pressed={audience === key} onClick={() => setAudience(key)}>
                  {key === "candidate" ? "For candidates" : "For recruiters"}
                </button>
              ))}
            </div>
          </div>
          <ol className="guide-steps" aria-live="polite">
            {guides[audience].map(([title, text], index) => (
              <li key={title}>
                <span>0{index + 1}</span>
                <div><h3>{title}</h3><p>{text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section id="faq" className="landing-width info-section">
          <h2>Common questions</h2>
          <div className="questions">
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}<Plus size={18} aria-hidden="true" /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-bar landing-width">
        <Brand />
        <a className="guide-link" href="#top">Back to top <ArrowUp size={16} /></a>
      </footer>
    </div>
  );
}
