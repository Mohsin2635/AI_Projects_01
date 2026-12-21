# Project Report: Nova Realtime AI — Ultra-Low-Latency Multilingual Voice & Text Chatbot

---

## 1. Executive Summary

**Nova Realtime AI** (`realtime-voice-ai-chatbot` v1.0.0) is a full-stack, sub-second, real-time conversational Voice & Text AI web application built using **100% free-tier and zero-cost technologies**. Designed specifically for university Artificial Intelligence demonstrations, oral viva exams, and live technical showcases, the application delivers near-instantaneous streaming text generation, hands-free multilingual speech interaction (**English**, **Urdu / اردو**, and **Roman Urdu**), neural voice synthesis, instant barge-in interruption, and live AI inference telemetry.

Unlike conventional request–response chatbots that wait for the entire Large Language Model (LLM) response before displaying or speaking output, Nova Realtime AI combines **Groq LPU token streaming (SSE)**, **Groq Whisper v3 speech recognition with client-side Voice Activity Detection (VAD)**, and **sentence-level parallel-prefetched Neural Text-to-Speech (`msedge-tts`)** so the assistant begins responding visually in milliseconds and vocally in under a second.

---

## 2. Project Objectives

1. **Sub-Second Responsiveness:** Achieve sub-second Time to First Token (TTFT) and start audio playback before full LLM completion using streaming pipelines.
2. **True Hands-Free Voice Conversation:** Provide an interactive Voice Orb with automatic speech-end detection (VAD), natural neural voices, instant barge-in interruption, and optional continuous auto-listen mode.
3. **Multilingual & Code-Switching Support:** Seamlessly understand and reply in **English**, **Urdu script (اردو)**, and **Roman Urdu**, including automatic language detection and RTL/LTR layout handling.
4. **Live Performance Observability:** Display real-time inference metrics—TTFT (ms), Total Response Time (s), Generation Speed (tokens/sec), and Sliding Context Window usage—both globally and per response.
5. **Zero-Cost, Production-Grade Architecture:** Rely solely on free APIs and open web standards with graceful error recovery, automatic model fallbacks, and clean TypeScript code.

---

## 3. Technology Stack

| Layer | Technology / Package | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | `15.3.3` | Full-stack React framework & serverless API routes |
| **UI Library** | React & React DOM | `19.1.0` | Component-driven reactive user interface |
| **Language** | TypeScript (strict mode) | `5.8.3` | End-to-end static type safety |
| **Styling** | Tailwind CSS + PostCSS | `4.1.8` | Cosmic dark glassmorphic UI & custom keyframe animations |
| **Icons & Fonts** | `lucide-react`, Inter, JetBrains Mono | `0.511.0` | Crisp iconography, sans/mono typography |
| **LLM Inference** | Groq LPU API (`groq-sdk`) | `0.24.0` | Ultra-fast streaming chat completions (`Qwen 3.8 27B`, `GPT-OSS 120B`) |
| **Speech-to-Text (STT)** | Groq Whisper API + Web Audio VAD (Browser Web Speech API fallback) | `whisper-large-v3` / `turbo` | Accurate multilingual Urdu & English transcription |
| **Text-to-Speech (TTS)** | Microsoft Edge Neural TTS (`msedge-tts`) + Browser `speechSynthesis` fallback | `2.1.1` | High-quality 24 kHz MP3 neural voices (Urdu, South Asian English, US English) |

---

## 4. Project File & Folder Structure

```text
Artificial Project/
├── app/
│   ├── layout.tsx                 # Root HTML shell, dark theme, Inter & JetBrains Mono fonts, metadata
│   ├── page.tsx                   # Home route rendering <ChatApp />
│   ├── globals.css                # Tailwind v4 config, cosmic mesh background, Voice Orb & EQ animations
│   └── api/
│       ├── chat/route.ts          # POST: Groq streaming LLM endpoint (SSE, fallback chain, telemetry usage)
│       ├── transcribe/route.ts    # POST: Groq Whisper v3 STT endpoint with silence/hallucination filtering
│       ├── tts/route.ts           # POST: Edge Neural TTS synthesis returning audio/mpeg + voice header
│       └── status/route.ts        # GET: Verifies GROQ_API_KEY configuration without exposing secrets
├── components/
│   ├── ChatApp.tsx                # Main orchestrator: state, SSE stream parser, barge-in, header & composer
│   ├── VoiceOrb.tsx               # 4-state animated Voice Orb (Idle/Listening/Thinking/Speaking) & voice controls
│   ├── TelemetryBar.tsx           # Sticky live telemetry strip (TTFT, Total Time, tok/s, Memory 0/10)
│   ├── MessageBubble.tsx          # Chat bubbles, custom markdown/code renderer, per-message stats & replay/copy
│   └── SetupBanner.tsx            # Interactive API key onboarding banner with copyable .env.local snippet
├── hooks/
│   └── useVoiceEngine.ts          # Complete audio engine: MediaRecorder + VAD, Whisper STT, prefetched Neural TTS
├── lib/
│   ├── models.ts                  # Model registry (Qwen 3.8 27B, GPT-OSS 120B), fallback model, context limit (10)
│   ├── personas.ts                # 3 AI personas (Assistant, Viva Tutor, Technical Interviewer) & starter prompts
│   ├── languages.ts               # 4 language modes (Auto, English, Urdu, Roman Urdu) & multilingual starters
│   ├── speech.ts                  # Markdown cleaner, incremental sentence chunker, Urdu detector, token estimator
│   └── types.ts                   # Shared TypeScript interfaces for messages, telemetry, SSE events & errors
├── next.config.ts                 # React strict mode & serverExternalPackages: ["msedge-tts"]
├── package.json                   # Dependencies and npm scripts (dev, build, start, lint, typecheck)
├── tsconfig.json                  # TypeScript ES2022 strict configuration with @/* path alias
├── postcss.config.mjs             # Tailwind CSS v4 PostCSS plugin configuration
├── README.md                      # Quick-start project overview
└── PROJECT_REPORT.md              # Comprehensive technical project report (this file)
```

---

## 5. System Architecture & End-to-End Workflow

### 5.1 High-Level Architecture

```mermaid
flowchart TB
    subgraph Client["Browser Client (Next.js / React 19)"]
        UI["ChatApp + VoiceOrb + TelemetryBar + MessageBubble"]
        VE["useVoiceEngine Hook"]
        VAD["MediaRecorder + Web Audio API VAD"]
        CHUNK["extractSpeakableSentences() & cleanTextForSpeech()"]
        AUDIO["Prefetched HTMLAudio Playback Queue"]
    end

    subgraph Server["Next.js Server API Routes (Node.js Runtime)"]
        API_STATUS["GET /api/status"]
        API_STT["POST /api/transcribe"]
        API_CHAT["POST /api/chat (SSE ReadableStream)"]
        API_TTS["POST /api/tts (MP3 Binary Stream)"]
    end

    subgraph External["Free External AI Services"]
        GROQ_WHISPER["Groq Whisper API (large-v3 / turbo)"]
        GROQ_LLM["Groq LPU Inference (Qwen 3.8 27B / GPT-OSS 120B / 20B)"]
        EDGE_TTS["Microsoft Edge Neural TTS (Uzma / Asad / Neerja / Prabhat / Aria / Guy)"]
    end

    UI -->|Startup key check| API_STATUS
    VAD -->|Recorded audio Blob| API_STT
    API_STT -->|Multipart audio + prompt| GROQ_WHISPER
    GROQ_WHISPER -->|Filtered transcript| VE
    VE -->|Final user prompt| UI

    UI -->|Last 10 messages + model + persona + lang| API_CHAT
    API_CHAT -->|Streaming completion| GROQ_LLM
    GROQ_LLM -->|SSE token deltas + usage| UI

    UI -->|Live token stream| CHUNK
    CHUNK -->|Complete sentence / opening clause| VE
    VE -->|Parallel prefetch JSON| API_TTS
    API_TTS -->|WebSocket synthesis| EDGE_TTS
    EDGE_TTS -->|24kHz MP3 Buffer| AUDIO
```

### 5.2 Real-Time Voice Conversation Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant VE as useVoiceEngine (Client)
    participant STT as /api/transcribe (Whisper)
    participant CHAT as /api/chat (Groq LLM)
    participant TTS as /api/tts (Edge Neural)

    U->>VE: Clicks Voice Orb (State: Listening)
    VE->>VE: Opens Mic + Web Audio VAD calibrates noise floor
    U->>VE: Speaks question in English, Urdu, or Roman Urdu
    VE->>VE: Detects 1.45s silence -> stops MediaRecorder
    VE->>STT: POST audio blob + languageId (State: Thinking)
    STT-->>VE: Returns cleaned transcript (hallucinations filtered)
    VE->>CHAT: POST sliding window (<=10 msgs) + model + persona + language
    loop Real-Time SSE Token Stream
        CHAT-->>VE: data: {"type":"token","content":"..."}
        VE->>VE: Updates UI text & live telemetry (TTFT, tok/s)
        VE->>VE: extractSpeakableSentences() detects complete sentence
        VE->>TTS: Prefetch MP3 audio in parallel (State: Speaking)
        TTS-->>VE: Returns MP3 + X-TTS-Voice header
        VE-->>U: Plays sentence audio sequentially while next sentence prefetches
    end
    CHAT-->>VE: data: {"type":"done","usage":{...}}
    VE->>VE: Flushes remaining tail text & finalizes telemetry
    opt Auto-Listen Enabled
        VE->>VE: Waits 320ms echo buffer -> restarts Listening
    end
```

---

## 6. Detailed Working of Core Subsystems

### 6.1 Sub-Second LLM Streaming & Automatic Fallback (`/api/chat` & `lib/models.ts`)

1. **Request Validation & Context Window:**
   - `/api/chat` validates `GROQ_API_KEY`, parses the JSON payload, filters out empty messages, and enforces a **10-message sliding context window** (`MAX_CONTEXT_MESSAGES = 10`) to preserve multi-turn memory while keeping prompt latency minimal.
2. **Dynamic System Prompt Composition:**
   - Combines the selected **Persona System Prompt** (`lib/personas.ts`) with the selected **Language Instruction** (`lib/languages.ts`) into a single system message prepended to the conversation history.
3. **Live Model Switcher & Configuration:**
   - **`qwen/qwen3.8-27b` (*Ultra-Fast • Sub-Second*, Default):** Optimized for lowest TTFT (~100–250 ms), `max_tokens: 450`, `reasoning_effort: "none"`, `128K` context window.
   - **`openai/gpt-oss-120b` (*Smart • Balanced*):** 120B open-weights model for deeper reasoning and mock interviews, `max_tokens: 768`, `reasoning_effort: "low"`, `128K` context window.
   - Temperature adapts to context: `0.6` for the `interviewer` persona and `0.65` for `general` and `tutor`.
4. **Rate-Limit Resilience (Automatic Fallback Chain):**
   - If Groq returns HTTP `429` (rate limit), the server automatically falls back without failing the user request:
     `Selected Model` → `openai/gpt-oss-20b` (`FALLBACK_MODELS`) → `Alternate Primary Model`.
   - Non-rate-limit errors (`401/403` invalid key, server errors) are classified via `classifyGroqError()` and returned cleanly with structured error codes.
5. **Server-Sent Events (SSE) Streaming:**
   - Tokens are encoded as `data: {"type":"token","content":"..."}\n\n` over a Web `ReadableStream` with `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`.
   - At completion, Groq's `x_groq.usage` metadata (`completion_tokens`, `prompt_tokens`, `total_tokens`, `completion_time`) is emitted in a `{"type":"done","usage":...}` frame.

---

### 6.2 Speech-to-Text (STT) with Real-Time VAD & Hallucination Filtering (`/api/transcribe` & `hooks/useVoiceEngine.ts`)

1. **Audio Capture & Adaptive Voice Activity Detection (VAD):**
   - Uses `navigator.mediaDevices.getUserMedia` with hardware `echoCancellation`, `noiseSuppression`, and `autoGainControl`, recording via `MediaRecorder` (`audio/webm;codecs=opus` preferred, falling back to `webm`, `mp4`, or `ogg`).
   - A Web Audio `AnalyserNode` (`fftSize = 2048`) computes Root Mean Square (RMS) audio energy every **80 ms**:
     - Calibrates ambient `noiseFloor` across the first 4 frames.
     - Computes dynamic `speechThreshold = min(0.055, max(0.015, noiseFloor * 2.2))`.
     - Requires 2 consecutive active frames to confirm speech onset.
     - **Auto-stops recording** after **1.45 seconds** of post-speech silence, **8 seconds** if no speech is detected, or at a **25-second** maximum cap.
2. **Groq Whisper v3 Transcription:**
   - Sends the recorded audio blob (up to `12 MB` cap) to Groq's `/openai/v1/audio/transcriptions` endpoint using `response_format: "verbose_json"` and `temperature: "0"`.
   - **Language-Specific Routing & Steering:**
     - `urdu` / `roman-urdu`: Primary `whisper-large-v3` (fallback `whisper-large-v3-turbo`), `language: "ur"`, Urdu-script prompt `"یہ اردو زبان میں گفتگو ہے۔"` to prevent Devanagari script output.
     - `english`: Primary `whisper-large-v3-turbo` (fallback `whisper-large-v3`), `language: "en"`.
     - `auto`: Primary `whisper-large-v3` (fallback `whisper-large-v3-turbo`), omits `language` so Whisper auto-detects English or Urdu.
3. **Anti-Hallucination Guard (`isLikelyHallucination`):**
   - Rejects near-silent clips where Whisper echoes its prompt, where every segment has `no_speech_prob >= 0.82` (or `>= 0.65` with `avg_logprob < -0.7`), or where high silence probability coincides with known Whisper silence hallucinations (e.g., `"Thank you"`, `"Thanks for watching"`, `"شکریہ"`, `"سبسکرائب کریں"`).
4. **Browser Fallback STT:**
   - If `MediaRecorder` is unsupported, `useVoiceEngine` automatically falls back to native `SpeechRecognition` / `webkitSpeechRecognition` with live interim transcript previews.

---

### 6.3 Sentence-Level Streaming Neural TTS (`/api/tts`, `lib/speech.ts`, & `hooks/useVoiceEngine.ts`)

1. **Incremental Sentence Extraction (`extractSpeakableSentences`):**
   - As tokens stream in from `/api/chat`, `ChatApp` feeds the live `sentenceBuffer` into `extractSpeakableSentences()`:
     - Splits cleanly on English and Urdu sentence terminators (`.`, `!`, `?`, `۔`, `؟`), paragraph breaks (`\n\n`), and substantive list lines (`\n` after ≥ 24 chars).
     - Protects against false splits inside unclosed fenced code blocks (` ``` `), decimals (`3.14`), numbered lists (`1.`), initials (`J.`), and common abbreviations (`Dr.`, `Prof.`, `e.g.`, `vs.`, etc.).
     - **First-Chunk Low-Latency Clause Flush:** If the opening sentence exceeds 95 characters without a period, it flushes at a comma/colon/semicolon/Urdu comma (`،`) after character 60 so voice playback begins immediately.
2. **Speech Sanitization (`cleanTextForSpeech`):**
   - Replaces fenced code blocks with `"code snippet omitted."`, strips markdown formatting (`**`, `*`, `` ` ``, `#`, `>`, list bullets), and converts `[label](url)` links to spoken `label` text.
3. **Automatic Multilingual Neural Voice Selection (`/api/tts`):**
   - Powered by `msedge-tts` outputting `audio/mpeg` (`AUDIO_24KHZ_48KBITRATE_MONO_MP3`), sanitized for SSML safety (`MAX_TTS_CHARS = 1200`), with 1 automatic retry for WebSocket hiccups:

| Detected Script / Language Mode | Female Preset (`Uzma (F)`) | Male Preset (`Asad (M)`) | Speech Rate |
| :--- | :--- | :--- | :--- |
| **Urdu Script (`[\u0600-\u06FF]`) or `urdu` mode** | `ur-PK-UzmaNeural` | `ur-PK-AsadNeural` | `+2%` |
| **Roman Urdu (`roman-urdu` mode or regex hint in `auto`)** | `en-IN-NeerjaNeural` | `en-IN-PrabhatNeural` | `+4%` |
| **English (`english` or default `auto`)** | `en-US-AriaNeural` | `en-US-GuyNeural` | `+4%` |

4. **Parallel Prefetching & Gapless Playback Queue:**
   - Each extracted sentence immediately initiates a `fetch("/api/tts")` request in parallel while the previous sentence plays via `HTMLAudioElement`, minimizing inter-sentence pauses.
   - Tracks a monotonic `generationIdRef` so any stale audio arriving after an interrupt is immediately discarded and its Blob URL revoked (`URL.revokeObjectURL`) to prevent memory leaks.
   - If `/api/tts` is unreachable, falls back gracefully to browser `window.speechSynthesis`.

---

### 6.4 Instant Barge-In & Continuous Hands-Free Loop

- **4-State Voice State Machine (`VoiceState`):**
  1. **`idle`** — Breathing dark cyan/indigo orb awaiting click or text input.
  2. **`listening`** — Emerald/cyan orb with dual expanding ripple rings and bouncing equalizer bars.
  3. **`thinking`** — Indigo/violet orb with fast-spinning conic gradient ring (covers both Whisper transcription and LLM streaming before audio starts).
  4. **`speaking`** — Glowing cyan/indigo harmonic pulsing orb with equalizer animation.
- **Instant Barge-In (`interruptActiveInteraction`):**
  - Triggered by clicking the Voice Orb while `speaking`/`thinking`, clicking the **Stop / Interrupt** button, or simply **typing into the composer** while the AI responds.
  - Immediately increments `generationIdRef`, aborts all in-flight `/api/tts` and `/api/transcribe` requests, pauses and clears `HTMLAudioElement`, cancels `window.speechSynthesis`, aborts the active `/api/chat` SSE connection via `AbortController`, and badges the partial response with **Interrupted**.
  - Clicking the orb during speech/thinking also re-opens the microphone after an 80 ms handoff so the user can speak immediately.
- **Auto-Listen after Speaking:**
  - Optional toggle in the Voice Stage; once the final sentence finishes playing (`onSpeechFinished`), waits **320 ms** (echo-avoidance buffer) and automatically re-activates the microphone for continuous hands-free dialogue.

---

### 6.5 AI Personas & Multilingual Intelligence (`lib/personas.ts` & `lib/languages.ts`)

#### AI Personas
| Persona | ID | Behavior & Tone |
| :--- | :--- | :--- |
| **General Real-Time Assistant** | `general` | Concise 2–4 sentence voice-first answers without filler openings; smooth multi-turn memory. |
| **AI Viva & Study Tutor** | `tutor` | Explains AI/ML/CS concepts in plain intuition + formal terms + real-world analogy, with occasional viva check questions. |
| **Technical Interviewer** | `interviewer` | Conducts brisk mock engineering interviews (`temperature: 0.6`), gives concise feedback, and asks one focused progressive follow-up question. |

#### Language Modes
| Mode | ID | Behavior |
| :--- | :--- | :--- |
| **Auto (EN / اردو / Roman)** | `auto` | Detects script/language of the user's latest turn and replies in the exact same language and script; supports Urdu–English code-switching. |
| **English** | `english` | Locks voice recognition (`en-US`) and AI responses to natural English. |
| **اردو (Urdu)** | `urdu` | Listens in Urdu (`ur-PK`), replies in clean Urdu script with proper punctuation (`۔`, `؟`), and speaks with Pakistani Urdu Neural voices (`Uzma` / `Asad`). |
| **Roman Urdu** | `roman-urdu` | Accepts spoken Urdu or typed Roman Urdu and replies strictly in Latin-script Roman Urdu using South Asian Neural voices (`Neerja` / `Prabhat`). |

- All message paragraphs, starter chips, interim transcripts, and the text composer use `dir="auto"` for automatic **Right-to-Left (RTL)** Urdu and **Left-to-Right (LTR)** English rendering.

---

### 6.6 Live Performance Telemetry & Error Handling

- **Real-Time Telemetry Metrics (`TelemetryBar` & `MessageBubble`):**
  - **TTFT (ms):** Measured client-side from `fetch("/api/chat")` dispatch to first received token (`performance.now()`). Highlighted in emerald green when `< 600 ms`.
  - **Total Time (s):** End-to-end streaming duration.
  - **Generation Speed (tok/s):** Updated live during streaming using `estimateTokenCount()` (blending `chars / 4` and `words * 1.3`), then finalized using Groq's exact `x_groq.usage.completion_tokens / completion_time` when available.
  - **Context Memory (`X/10`):** Visual progress bar showing active messages retained in the sliding context window.
- **API Health & Graceful Error UX:**
  - `GET /api/status` checks if `GROQ_API_KEY` is missing or still a placeholder and displays `<SetupBanner />` with a copyable `.env.local` snippet, direct link to Groq Console, and a **Re-check Key** button.
  - Inline retryable error cards handle `RATE_LIMIT`, `NETWORK`, `SERVER`, `MISSING_API_KEY`, and `INVALID_API_KEY` without duplicating the user's prompt on retry (`isRetry: true`).
  - Transient voice permission/microphone errors appear in auto-dismissing (5-second) toast notifications.

---

## 7. Backend API Reference

| Endpoint | Method | Request Body / Format | Response | Key Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| `/api/status` | `GET` | None | `JSON { configured: boolean, reason?: "missing" \| "placeholder" }` | Validates server `GROQ_API_KEY` presence (`Cache-Control: no-store`). |
| `/api/chat` | `POST` | `JSON { messages, modelId, personaId, languageId }` | `text/event-stream` (`token`, `done`, `error` JSON frames) | Runs Groq LPU streaming with 10-message sliding window, persona+language prompt, and 429 model fallback. |
| `/api/transcribe` | `POST` | `multipart/form-data` (`audio: Blob`, `languageId: string`) | `JSON { text, language, model }` | Transcribes audio via Groq Whisper (`large-v3` / `turbo`) with hallucination suppression. |
| `/api/tts` | `POST` | `JSON { text, languageId, voicePreset }` | `audio/mpeg` binary + `X-TTS-Voice` header | Synthesizes 24 kHz MP3 speech via `msedge-tts` using auto-selected Urdu/Roman Urdu/English neural voices. |

---

## 8. Setup, Installation & Running Locally

### Prerequisites
- **Node.js** `18.18+` (or `20+` LTS) and **npm**
- A free **Groq API key** from [https://console.groq.com/keys](https://console.groq.com/keys)
- **Google Chrome** or **Microsoft Edge** (recommended for full microphone/Web Audio/Web Speech support)

### Installation Steps
1. **Configure Environment Variable:**
   Create `.env.local` in the project root:
   ```env
   GROQ_API_KEY=gsk_your_free_groq_api_key_here
   ```
2. **Install Dependencies:**
   ```bash
   npm install
   ```
3. **Run in Development Mode:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

### Available npm Scripts
| Script | Command | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `next dev` | Starts local Next.js development server with HMR |
| `npm run build` | `next build` | Compiles production bundle |
| `npm run start` | `next start` | Runs compiled production server |
| `npm run typecheck` | `tsc --noEmit` | Runs strict TypeScript type verification |
| `npm run lint` | `next lint` | Runs Next.js ESLint checks |

---

## 9. Key Engineering Highlights & Strengths

- **True Parallel Audio Pipeline:** Prefetching `/api/tts` MP3 audio per sentence while the previous sentence plays eliminates robotic pauses and cuts perceived voice latency dramatically.
- **Zero-Dependency Markdown Renderer:** `MessageBubble.tsx` renders bold, italic, inline code, and syntax-labeled fenced code blocks safely without external markdown packages.
- **Resource Hygiene:** Explicitly cleans up `MediaStream` tracks, `AudioContext`, `setInterval` VAD timers, `AbortController` instances, and `Blob` Object URLs on interrupts and component unmounts.
- **Presentation-Ready Starter Chips:** Context-aware quick-launch prompts adapt dynamically to both the active **Persona** (English) and **Language** (`urdu` / `roman-urdu`) for effortless live demos.

---

## 10. Current Limitations & Future Scope

### Limitations
- **Session Persistence:** Conversations live in client React state and reset on page refresh (by design for stateless live demos).
- **Free-Tier Rate Limits:** Heavy concurrent usage may encounter Groq free-tier TPM/RPM ceilings (mitigated via automatic 3-tier model fallback).
- **Neural TTS Network Dependency:** `msedge-tts` relies on an unofficial Edge WebSocket endpoint (mitigated via retry logic and automatic browser `speechSynthesis` fallback).

### Future Enhancements
1. **Local / Cloud Chat History Persistence** (IndexedDB or lightweight database with conversation export to Markdown/PDF).
2. **Document / PDF RAG Upload** so users can ask voice questions directly about lecture slides or research papers.
3. **WebRTC Full-Duplex Streaming** for even lower-latency simultaneous voice interrupt detection (voice-triggered barge-in while speaking).
4. **Custom System Prompt & Voice Speed/Pitch Controls** in a collapsible settings drawer.

---

## 11. Conclusion

**Nova Realtime AI** demonstrates how modern high-speed LLM inference (Groq LPU), neural speech recognition (Whisper v3 + adaptive Web Audio VAD), and sentence-streamed neural speech synthesis (Edge Neural TTS) can be orchestrated in a clean Next.js/TypeScript architecture at **zero financial cost**. With sub-second latency, full English/Urdu/Roman Urdu fluency, barge-in interactivity, and transparent real-time telemetry, it serves as a complete, robust reference implementation of a next-generation conversational AI system.
