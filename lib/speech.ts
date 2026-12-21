const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "vs",
  "etc",
  "eg",
  "ie",
  "fig",
  "no",
  "vol",
  "inc",
  "ltd",
  "dept",
  "est",
  "approx",
]);

/**
 * Strips markdown formatting and non-verbal artifacts so browser TTS
 * reads streamed LLM responses naturally and fluidly.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    // Remove fenced code blocks completely and replace with a short spoken hint
    .replace(/```[\s\S]*?```/g, " code snippet omitted. ")
    // Remove inline backticks while keeping content
    .replace(/`([^`]+)`/g, "$1")
    // Convert markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    // Strip markdown headings, blockquotes, list markers
    .replace(/^\s{0,3}(#{1,6}|>|-|\*|\+)\s+/gm, "")
    // Strip bold / italic / strikethrough markers
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    // Collapse whitespace
    .replace(/\s+/g, " ")
    .trim();
}

function endsWithAbbreviation(text: string): boolean {
  const match = text.match(/([A-Za-z]+)\.$/);
  if (!match) return false;
  const token = match[1].toLowerCase();
  if (ABBREVIATIONS.has(token)) return true;
  // Single capital letter initial (e.g., "J." or "U.S.")
  if (match[1].length === 1) return true;
  return false;
}

/**
 * Incrementally extracts complete, speakable sentences from a live streaming
 * token buffer so TTS can begin within < 1s without waiting for stream end.
 */
export function extractSpeakableSentences(
  buffer: string,
  options?: { isFirstChunk?: boolean }
): { sentences: string[]; remainder: string } {
  const sentences: string[] = [];
  let working = buffer;

  // Never split inside an unclosed fenced code block
  const fenceMatches = working.match(/```/g);
  if (fenceMatches && fenceMatches.length % 2 === 1) {
    return { sentences, remainder: working };
  }

  let guard = 0;
  while (working.length > 0 && guard < 25) {
    guard += 1;

    // 1. Look for standard sentence terminators (. ! ?) followed by whitespace or newline
    //    or a double newline paragraph boundary.
    let splitIndex = -1;

    for (let i = 0; i < working.length; i += 1) {
      const ch = working[i];
      const next = working[i + 1];

      // Paragraph break
      if (ch === "\n" && next === "\n") {
        splitIndex = i + 2;
        break;
      }

      // Single newline when preceded by substantive clause (e.g., bullet list item)
      if (ch === "\n" && i >= 24) {
        splitIndex = i + 1;
        break;
      }

      if (ch === "." || ch === "!" || ch === "?" || ch === "۔" || ch === "؟") {
        // Wait until we see trailing whitespace so we don't split decimals (3.14) or ellipses mid-token
        if (
          next === " " ||
          next === "\n" ||
          next === "\t" ||
          next === '"' ||
          next === "'" ||
          ch === "۔" ||
          ch === "؟"
        ) {
          const candidate = working.slice(0, i + 1).trim();

          // Skip numbered list markers like "1." or "2."
          if (/^\d+\.$/.test(candidate)) {
            continue;
          }
          // Skip decimal numbers like "3.14" or "v2.0"
          const prev = i > 0 ? working[i - 1] : "";
          const afterNext = working[i + 1] ?? "";
          if (ch === "." && /\d/.test(prev) && /\d/.test(afterNext)) {
            continue;
          }
          // Skip common abbreviations like "Dr." or "e.g."
          if (ch === "." && endsWithAbbreviation(candidate)) {
            continue;
          }
          if (candidate.length >= 2) {
            splitIndex = next === '"' || next === "'" ? i + 2 : i + 1;
            break;
          }
        }
      }
    }

    // 2. Ultra-low-latency clause flush for the very first spoken chunk:
    //    If the AI writes a very long opening sentence without a period, break at a comma/colon/semicolon after ~85 chars
    if (splitIndex === -1 && options?.isFirstChunk && sentences.length === 0 && working.length >= 95) {
      const clauseMatch = working.slice(60).search(/[,;:،]\s/);
      if (clauseMatch !== -1) {
        splitIndex = 60 + clauseMatch + 1;
      }
    }

    if (splitIndex === -1) {
      break;
    }

    const rawChunk = working.slice(0, splitIndex);
    working = working.slice(splitIndex).replace(/^\s+/, "");

    const cleaned = cleanTextForSpeech(rawChunk);
    if (cleaned.length > 0) {
      sentences.push(cleaned);
    }
  }

  return { sentences, remainder: working };
}

/**
 * Detects whether a text chunk contains Urdu/Arabic script characters
 * so Web Speech TTS can dynamically choose an Urdu voice when needed.
 */
export function containsUrduScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/**
 * Estimates LLM token count in real time while streaming (roughly 4 chars/token
 * blended with word count for English prose).
 */
export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEstimate = trimmed.length / 4;
  const wordEstimate = trimmed.split(/\s+/).length * 1.3;
  return Math.max(1, Math.round((charEstimate + wordEstimate) / 2));
}
