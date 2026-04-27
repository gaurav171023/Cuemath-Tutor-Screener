Cuemath AI Tutor Screener
AI-powered voice interview system for screening Cuemath tutor candidates.
Live Demo
🔗 https://cuemath-tutor-screener-nine.vercel.app
Use Google Chrome or Edge for voice features.
What It Does

* Conducts a 6-question voice interview with tutor candidates
* Assesses clarity, warmth, patience, simplicity, fluency, and coachability
* Generates a structured evaluation with evidence quotes
* Provides a recruiter dashboard to review candidates and full reports
Tech Stack

* Frontend: React + Vite, Web Speech API, Web Audio API
* Backend: Node.js + Express
* LLM: Groq API (llama-3.1-8b-instant)
* Sentiment Analysis: sentiment npm library
* Deployment: Vercel (frontend) + Render (backend)
Recruiter Access
Visit the live URL, click Recruiter Login, and use password: cuemath123
Local Setup
Backend

1. cd backend
2. npm install
3. Create a .env file with: GROQ_API_KEY=your_key
4. node [server.js](vscode-file://vscode-app/c:/Users/gaura/AppData/Local/Programs/Microsoft%20VS%20Code/10c8e557c8/resources/app/out/vs/code/electron-browser/workbench/workbench.html)
Frontend

1. cd frontend
2. npm install
3. npm run dev
Security Notes

* GROQ API key is stored server-side using environment variables.
* API key is not exposed in frontend code.
* Recruiter login is currently demo-only (frontend password check), not production-grade authentication.
