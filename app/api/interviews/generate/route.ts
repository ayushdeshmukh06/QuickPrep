import { db } from "@/firebase/admin";
import { getCurrentUser } from "@/lib/actions/auth.action";
import { getRandomInterviewCover } from "@/lib/utils";
import { ollamaChat } from "@/lib/ollama";
import { parseIntakeAnswer } from "@/lib/interview-intake";

export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Sign in to create an interview." }, { status: 401 });
    const { role, level, techstack, type, amount } = await request.json();
    const normalizedRole = typeof role === "string" ? parseIntakeAnswer(0, role) : null;
    if (!normalizedRole || role.length > 100 ||
      typeof level !== "string" || !["Junior", "Mid-level", "Senior"].includes(level) ||
      typeof techstack !== "string" || !techstack.trim() || techstack.length > 300 ||
      typeof type !== "string" || !["Technical", "Behavioral", "System Design", "Mixed"].includes(type) ||
      !Number.isInteger(amount) || amount < 1 || amount > 15) {
      return Response.json({ error: "Check the interview details and try again." }, { status: 400 });
    }
    const content = await ollamaChat(
      "Create realistic mock interview questions. Return only JSON matching the schema. No answers. Exactly the requested count.",
      JSON.stringify({ role: normalizedRole, level, techstack, type, amount }),
      { type: "object", properties: { questions: { type: "array", items: { type: "string" } } }, required: ["questions"] }
    );
    const parsed = JSON.parse(content);
    const questions: string[] = [];
    function addQuestions(candidates: unknown) {
      if (!Array.isArray(candidates)) return;
      for (const item of candidates) {
        if (typeof item !== "string") continue;
        const question = item.trim();
        if (question.length < 12 || question.length > 600 ||
          questions.some((existing) => existing.toLowerCase() === question.toLowerCase())) continue;
        questions.push(question);
      }
    }
    addQuestions(parsed.questions);
    // Smaller local models sometimes ignore the requested array length. Fill gaps in batches.
    for (let attempt = 0; questions.length < amount && attempt < 3; attempt++) {
      const missing = amount - questions.length;
      const extra = await ollamaChat(
        `Write ${missing} new mock interview questions. Return JSON only. Avoid repeating earlier questions.`,
        JSON.stringify({ role: normalizedRole, level, techstack, type, count: missing, existingQuestions: questions }),
        { type: "object", properties: { questions: { type: "array", items: { type: "string" } } }, required: ["questions"] }
      );
      addQuestions(JSON.parse(extra).questions);
    }
    if (questions.length < amount) throw new Error(`The model generated ${questions.length} of ${amount} questions. Try a smaller number or a larger Ollama model.`);
    const ref = await db.collection("interviews").add({
      role: normalizedRole, level, techstack: techstack.split(",").map((s: string) => s.trim()).filter(Boolean),
      type, questions: questions.slice(0, amount), userId: user.id, finalized: true,
      coverImage: getRandomInterviewCover(), createdAt: new Date().toISOString(),
    });
    return Response.json({ success: true, interviewId: ref.id });
  } catch (error) {
    console.error("Interview creation error:", error);
    return Response.json({ error: error instanceof Error ? error.message : "Interview creation failed." }, { status: 500 });
  }
}