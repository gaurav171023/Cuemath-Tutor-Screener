import { useState, useEffect, useRef } from "react";
import "./App.css";
import { useVocalAnalysis } from "./useVocalAnalysis";

const BACKEND = "https://cuemath-tutor-screener-backend.onrender.com";

const speak = (text, onEnd) => {
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.92;
  utter.pitch = 1;
  utter.volume = 1;
  const voices = window.speechSynthesis.getVoices();
  const preferred = voices.find(
    (v) =>
      v.name.includes("Google UK English Female") ||
      v.name.includes("Google US English") ||
      v.name.includes("Female")
  );
  if (preferred) utter.voice = preferred;
  if (onEnd) utter.onend = onEnd;
  window.speechSynthesis.speak(utter);
};

const stopSpeaking = () => window.speechSynthesis.cancel();

export default function App() {
  const [screen, setScreen] = useState("name-entry");
  const [candidateName, setCandidateName] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [assessment, setAssessment] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [statusText, setStatusText] = useState("");
  const [useTextInput, setUseTextInput] = useState(false);
  const [textAnswer, setTextAnswer] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackText, setFeedbackText] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [listeningTimeout, setListeningTimeout] = useState(null);
  const [recruiterPassword, setRecruiterPassword] = useState("");
  const [recruiterResults, setRecruiterResults] = useState([]);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);
  const { metrics, startVocalAnalysis, stopVocalAnalysis } = useVocalAnalysis();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () =>
      window.speechSynthesis.getVoices();
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const isBrave = navigator.brave !== undefined;
    if (!SpeechRecognition || isBrave) {
      setUseTextInput(true);
    }
  }, []);

  const startListening = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const isBrave = navigator.brave !== undefined;
    if (!SpeechRecognition || isBrave) {
      setUseTextInput(true);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      setIsListening(true);
      setStatusText("Listening... speak now");
      setTranscript("");
      startVocalAnalysis(); // Start analyzing vocal metrics
    };

    recognition.onresult = (e) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      setTranscript(final || interim);
    };

    recognition.onend = () => {
      setIsListening(false);
      setStatusText("");
      if (listeningTimeout) clearTimeout(listeningTimeout);
      stopVocalAnalysis(); // Stop and collect metrics
      recognitionRef.current = null;
    };

    recognition.onerror = (e) => {
      setIsListening(false);
      setStatusText("Mic error: " + e.error);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
    
    // Set 15-second timeout for no speech detected
    const timeout = setTimeout(() => {
      if (recognitionRef.current && !transcript) {
        recognitionRef.current.stop();
        setIsListening(false);
        setStatusText("No speech detected. Please try again.");
      }
    }, 15000);
    setListeningTimeout(timeout);
  };

  const stopListening = () => {
    if (recognitionRef.current) recognitionRef.current.stop();
  };

  const sendAnswer = async () => {
    const answer = useTextInput ? textAnswer.trim() : transcript.trim();
    if (!answer || loading) return;
    
    // EDGE CASE: Validate minimum word count (at least 2 words for non-trivial response)
    const wordCount = answer.split(/\s+/).filter(w => w.length > 0).length;
    if (wordCount < 2) {
      if (retryCount < 2) {
        setStatusText(`Please share more detail (${retryCount + 1}/2 retries)`);
        setRetryCount(retryCount + 1);
        if (!useTextInput) {
          setTranscript("");
          setTimeout(() => startListening(), 800);
        } else {
          setTextAnswer("");
        }
        return;
      } else {
        alert("Please provide more detailed responses for a fair assessment.");
        setRetryCount(0);
      }
    }
    
    stopSpeaking();
    setRetryCount(0);

    const userMessage = { role: "user", text: answer };
    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    setTranscript("");
    setTextAnswer("");
    setLoading(true);
    setStatusText("Thinking...");

    try {
      const res = await fetch(`${BACKEND}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          history: newHistory,
          candidateName,
          metrics: {
            energy: metrics.energy,
            hesitationCount: metrics.hesitationCount,
            confidenceLevel: metrics.confidenceLevel,
          }
        }),
      });

      const data = await res.json();

      if (data.type === "assessment") {
        setAssessment(data.data);
        setIsSpeaking(true);
        setStatusText("Interview complete!");
        speak("Thank you so much for your time. Your assessment is now ready.", () => {
          setIsSpeaking(false);
          setScreen("result");
        });
      } else {
        const aiMessage = { role: "ai", text: data.text };
        setMessages([...newHistory, aiMessage]);
        setLoading(false);
        setIsSpeaking(true);
        setStatusText("Interviewer is speaking...");
        speak(data.text, () => {
          setIsSpeaking(false);
          setStatusText("");
          setTimeout(() => startListening(), 600);
        });
      }
    } catch {
      setStatusText("Connection error. Please try again.");
      setLoading(false);
    }
  };

  const startInterview = async () => {
    setScreen("interview");
    setLoading(true);
    setStatusText("Connecting...");

    try {
      const res = await fetch(`${BACKEND}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateName }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }
      const data = await res.json();
      setMessages([{ role: "ai", text: data.text }]);
      setLoading(false);
      setIsSpeaking(true);
      setStatusText("Interviewer is speaking...");
      speak(data.text, () => {
        setIsSpeaking(false);
        setStatusText("");
        setTimeout(() => startListening(), 600);
      });
    } catch (err) {
      console.error("Connection error:", err);
      alert(`Failed to connect: ${err.message}. Make sure backend is running at ${BACKEND}`);
      setLoading(false);
      setScreen("name-entry");
    }
  };

  // ── NAME ENTRY ──────────────────────────────────
  if (screen === "name-entry") {
    return (
      <div className="center-screen">
        <div className="welcome-card name-entry-card">
          <div className="logo">👋</div>
          <h1>Welcome to Cuemath</h1>
          <p>Let's get to know you! Please enter your name to begin.</p>
          
          <div className="name-input-wrapper">
            <input
              type="text"
              className="name-input"
              placeholder="Your full name"
              value={candidateName}
              onChange={(e) => setCandidateName(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === "Enter" && candidateName.trim()) {
                  setScreen("welcome");
                }
              }}
            />
          </div>
          
          <button
            className="btn-primary"
            onClick={() => {
              if (candidateName.trim()) {
                setScreen("welcome");
              } else {
                alert("Please enter your name to continue.");
              }
            }}
            disabled={!candidateName.trim()}
          >
            Continue
          </button>
          <button
            className="btn-recruiter-login"
            onClick={() => setScreen("recruiter-login")}
          >
            Recruiter Login →
          </button>
        </div>
      </div>
    );
  }

  // ── WELCOME ──────────────────────────────────────
  if (screen === "welcome") {
    return (
      <div className="center-screen">
        <div className="welcome-card">
          <div className="logo">🎓</div>
          <h1>Cuemath Tutor Screener</h1>
          <p>
            Hi <strong>{candidateName}</strong>! This is a short AI-powered{" "}
            <strong>voice interview</strong> to assess your communication style and teaching approach.
          </p>
          <ul>
            <li>🎤 Speak your answers out loud</li>
            <li>📝 6 questions total</li>
            <li>⏱ Takes about 8–10 minutes</li>
            <li>💬 Be natural and honest</li>
          </ul>
         <div className="tip">
⚠️ This interview works best on <strong>Chrome or Edge</strong>. Brave, Firefox, and Safari are not supported for voice.
  {!navigator.userAgent.includes("Chrome") && (
    <div style={{ marginTop: "8px" }}>
      Looks like you're not on Chrome.{" "}
      <span
        style={{ textDecoration: "underline", cursor: "pointer", fontWeight: "bold" }}
        onClick={() => {
          navigator.clipboard.writeText(window.location.href);
          alert("Link copied! Paste it in Chrome to continue.");
        }}
      >
        Click to copy this link
      </span>{" "}
      and open it in Chrome.
    </div>
  )}
</div>
          <button className="btn-primary" onClick={startInterview}>
            🎤 Start Voice Interview
          </button>
        </div>
      </div>
    );
  }

  // ── RESULT ───────────────────────────────────────
  if (screen === "result" && assessment) {
    const dimensions = [
      { key: "clarity", label: "Communication Clarity" },
      { key: "warmth", label: "Warmth & Empathy" },
      { key: "simplicity", label: "Ability to Simplify" },
      { key: "patience", label: "Patience" },
      { key: "fluency", label: "English Fluency" },
    ];
    
    const additionalMetrics = [
      { key: "coachability", label: "Coachability", value: assessment.coachability },
    ];
    
    const total = Object.values(assessment.scores).reduce((a, b) => a + b, 0);
    const avg = (total / 5).toFixed(1);
    const selected = assessment.verdict === "Selected";
    const vocalMetrics = assessment.vocal_metrics || {};

    return (
      <div className="result-screen">
        <div className="result-card">
          <h1>Interview Complete 🎉</h1>
          <div className={`verdict ${selected ? "pass" : "fail"}`}>
            {selected ? "✅ Recommended for Next Round" : "⚠️ Needs More Training"}
          </div>
          <p className="summary">{assessment.summary}</p>

          <h2>Dimension Scores</h2>
          <div className="scores">
            {dimensions.map((d) => (
              <div key={d.key} className="score-row">
                <div className="score-label">{d.label}</div>
                <div className="score-bar">
                  <div
                    className="score-fill"
                    style={{
                      width: `${(assessment.scores[d.key] / 5) * 100}%`,
                    }}
                  />
                </div>
                <div className="score-num">{assessment.scores[d.key]}/5</div>
              </div>
            ))}
          </div>
          
          {/* Additional Metrics */}
          {additionalMetrics.map((m) => (
            m.value !== undefined && (
              <div key={m.key} className="score-row" style={{ marginTop: "12px" }}>
                <div className="score-label">{m.label}</div>
                <div className="score-bar">
                  <div
                    className="score-fill coachability-fill"
                    style={{
                      width: `${(m.value / 5) * 100}%`,
                    }}
                  />
                </div>
                <div className="score-num">{m.value}/5</div>
              </div>
            )
          ))}
          
          <div className="avg-score">Overall: {avg} / 5</div>

          {/* Vocal Metrics */}
          {vocalMetrics.energy && (
            <div className="vocal-metrics">
              <h3>Vocal Analysis</h3>
              <div className="metrics-grid">
                <div className="metric-card">
                  <div className="metric-label">Energy Level</div>
                  <div className="metric-value">{vocalMetrics.energy}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Hesitations</div>
                  <div className="metric-value">{vocalMetrics.hesitationCount}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Confidence</div>
                  <div className="metric-value">{vocalMetrics.confidenceLevel}/5</div>
                </div>
              </div>
            </div>
          )}
          
          {/* Tone Sentiment Analysis */}
          {assessment.tone_sentiment && (
            <div className="tone-sentiment">
              <h3>Tone & Sentiment Analysis</h3>
              <div className="tone-main">
                <div className="tone-score">
                  <div className="tone-label">Overall Sentiment</div>
                  <div className="tone-value">{(assessment.tone_sentiment.overall_score * 100).toFixed(0)}%</div>
                  <div className="tone-label-desc">{assessment.tone_sentiment.label}</div>
                </div>
                <div className="tone-details">
                  <div className="tone-stat">
                    <span className="stat-icon">😊</span>
                    <span className="stat-label">Positive Words</span>
                    <span className="stat-num">{assessment.tone_sentiment.positive_word_count}</span>
                  </div>
                  <div className="tone-stat">
                    <span className="stat-icon">😟</span>
                    <span className="stat-label">Negative Words</span>
                    <span className="stat-num">{assessment.tone_sentiment.negative_word_count}</span>
                  </div>
                </div>
              </div>
              
              {assessment.tone_sentiment.top_positive_words.length > 0 && (
                <div className="tone-words">
                  <div className="words-label">Top Positive Words</div>
                  <div className="words-list">
                    {assessment.tone_sentiment.top_positive_words.map((word, idx) => (
                      <span key={idx} className="word-tag positive-tag">{word}</span>
                    ))}
                  </div>
                </div>
              )}
              
              {assessment.tone_sentiment.top_negative_words.length > 0 && (
                <div className="tone-words">
                  <div className="words-label">Top Negative Words</div>
                  <div className="words-list">
                    {assessment.tone_sentiment.top_negative_words.map((word, idx) => (
                      <span key={idx} className="word-tag negative-tag">{word}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <h2>Evidence Quotes</h2>
          <div className="quotes">
            {dimensions.map((d) => (
              <div key={d.key} className={`quote-item ${d.key === "warmth" ? "warmth-highlight" : ""}`}>
                <span className="quote-label">{d.label}:</span>
                <span className="quote-text">"{assessment.quotes[d.key]}"</span>
              </div>
            ))}
          </div>
          
          {/* Math Accuracy Check */}
          {assessment.math_errors && (
            <div className="math-accuracy">
              <h3>Math Accuracy</h3>
              <div className={`accuracy-badge ${assessment.accuracy_check ? "verified" : "error"}`}>
                {assessment.accuracy_check ? "✓ Mathematically Accurate" : "⚠ Math Errors Found"}
              </div>
              {assessment.math_errors && (
                <p className="error-detail">{assessment.math_errors}</p>
              )}
            </div>
          )}

          {/* FEEDBACK SECTION */}
          {!showFeedback ? (
            <div className="feedback-prompt">
              <p>✨ Help us improve your experience!</p>
              <button
                className="btn-feedback-open"
                onClick={() => setShowFeedback(true)}
              >
                Share Feedback
              </button>
            </div>
          ) : (
            <div className="feedback-form">
              <h3>We'd love to hear from you!</h3>
              <p className="feedback-subtitle">
                Your feedback helps us create a better experience for all candidates.
              </p>
              
              <div className="feedback-rating">
                <label>How was your interview experience?</label>
                <div className="star-rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      className={`star ${feedbackRating >= star ? "filled" : ""}`}
                      onClick={() => setFeedbackRating(star)}
                    >
                      ⭐
                    </button>
                  ))}
                </div>
              </div>

              <div className="feedback-textarea-wrapper">
                <label>Additional comments (optional)</label>
                <textarea
                  className="feedback-textarea"
                  placeholder="Tell us what went well or what we could improve..."
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  maxLength={500}
                />
                <div className="char-count">{feedbackText.length}/500</div>
              </div>

              <div className="feedback-actions">
                <button
                  className="btn-submit-feedback"
                  onClick={() => {
                    console.log({ rating: feedbackRating, feedback: feedbackText });
                    alert("Thank you for your feedback! 🙏");
                    setShowFeedback(false);
                    setFeedbackText("");
                    setFeedbackRating(5);
                  }}
                >
                  Submit Feedback
                </button>
                <button
                  className="btn-skip-feedback"
                  onClick={() => setShowFeedback(false)}
                >
                  Skip
                </button>
              </div>
            </div>
          )}

          <button
            className="btn-secondary"
            onClick={() => {
              stopSpeaking();
              setScreen("name-entry");
              setCandidateName("");
              setMessages([]);
              setAssessment(null);
              setTranscript("");
              setShowFeedback(false);
              setFeedbackText("");
            }}
          >
            Start New Interview
          </button>
        </div>
      </div>
    );
  }

  // ── RECRUITER LOGIN ──────────────────────────────
  if (screen === "recruiter-login") {
    const handleRecruiterLogin = async () => {
      if (recruiterPassword === "cuemath123") {
        try {
          const response = await fetch(`${BACKEND}/results`);
          const data = await response.json();
          setRecruiterResults(data.data || []);
          setScreen("recruiter-results");
        } catch (error) {
          alert("Failed to fetch results. Make sure backend is running.");
        }
      } else {
        alert("Incorrect password. Please try again.");
      }
      setRecruiterPassword("");
    };

    return (
      <div className="center-screen">
        <div className="welcome-card recruiter-card">
          <div className="logo">🔐</div>
          <h1>Recruiter Portal</h1>
          <p>Enter your password to access candidate results.</p>
          
          <div className="name-input-wrapper">
            <input
              type="password"
              className="name-input"
              placeholder="Password"
              value={recruiterPassword}
              onChange={(e) => setRecruiterPassword(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === "Enter") {
                  handleRecruiterLogin();
                }
              }}
            />
          </div>
          
          <button
            className="btn-primary"
            onClick={handleRecruiterLogin}
            disabled={!recruiterPassword.trim()}
          >
            Login
          </button>
          
          <button
            className="btn-back"
            onClick={() => {
              setScreen("name-entry");
              setRecruiterPassword("");
            }}
          >
            ← Back
          </button>
        </div>
      </div>
    );
  }

  // ── RECRUITER RESULTS ────────────────────────────
  if (screen === "recruiter-results") {
    return (
      <>
        <div className="center-screen recruiter-results-screen">
          <div className="recruiter-header">
            <h1>📊 Candidate Assessment Results</h1>
            <p>{recruiterResults.length} candidates interviewed</p>
          </div>

          <div className="results-table-wrapper">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Date</th>
                  <th>Clarity</th>
                  <th>Warmth</th>
                  <th>Simplicity</th>
                  <th>Patience</th>
                  <th>Fluency</th>
                  <th>Sentiment</th>
                  <th>Confidence</th>
                  <th>Verdict</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {recruiterResults.length === 0 ? (
                  <tr>
                    <td colSpan="11" className="empty-message">
                      No candidates assessed yet.
                    </td>
                  </tr>
                ) : (
                  recruiterResults.map((result, idx) => (
                    <tr key={idx}>
                      <td className="name-cell">{result.candidateName}</td>
                      <td className="date-cell">
                        {new Date(result.timestamp).toLocaleDateString()} {new Date(result.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="score-cell">{result.scores?.clarity ?? 0}</td>
                      <td className="score-cell">{result.scores?.warmth ?? 0}</td>
                      <td className="score-cell">{result.scores?.simplicity ?? 0}</td>
                      <td className="score-cell">{result.scores?.patience ?? 0}</td>
                      <td className="score-cell">{result.scores?.fluency ?? 0}</td>
                      <td className="sentiment-cell">
                        {((result.sentimentScore || 0) * 100).toFixed(0)}%
                      </td>
                      <td className="confidence-cell">{result.vocalConfidence || 0}/5</td>
                      <td className="verdict-cell">
                        <span
                          className={`verdict-badge ${
                            result.verdict === "Selected" ? "verdict-selected" : "verdict-training"
                          }`}
                        >
                          {result.verdict}
                        </span>
                      </td>
                      <td className="report-cell">
                        <button
                          className="btn-view-report"
                          onClick={() => setSelectedCandidate(result)}
                        >
                          View Report
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <button
            className="btn-back recruiter-back"
            onClick={() => {
              setScreen("name-entry");
              setRecruiterResults([]);
              setSelectedCandidate(null);
            }}
          >
            ← Back to Login
          </button>
        </div>

        {selectedCandidate && (
          <div className="modal-overlay">
            <div className="modal-content">
              <button
                className="modal-close"
                onClick={() => setSelectedCandidate(null)}
              >
                ✕
              </button>

              <div className="modal-header">
                <h2>{selectedCandidate.candidateName}</h2>
                <p className="modal-date">
                  {new Date(selectedCandidate.timestamp).toLocaleDateString()} {new Date(selectedCandidate.timestamp).toLocaleTimeString()}
                </p>
                <span
                  className={`verdict-badge ${
                    selectedCandidate.verdict === "Selected" ? "verdict-selected" : "verdict-training"
                  }`}
                >
                  {selectedCandidate.verdict === "Selected" ? "Selected" : "Not Selected"}
                </span>
              </div>

              <div className="modal-section">
                <h3>Summary</h3>
                <p className="modal-summary">{selectedCandidate.summary || "No summary available."}</p>
              </div>

              <div className="modal-section">
                <h3>Assessment Scores</h3>
                <div className="score-bars">
                  {["clarity", "warmth", "simplicity", "patience", "fluency"].map((dimension) => {
                    const value = selectedCandidate.scores?.[dimension] ?? 0;
                    return (
                      <div key={dimension} className="score-bar-row">
                        <span className="score-label">{dimension.charAt(0).toUpperCase() + dimension.slice(1)}</span>
                        <div className="score-bar-container">
                          <div
                            className="score-bar-fill"
                            style={{ width: `${(value / 5) * 100}%` }}
                          />
                        </div>
                        <span className="score-value">{value}/5</span>
                      </div>
                    );
                  })}
                  <div className="score-bar-row">
                    <span className="score-label">Coachability</span>
                    <div className="score-bar-container">
                      <div
                        className="score-bar-fill"
                        style={{ width: `${((selectedCandidate.coachability ?? 0) / 5) * 100}%` }}
                      />
                    </div>
                    <span className="score-value">{selectedCandidate.coachability ?? 0}/5</span>
                  </div>
                </div>
              </div>

              <div className="modal-section">
                <h3>Vocal Metrics</h3>
                <div className="metrics-grid">
                  <div className="metric-item">
                    <span className="metric-label">Energy</span>
                    <span className="metric-value">{selectedCandidate.vocalMetrics?.energy || "low"}</span>
                  </div>
                  <div className="metric-item">
                    <span className="metric-label">Hesitation Count</span>
                    <span className="metric-value">{selectedCandidate.vocalMetrics?.hesitationCount ?? 0}</span>
                  </div>
                  <div className="metric-item">
                    <span className="metric-label">Confidence</span>
                    <span className="metric-value">{selectedCandidate.vocalMetrics?.confidenceLevel ?? selectedCandidate.vocalConfidence ?? 0}/5</span>
                  </div>
                </div>
              </div>

              <div className="modal-section">
                <h3>Sentiment Score</h3>
                <div className="sentiment-display">
                  <span className="sentiment-percentage">{((selectedCandidate.sentimentScore || 0) * 100).toFixed(0)}%</span>
                </div>
              </div>

              <div className="modal-section">
                <h3>Evidence Quotes</h3>
                <div className="quotes-grid">
                  {["clarity", "warmth", "simplicity", "patience", "fluency"].map((dimension) => (
                    <div key={dimension} className="quote-box">
                      <h4>{dimension.charAt(0).toUpperCase() + dimension.slice(1)}</h4>
                      <p className="quote-text">"{selectedCandidate.quotes?.[dimension] || "No quote captured."}"</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="modal-section">
                <h3>Math Accuracy Notes</h3>
                <p className="modal-summary">{selectedCandidate.mathErrors || "No math errors noted."}</p>
                <p className="modal-summary">
                  Accuracy Check: <strong>{selectedCandidate.accuracyCheck ? "Passed" : "Needs Review"}</strong>
                </p>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // ── INTERVIEW ────────────────────────────────────
  return (
    <div className="chat-screen">
      <div className="chat-header">
        <span>🎓</span>
        <span>Cuemath Interview - {candidateName}</span>
        {isSpeaking && (
          <span className="speaking-badge">🔊 Speaking...</span>
        )}
        {isListening && (
          <span className="speaking-badge listening-badge">🎤 Listening...</span>
        )}
      </div>

      <div className="chat-messages">
        {messages.map((msg, i) => (
          <div key={i} className={`bubble ${msg.role}`}>
            <div className="bubble-label">
              {msg.role === "ai" ? "🎓 Interviewer" : "🧑 You"}
            </div>
            <div className="bubble-text">{msg.text}</div>
          </div>
        ))}
        {loading && (
          <div className="bubble ai">
            <div className="bubble-label">🎓 Interviewer</div>
            <div className="bubble-text typing">Thinking...</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Voice/Text Panel */}
      <div className="voice-area">
        {statusText && <div className="status-text">{statusText}</div>}

        {/* SPEECH MODE */}
        {!useTextInput && (
          <>
            {transcript && (
              <div className="transcript-preview">
                🗣 "{transcript}"
              </div>
            )}

            <div className="voice-controls">
              {/* Idle — ready to record */}
              {!isListening && !isSpeaking && !loading && !transcript && (
                <button className="btn-mic" onClick={startListening}>
                  🎤 Tap to Speak
                </button>
              )}

              {/* Recording */}
              {isListening && (
                <button className="btn-mic listening" onClick={stopListening}>
                  ⏹ Stop Recording
                </button>
              )}

              {/* Got transcript, not listening */}
              {transcript && !isListening && (
                <div className="transcript-actions">
                  <button className="btn-send-voice" onClick={sendAnswer}>
                    Send Answer ➤
                  </button>
                  <button className="btn-redo" onClick={() => {
                    setTranscript("");
                    setTimeout(() => startListening(), 300);
                  }}>
                    🔄 Redo
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* TEXT MODE (fallback for non-Chrome browsers) */}
        {useTextInput && (
          <div className="text-input-area">
            <textarea
              className="text-answer-input"
              placeholder="Type your answer here..."
              value={textAnswer}
              onChange={(e) => setTextAnswer(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === "Enter" && e.ctrlKey) {
                  sendAnswer();
                }
              }}
              disabled={loading || isSpeaking}
            />
            <button
              className="btn-send-voice"
              onClick={sendAnswer}
              disabled={!textAnswer.trim() || loading || isSpeaking}
            >
              Send Answer ➤
            </button>
            <div className="text-mode-hint">💡 Using text mode (your browser does not support voice)</div>
          </div>
        )}
      </div>
    </div>
  );
}