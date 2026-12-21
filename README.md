# Nova Realtime AI — Sub-Second Voice & Text Chatbot

An ultra-low-latency Real-Time Voice & Text AI Chatbot built with **100% free resources** for university Artificial Intelligence presentations and live demos.

## Key Features
- **Sub-Second Token Streaming (`/api/chat`):** Server-Sent Events (SSE) / Web `ReadableStream` powered by the Groq LPU inference API (`groq-sdk`).
- **Live Model Switcher (`lib/models.ts`):**
  - `qwen/qwen3.8-27b` (*Ultra-Fast • Sub-Second*)
  - `openai/gpt-oss-120b` (*Smart • Balanced*)
- **Hands-Free Live Voice Mode (Zero-Cost Web Speech API):**
  - Animated pulsing Voice Orb reacting to `Idle`, `Listening`, `Thinking`, and `Speaking`.
  - **Sentence-Level Streaming TTS:** Parses streamed tokens into complete sentences on the fly and queues them immediately into `window.speechSynthesis` so the AI starts speaking in under a second.
  - **Instant Barge-In / Interrupt:** Clicking the orb or typing while the AI speaks immediately cancels `speechSynthesis` and aborts the active stream via `AbortController`.
  - **Auto-Listen after Speaking:** Optional toggle for continuous hands-free conversation.
- **Live AI Performance Telemetry:** Tracks **TTFT (ms)**, **Total Response Time (s)**, **Generation Speed (tok/s)**, and the active **10-message Context Memory Window** in both the top stats bar and every assistant response card.
- **AI Persona Selector:** Switch instantly between *General Real-Time Assistant*, *AI Viva & Study Tutor*, and *Technical Interviewer*.

## Quick Start
1. Get a free API key from [https://console.groq.com/keys](https://console.groq.com/keys).
2. Copy `.env.local.example` to `.env.local` and paste your key:
   ```env
   GROQ_API_KEY=gsk_your_groq_api_key_here
   ```
3. Install dependencies and start the development server:
   ```bash
   npm install
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) in **Google Chrome** or **Microsoft Edge** for full Web Speech API voice support.
