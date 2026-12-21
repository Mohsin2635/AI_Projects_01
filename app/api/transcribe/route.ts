import { NextResponse } from "next/server";
import { DEFAULT_LANGUAGE_ID, isValidLanguageId, type LanguageId } from "@/lib/languages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB safety cap

interface WhisperSegment {
  text?: string;
  no_speech_prob?: number;
  avg_logprob?: number;
}

interface WhisperVerboseResponse {
  text?: string;
  language?: string;
  segments?: WhisperSegment[];
}

function isPlaceholderKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return (
    normalized.length < 10 ||
    normalized.includes("your_groq_api_key") ||
    normalized.includes("replace_me")
  );
}

function getWhisperConfig(languageId: LanguageId): {
  models: string[];
  language?: string;
  prompt: string;
} {
  if (languageId === "urdu" || languageId === "roman-urdu") {
    return {
      // whisper-large-v3 has significantly stronger Urdu accuracy; turbo as fast fallback
      models: ["whisper-large-v3", "whisper-large-v3-turbo"],
      language: "ur",
      // Urdu-script prompt steers Whisper to output Urdu script (not Devanagari Hindi)
      // while preserving common English AI/CS vocabulary spoken mid-sentence.
      prompt: "یہ اردو زبان میں گفتگو ہے۔",
    };
  }

  if (languageId === "english") {
    return {
      models: ["whisper-large-v3-turbo", "whisper-large-v3"],
      language: "en",
      prompt: "Clear English conversation.",
    };
  }

  // Auto mode: omit language so Whisper auto-detects English OR Urdu
  return {
    models: ["whisper-large-v3", "whisper-large-v3-turbo"],
    prompt: "English or Urdu. یہ اردو میں گفتگو ہے۔",
  };
}

const KNOWN_SILENCE_HALLUCINATIONS = new Set([
  "thank you",
  "thank you.",
  "thanks for watching",
  "thanks for watching.",
  "you",
  "bye",
  "bye.",
  "شکریہ",
  "شکریہ۔",
  "سبسکرائب کریں",
]);

function isLikelyHallucination(
  text: string,
  prompt: string,
  segments?: WhisperSegment[]
): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;

  // Guard against Whisper echoing back the prompt on near-silent clips
  if (prompt.includes(cleaned) && cleaned.length >= 12) {
    return true;
  }

  if (Array.isArray(segments) && segments.length > 0) {
    const allSilent = segments.every(
      (seg) =>
        typeof seg.no_speech_prob === "number" &&
        (seg.no_speech_prob >= 0.82 ||
          (seg.no_speech_prob >= 0.65 &&
            typeof seg.avg_logprob === "number" &&
            seg.avg_logprob < -0.7))
    );
    if (allSilent) {
      return true;
    }

    const avgNoSpeech =
      segments.reduce((acc, s) => acc + (s.no_speech_prob ?? 0), 0) / segments.length;
    if (avgNoSpeech >= 0.6 && KNOWN_SILENCE_HALLUCINATIONS.has(cleaned.toLowerCase())) {
      return true;
    }
  }

  return false;
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GROQ_API_KEY?.trim();

  if (!apiKey || isPlaceholderKey(apiKey)) {
    return NextResponse.json(
      {
        code: "MISSING_API_KEY",
        message: "GROQ_API_KEY is missing. Add your Groq API key to .env.local.",
      },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Invalid multipart form data." },
      { status: 400 }
    );
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof Blob) || audioEntry.size === 0) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "No audio recording provided." },
      { status: 400 }
    );
  }

  if (audioEntry.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Audio recording is too large." },
      { status: 413 }
    );
  }

  const rawLang = formData.get("languageId");
  const languageId: LanguageId =
    typeof rawLang === "string" && isValidLanguageId(rawLang) ? rawLang : DEFAULT_LANGUAGE_ID;

  const audioBytes = await audioEntry.arrayBuffer();
  const mimeType = audioEntry.type || "audio/webm";
  const ext = mimeType.includes("mp4")
    ? "mp4"
    : mimeType.includes("ogg")
    ? "ogg"
    : mimeType.includes("wav")
    ? "wav"
    : "webm";

  const config = getWhisperConfig(languageId);
  let lastStatus = 500;
  let lastErrorMsg = "Speech transcription failed.";

  for (const model of config.models) {
    const groqForm = new FormData();
    groqForm.append(
      "file",
      new Blob([audioBytes], { type: mimeType }),
      `recording.${ext}`
    );
    groqForm.append("model", model);
    groqForm.append("response_format", "verbose_json");
    groqForm.append("temperature", "0");
    if (config.language) {
      groqForm.append("language", config.language);
    }
    if (config.prompt) {
      groqForm.append("prompt", config.prompt);
    }

    try {
      const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: groqForm,
        signal: request.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as WhisperVerboseResponse;
        const rawText = (data.text ?? "").trim();

        if (isLikelyHallucination(rawText, config.prompt, data.segments)) {
          return NextResponse.json({
            text: "",
            language: data.language ?? null,
            model,
          });
        }

        return NextResponse.json({
          text: rawText,
          language: data.language ?? null,
          model,
        });
      }

      lastStatus = res.status;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        lastErrorMsg = errJson?.error?.message || `Groq Whisper returned status ${res.status}.`;
      } catch {
        lastErrorMsg = `Groq Whisper returned status ${res.status}.`;
      }

      // Only retry with fallback model on rate limit or transient 5xx
      if (res.status !== 429 && res.status < 500) {
        break;
      }
    } catch (err) {
      if (request.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      lastErrorMsg = err instanceof Error ? err.message : "Network error contacting Whisper.";
    }
  }

  return NextResponse.json(
    {
      code: lastStatus === 429 ? "RATE_LIMIT" : "SERVER",
      message:
        lastStatus === 429
          ? "Voice transcription rate limit reached momentarily. Wait a few seconds and try again."
          : lastErrorMsg,
    },
    { status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 500 }
  );
}
