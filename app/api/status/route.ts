import { NextResponse } from "next/server";
import type { ApiStatusResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

function isPlaceholderKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return (
    normalized.length < 10 ||
    normalized.includes("your_groq_api_key") ||
    normalized.includes("replace_me") ||
    normalized === "gsk_..."
  );
}

export async function GET(): Promise<NextResponse<ApiStatusResponse>> {
  const apiKey = process.env.GROQ_API_KEY?.trim();

  if (!apiKey) {
    return NextResponse.json(
      { configured: false, reason: "missing" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (isPlaceholderKey(apiKey)) {
    return NextResponse.json(
      { configured: false, reason: "placeholder" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { configured: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
