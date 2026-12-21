export type LanguageId = "auto" | "english" | "urdu" | "roman-urdu";

export interface LanguageConfig {
  id: LanguageId;
  label: string;
  shortLabel: string;
  sttLang: string;
  ttsLang: "auto" | "en-US" | "ur-PK";
  description: string;
  systemInstruction: string;
}

export const LANGUAGES: readonly LanguageConfig[] = [
  {
    id: "auto",
    label: "Auto (EN / اردو / Roman)",
    shortLabel: "Auto",
    sttLang: "auto (EN/UR)",
    ttsLang: "auto",
    description:
      "Automatically understands spoken & typed English, Urdu, or Roman Urdu and replies in the same language.",
    systemInstruction: [
      "LANGUAGE MATCHING RULE (STRICT):",
      "- Always detect the language and script of the user's latest message and reply in that EXACT same language and script.",
      "- You fully understand natural Pakistani Urdu (اردو), Roman Urdu, and mixed Urdu-English (code-switching).",
      "- If the user writes or speaks in English, reply in clear, natural English.",
      "- If the user writes or speaks in Urdu script (اردو), reply in clean, natural conversational Urdu script using proper Urdu punctuation (۔ and ؟).",
      "- If the user writes in Roman Urdu (Urdu words written with English letters, e.g., 'AI kya hota hai', 'mujhe samjhao'), reply in natural, clear Roman Urdu.",
      "- If the user explicitly asks you to switch languages, follow their request immediately.",
    ].join("\n"),
  },
  {
    id: "english",
    label: "English",
    shortLabel: "English",
    sttLang: "en-US",
    ttsLang: "en-US",
    description: "Voice input & responses in English (en-US).",
    systemInstruction:
      "LANGUAGE RULE: Always respond in clear, natural English regardless of input language unless explicitly asked to translate.",
  },
  {
    id: "urdu",
    label: "اردو (Urdu)",
    shortLabel: "اردو",
    sttLang: "ur-PK",
    ttsLang: "ur-PK",
    description: "Microphone listens in Urdu (ur-PK) and AI replies in Urdu script with Urdu voice.",
    systemInstruction: [
      "LANGUAGE RULE: Always respond in clean, natural, conversational Urdu script (اردو) suitable for spoken delivery.",
      "- Use proper Urdu punctuation (۔ and ؟) so sentences speak smoothly.",
      "- Keep technical AI terms simple and easy to pronounce in Urdu.",
    ].join("\n"),
  },
  {
    id: "roman-urdu",
    label: "Roman Urdu",
    shortLabel: "Roman Urdu",
    sttLang: "ur-PK",
    ttsLang: "en-US",
    description:
      "Speak in Urdu or type in Roman Urdu — AI replies in easy-to-read Roman Urdu.",
    systemInstruction: [
      "LANGUAGE RULE: Always respond in natural, friendly, conversational Roman Urdu (Pakistani Urdu written in English/Latin letters, e.g., 'Artificial Intelligence ek aisi technology hai...').",
      "- Do NOT use Urdu/Arabic script characters; write everything cleanly in Roman Urdu with simple technical terms.",
      "- Keep sentences short and clear.",
    ].join("\n"),
  },
] as const;

export const DEFAULT_LANGUAGE_ID: LanguageId = "auto";

export function isValidLanguageId(id: string): id is LanguageId {
  return LANGUAGES.some((lang) => lang.id === id);
}

export function getLanguageConfig(id: string): LanguageConfig {
  return LANGUAGES.find((lang) => lang.id === id) ?? LANGUAGES[0];
}

export const MULTILINGUAL_STARTER_PROMPTS: Record<
  Exclude<LanguageId, "auto" | "english">,
  readonly { title: string; prompt: string }[]
> = {
  urdu: [
    {
      title: "مصنوعی ذہانت کیا ہے؟",
      prompt: "آسان اردو میں تین مختصر جملوں میں بتائیں کہ مصنوعی ذہانت (AI) کیسے کام کرتی ہے؟",
    },
    {
      title: "وائیوا کی تیاری",
      prompt: "میری یونیورسٹی پریزنٹیشن کے لیے مشین لرننگ اور ڈیپ لرننگ کا فرق ایک سادہ مثال سے سمجھائیں۔",
    },
    {
      title: "اسٹریمنگ لیٹنسی",
      prompt: "ریئل ٹائم وائس چیٹ بوٹ میں ٹوکن اسٹریمنگ کیوں ضروری ہے؟ مختصر جواب دیں۔",
    },
    {
      title: "نیورل نیٹ ورک مثال",
      prompt: "نیورل نیٹ ورک کو انسانی دماغ کی مثال کے ساتھ آسان اردو میں سمجھائیں۔",
    },
  ],
  "roman-urdu": [
    {
      title: "AI Kya Hota Hai?",
      prompt: "Asaan Roman Urdu mein 3 mukhtasir jumlon mein batao ke Artificial Intelligence kaise kaam karti hai?",
    },
    {
      title: "Machine Learning vs Deep Learning",
      prompt: "Meri university AI viva presentation ke liye Machine Learning aur Deep Learning ka farq ek simple example ke saath samjhao.",
    },
    {
      title: "Token Streaming Kyun Fast Hai?",
      prompt: "Real-time voice chatbot mein token streaming aur TTFT kyun important hote hain? Short mein batao.",
    },
    {
      title: "Multi-Turn Memory Test",
      prompt: "Mera AI project real-time voice chatbot par hai. Is baat ko yaad rakho aur presentation shuru karne ke liye ek zabardast opening line do.",
    },
  ],
};
