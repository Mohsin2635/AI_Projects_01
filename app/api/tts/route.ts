import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { NextResponse } from "next/server";
import { DEFAULT_LANGUAGE_ID, isValidLanguageId, type LanguageId } from "@/lib/languages";
import { containsUrduScript } from "@/lib/speech";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type VoicePreset = "female" | "male";

const MAX_TTS_CHARS = 1200;

const ROMAN_URDU_HINT_RE =
  /\b(kya|hai|hain|mein|nahi|nhi|aap|tum|hum|aur|bhi|bohot|bahut|kaise|kyun|samjhao|batao|salam|shukriya|zyada|matlab|karna|hota|hoti|kaam|zaroori)\b/i;

function selectNeuralVoice(
  text: string,
  languageId: LanguageId,
  voicePreset: VoicePreset
): string {
  // 1. Any Urdu/Arabic script -> native Pakistani Urdu Neural voice
  if (containsUrduScript(text) || languageId === "urdu") {
    return voicePreset === "male" ? "ur-PK-AsadNeural" : "ur-PK-UzmaNeural";
  }

  // 2. Roman Urdu -> South Asian neural voice for natural Urdu pronunciation + clear English tech terms
  if (languageId === "roman-urdu" || (languageId === "auto" && ROMAN_URDU_HINT_RE.test(text))) {
    return voicePreset === "male" ? "en-IN-PrabhatNeural" : "en-IN-NeerjaNeural";
  }

  // 3. English -> crisp US English neural voice
  return voicePreset === "male" ? "en-US-GuyNeural" : "en-US-AriaNeural";
}

function sanitizeForSsml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TTS_CHARS)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function synthesizeWithEdgeTts(
  text: string,
  voice: string,
  rate: string
): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const audioBuffer = Buffer.concat(chunks);
    if (audioBuffer.length === 0) {
      throw new Error("Empty audio returned from neural TTS.");
    }
    return audioBuffer;
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export async function POST(request: Request): Promise<Response> {
  let body: { text?: unknown; languageId?: unknown; voicePreset?: unknown };
  try {
    body = (await request.json()) as {
      text?: unknown;
      languageId?: unknown;
      voicePreset?: unknown;
    };
  } catch {
    return NextResponse.json({ message: "Invalid JSON payload." }, { status: 400 });
  }

  const rawText = typeof body.text === "string" ? sanitizeForSsml(body.text) : "";
  if (!rawText) {
    return NextResponse.json({ message: "Text is required for TTS." }, { status: 400 });
  }

  const languageId: LanguageId =
    typeof body.languageId === "string" && isValidLanguageId(body.languageId)
      ? body.languageId
      : DEFAULT_LANGUAGE_ID;

  const voicePreset: VoicePreset = body.voicePreset === "male" ? "male" : "female";
  const voice = selectNeuralVoice(rawText, languageId, voicePreset);
  const rate = containsUrduScript(rawText) ? "+2%" : "+4%";

  // Try neural synthesis with 1 automatic retry for occasional WebSocket hiccups
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    try {
      const mp3Buffer = await synthesizeWithEdgeTts(rawText, voice, rate);
      return new Response(new Uint8Array(mp3Buffer), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
          "X-TTS-Voice": voice,
        },
      });
    } catch (err) {
      lastError = err;
    }
  }

  return NextResponse.json(
    {
      message:
        lastError instanceof Error ? lastError.message : "Neural TTS synthesis failed.",
    },
    { status: 502 }
  );
}
