import { getCurrentUser } from "@/lib/actions/auth.action";
import { ollamaChat } from "@/lib/ollama";

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    if (!await getCurrentUser()) return Response.json({ error: "Sign in first." }, { status: 401 });
    const { question, answer } = await request.json();
    if (typeof question !== "string" || question.length > 1000 || typeof answer !== "string" || answer.length > 4000) {
      return Response.json({ error: "Invalid response." }, { status: 400 });
    }
    const reply = await ollamaChat(
      "You are a warm professional interviewer. Briefly acknowledge the candidate's answer in one sentence. Do not judge the answer, ask another question, or add markdown.",
      `Interview question: ${question}\nCandidate answer: ${answer}`
    );
    return Response.json({ reply: reply.trim().slice(0, 350) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Local model unavailable." }, { status: 503 });
  }
}
