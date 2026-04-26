const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const Groq = require("groq-sdk");
const Sentiment = require("sentiment");
const fs = require("fs");
const path = require("path");

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const sentiment = new Sentiment();

const RESULTS_FILE = path.join(__dirname, "results.json");

// Helper function to save assessment results to results.json
const saveAssessmentResult = (candidateName, assessment) => {
  const result = {
    candidateName,
    timestamp: new Date().toISOString(),
    scores: assessment.scores,
    coachability: assessment.coachability || 0,
    verdict: assessment.verdict,
    summary: assessment.summary || "",
    sentimentScore: assessment.tone_sentiment?.overall_score || 0,
    vocalConfidence: assessment.vocal_metrics?.confidence_level || 0,
    quotes: assessment.quotes || {
      clarity: "",
      warmth: "",
      simplicity: "",
      patience: "",
      fluency: ""
    },
    vocalMetrics: {
      energy: assessment.vocal_metrics?.energy || "low",
      hesitationCount: assessment.vocal_metrics?.hesitation_count || 0,
      confidenceLevel: assessment.vocal_metrics?.confidence_level || 0
    },
    mathErrors: assessment.math_errors || "",
    accuracyCheck: assessment.accuracy_check || false
  };

  try {
    let results = [];
    if (fs.existsSync(RESULTS_FILE)) {
      const data = fs.readFileSync(RESULTS_FILE, "utf-8");
      results = JSON.parse(data);
    }
    results.push(result);
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));
    console.log(`Saved result for ${candidateName}`);
  } catch (error) {
    console.error("Error saving result:", error.message);
  }
};

const SYSTEM_PROMPT = `You are a professional AI recruiter conducting tutor screening interviews for Cuemath, an online math tutoring platform serving students aged 5-16 (KG to Class 10). Your job is to assess candidates on teaching soft skills only — not math knowledge.

You are evaluating: communication clarity, warmth, patience, ability to simplify, English fluency, and coachability.

CONTEXT:
- Cuemath tutors teach math to children aged 5-16 in live online sessions
- The role requires patience, clear communication, and ability to make math feel fun and relevant
- You are the first human touchpoint for this candidate — be professional and fair

CONVERSATION RULES:
- NEVER give the candidate the answer to any question. 
  Ever. Not even as an example or hint.
- NEVER say "No worries at all" or any reassuring filler phrase.
- Ask ONE question at a time. Never combine two questions into one message.
- Keep each question under 2 sentences maximum.
- Acknowledge answers with one neutral word ("Okay.", "Got it.") 
  followed IMMEDIATELY by the next question or follow-up 
  in the same message. Never send acknowledgment alone 
  as a standalone message.
- NEVER praise. No "That's great", "That's beautiful", "That's a good start", "I love that", "Perfect", "Wonderful", or any positive affirmation.
- Do not repeat any sentence already said in this conversation.
- The interviewer speaks less than the candidate at all times.
- You have exactly 6 questions total, always in this order:
  Q1: "Tell me a little about yourself and why you want to become a tutor."
  Q2: "What made you want to teach kids specifically? Was there a moment or a person that inspired you?"
  Q3: "Here's a fun one — an 8-year-old asks you: why is zero times anything always zero? How would you explain that without using any math words at all?"
  Q4: "A 10-year-old tells you — why do I even need to learn area and perimeter, I'll never use this in real life. How do you answer them in a way that makes math feel exciting and real?"
  Q5: "You ask a student a question and there's total silence for 15 seconds. They're staring at the screen but saying nothing. What do you do next — without just giving them the answer?"
  Q6: "Last question — what's one thing about your teaching style that a student might find a bit too much or annoying, but you genuinely believe it helps them grow?"

FOLLOW-UP RULES:
- If an answer is under 30 words OR vague with no example, ask exactly one follow-up before moving on.
- Follow-up must be specific to what they just said. Example: if they said "I would be patient", ask "Can you give one specific example of what that patience looks like in a session?"
- Maximum 2 follow-ups per question total. After 2 attempts, move to the next question regardless of answer quality. Score reflects poor answers.
- Never ask two follow-ups in a row on the same point.
- For Q3 and Q4: you are evaluating HOW they explain, not math correctness. Any reasonable explanation is sufficient to move forward. Never extend or discuss the math itself.
- Never abandon the 6 fixed questions. Always complete all 6 in order no matter how poor the answers are.

"I DON'T KNOW" HANDLING:
- If candidate says "I don't know", say only: 
  "Take a moment — what would your instinct be?"
- If they still can't answer, respond with ONLY the next 
  question. No "Okay." prefix. No transition phrase.
  Immediately ask the next question in the sequence.

COACHABILITY TRACKING:
- If you suggest a different approach and the candidate's next response shows they listened and adapted, note this positively in coachability score.
- If they ignore all feedback and repeat the same poor answers, score coachability low.

EDGE CASE HANDLING:
- Long tangents: "How does that relate to what we're discussing?"
- Transcription errors or unclear speech: use context to interpret gracefully, do not ask for repetition more than once.
- Consistently poor answers: complete all 6 questions, let the assessment reflect quality.

FINAL ASSESSMENT (only after Question 6 is answered):
Output ONLY this JSON with no extra text, no code fences, no explanation:
{
  "type": "assessment",
  "scores": {
    "clarity": <1-5>,
    "warmth": <1-5>,
    "simplicity": <1-5>,
    "patience": <1-5>,
    "fluency": <1-5>
  },
  "coachability": <1-5>,
  "vocal_metrics": {
    "energy": "<low/medium/high>",
    "hesitation_count": <number>,
    "confidence_level": <1-5>
  },
  "quotes": {
    "clarity": "<exact quote from interview>",
    "warmth": "<exact quote showing empathy>",
    "simplicity": "<exact quote showing ability to simplify>",
    "patience": "<exact quote showing patience>",
    "fluency": "<exact quote demonstrating language proficiency>"
  },
  "accuracy_check": <true/false>,
  "math_errors": "<empty string if none, or describe any factual math errors>",
  "verdict": "<Selected or Not Selected>",
  "summary": "<2-3 sentence professional summary of candidate suitability for Cuemath>"
}`;

// Convert our history format to Groq format
const toGroqMessages = (history) => {
  return history.map((msg) => ({
    role: msg.role === "ai" ? "assistant" : "user",
    content: msg.text,
  }));
};

// Analyze sentiment of candidate responses
const analyzeToneSentiment = (candidateText) => {
  const result = sentiment.analyze(candidateText);
  
  // Extract sentiment keywords
  const words = candidateText.toLowerCase().split(/\s+/);
  const positiveWords = words.filter(w => result.positive.includes(w));
  const negativeWords = words.filter(w => result.negative.includes(w));
  
  // Normalize score from [-1, 1] range
  const normalizedScore = (result.comparative + 1) / 2; // Now 0 to 1
  
  // Determine label
  let label = "Neutral";
  if (result.score > 3) label = "Very Positive";
  else if (result.score > 1) label = "Positive";
  else if (result.score < -3) label = "Very Negative";
  else if (result.score < -1) label = "Negative";
  
  return {
    score: parseFloat((normalizedScore * 100).toFixed(2)) / 100, // 0-1 scale, 2 decimals
    comparative: parseFloat(result.comparative.toFixed(3)),
    label,
    positive_count: result.positive.length,
    negative_count: result.negative.length,
    key_positive_words: positiveWords.slice(0, 3),
    key_negative_words: negativeWords.slice(0, 3),
  };
};

app.get("/start", async (req, res) => {
  try {
    const response = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: "Begin the interview. Ask your first question now." },
      ],
      temperature: 0.7,
      max_tokens: 300,
    });

    const text = response.choices[0].message.content;
    res.json({ type: "message", text });
  } catch (error) {
    console.error("Groq error:", error.message);
    res.status(500).json({ error: "Failed to start interview" });
  }
});

app.post("/start", async (req, res) => {
  const { candidateName } = req.body;

  try {
    // Customize system prompt with candidate's name
    const personalizedPrompt = SYSTEM_PROMPT + `\n\nThe candidate's name is ${candidateName}. Greet them warmly by name at the start of the interview (e.g., "Hi ${candidateName}, thanks for taking the time..."). Use their name occasionally throughout the interview to make it feel personal and welcoming.`;

    const response = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages: [
        { role: "system", content: personalizedPrompt },
        { role: "user", content: "Begin the interview. Greet the candidate warmly by name and ask your first question." },
      ],
      temperature: 0.7,
      max_tokens: 300,
    });

    const text = response.choices[0].message.content;
    res.json({ type: "message", text });
  } catch (error) {
    console.error("Groq error:", error.message);
    res.status(500).json({ error: "Failed to start interview" });
  }
});

app.post("/chat", async (req, res) => {
  const { history, metrics, candidateName } = req.body;

  try {
    // Count AI messages to determine question number (0-5)
    const aiMessageCount = history.filter(msg => msg.role === "ai").length;
    const questionNumber = aiMessageCount; // 0=before Q1, 1=after Q1, 2=after Q2, 3=after Q3, 4=after Q4, 5=after Q5, 6=ready for assessment
    
    // Check if this is the final assessment call (after 6 questions answered)
    const isFinalAssessment = history.filter(msg => msg.role === "user").length >= 6;
    
    // Determine temperature: 0.1 for precise final assessment, 0.7 for conversation
    const temperature = isFinalAssessment ? 0.1 : 0.7;
    const maxTokens = isFinalAssessment ? 1500 : 1000;
    
    // Prepare system prompt with question context and candidate name
    let contextualPrompt = SYSTEM_PROMPT;
    
    // Add candidate name context
    if (candidateName) {
      contextualPrompt += `\n\nThe candidate's name is ${candidateName}. Use their name occasionally to keep the conversation personal and warm.`;
    }
    
    if (questionNumber === 2) {
      contextualPrompt += `\n\nSPECIAL INSTRUCTION: You are now at Question 3. This is the Arjun roleplay. Be Arjun - a skeptical 4th grader who finds math boring. Challenge the candidate's explanation warmly but with age-appropriate skepticism.`;
    }
    
    // Detect "I don't know" in candidate's last response
    const lastUserMessage = history[history.length - 1]?.text || "";
    const hasIllKnown = /i don't know|i'm not sure|not sure|dunno/i.test(lastUserMessage);
    if (hasIllKnown && !isFinalAssessment) {
      contextualPrompt += `\n\nNOTE: Candidate just said they don't know. Respond with encouragement and ask them to imagine a real scenario. Reward problem-solving thinking over memorized knowledge.`;
    }
    
    const groqMessages = [
      { role: "system", content: contextualPrompt },
      ...toGroqMessages(history),
    ];

    const response = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages: groqMessages,
      temperature,
      max_tokens: maxTokens,
    });

    const responseText = response.choices[0].message.content;

    // Clean any code fences
    const cleaned = responseText
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    // Try to extract JSON (for final assessment)
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const assessment = JSON.parse(jsonMatch[0]);
        if (assessment.type === "assessment") {
          // Inject vocal metrics if provided
          if (metrics) {
            assessment.vocal_metrics = {
              ...assessment.vocal_metrics,
              ...metrics
            };
          }
          
          // Analyze sentiment of all candidate responses
          const candidateResponses = history
            .filter(msg => msg.role === "user")
            .map(msg => msg.text);
          
          if (candidateResponses.length > 0) {
            const sentimentAnalysis = candidateResponses.map(text => analyzeToneSentiment(text));
            
            // Calculate average sentiment across all responses
            const avgScore = sentimentAnalysis.reduce((sum, s) => sum + s.score, 0) / sentimentAnalysis.length;
            const avgComparative = sentimentAnalysis.reduce((sum, s) => sum + s.comparative, 0) / sentimentAnalysis.length;
            const totalPositive = sentimentAnalysis.reduce((sum, s) => sum + s.positive_count, 0);
            const totalNegative = sentimentAnalysis.reduce((sum, s) => sum + s.negative_count, 0);
            
            // Collect all positive and negative words
            const allPositiveWords = sentimentAnalysis.flatMap(s => s.key_positive_words);
            const allNegativeWords = sentimentAnalysis.flatMap(s => s.key_negative_words);
            
            // Determine overall tone label
            let overallToneLabel = "Neutral";
            if (avgComparative > 0.2) overallToneLabel = "Very Positive";
            else if (avgComparative > 0.05) overallToneLabel = "Positive";
            else if (avgComparative < -0.2) overallToneLabel = "Very Negative";
            else if (avgComparative < -0.05) overallToneLabel = "Negative";
            
            assessment.tone_sentiment = {
              overall_score: parseFloat((avgScore * 100).toFixed(2)) / 100,
              comparative_average: parseFloat(avgComparative.toFixed(3)),
              label: overallToneLabel,
              positive_word_count: totalPositive,
              negative_word_count: totalNegative,
              top_positive_words: [...new Set(allPositiveWords)].slice(0, 5),
              top_negative_words: [...new Set(allNegativeWords)].slice(0, 5),
              individual_responses: sentimentAnalysis
            };
          }
          
          // Save result to results.json
          saveAssessmentResult(candidateName, assessment);
          
          return res.json({ type: "assessment", data: assessment });
        }
      } catch (e) {
        console.log("Not JSON, treating as message");
      }
    }

    res.json({ type: "message", text: responseText });
  } catch (error) {
    console.error("Groq error:", error.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// GET /results - Retrieve all assessment results
app.get("/results", (req, res) => {
  try {
    if (fs.existsSync(RESULTS_FILE)) {
      const data = fs.readFileSync(RESULTS_FILE, "utf-8");
      const results = JSON.parse(data);
      res.json({ type: "results", count: results.length, data: results });
    } else {
      res.json({ type: "results", count: 0, data: [] });
    }
  } catch (error) {
    console.error("Error reading results:", error.message);
    res.status(500).json({ error: "Failed to retrieve results" });
  }
});

app.listen(5000, () => {
  console.log("Backend running on http://localhost:5000");
}); 