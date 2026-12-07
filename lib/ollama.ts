const baseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
const model = process.env.OLLAMA_MODEL || "llama3.2:3b";

export async function ollamaChat(system: string, user: string, format?: object, timeoutMs = 120000): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, stream: false, ...(format ? { format } : {}), messages: [
        { role: "system", content: system }, { role: "user", content: user },
      ], options: { temperature: 0.3 } }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))
      throw new Error("Ollama took too long to respond.");
    throw new Error(`Cannot reach Ollama at ${baseUrl}. Start Ollama and pull ${model}.`);
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Ollama returned ${response.status}: ${detail}`);
  }
  const data = await response.json();
  if (typeof data.message?.content !== "string") throw new Error("Ollama returned an empty response.");
  return data.message.content;
}
