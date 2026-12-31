const apiKey = process.env.OPENROUTER_API_KEY;
const model = process.env.OPENROUTER_MODEL || "openai/gpt-4o";
const baseUrl = "https://openrouter.ai/api/v1";

export async function ollamaChat(
  system: string,
  user: string,
  format?: object,
  timeoutMs = 120000
): Promise<string> {
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  let response: Response;

  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-OpenRouter-Title": "QuickPrep",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.3,
        max_tokens:3000,
        ...(format ? {
          response_format: { type: "json_object" },
        } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new Error("OpenRouter took too long to respond.");
    }

    throw new Error("Cannot connect to OpenRouter API.");
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(
      `OpenRouter returned ${response.status}: ${detail}`
    );
  }

  const data = await response.json();

  const content = data.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    throw new Error("OpenRouter returned an empty response.");
  }

  return content;
}
