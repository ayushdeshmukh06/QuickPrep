"use server";

import { db } from "@/firebase/admin";
import { getCurrentUser } from "@/lib/actions/auth.action";
import { ollamaChat } from "@/lib/ollama";

export async function createFeedback(params: CreateFeedbackParams) {
  const { interviewId, userId, transcript, feedbackId } = params;
  try {
    const user = await getCurrentUser();
    if (!user || user.id !== userId) throw new Error("Please sign in to save feedback.");
    const answers = transcript.filter((line) => line.role === "user" && line.content.trim());
    if (!answers.length) throw new Error("Answer at least one question before requesting feedback.");
    const ref = feedbackId ? db.collection("feedback").doc(feedbackId) : db.collection("feedback").doc();
    if (feedbackId) {
      const existing = await ref.get();
      if (existing.exists && existing.data()?.userId !== userId) throw new Error("Feedback does not belong to this user.");
    }
    await ref.set({
      interviewId, userId, transcript: transcript.slice(-40),
      scored: false, status: "pending", totalScore: 0, categoryScores: [], strengths: [],
      areasForImprovement: [], finalAssessment: `You answered ${answers.length} question${answers.length === 1 ? "" : "s"}. Your feedback is being generated.`,
      createdAt: new Date().toISOString(),
    });
    return { success: true, feedbackId: ref.id };
  } catch (error) {
    console.error("Feedback save error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Could not save feedback." };
  }
}

export async function generateScoredFeedback(feedbackId: string) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new Error("Please sign in again.");
    const ref = db.collection("feedback").doc(feedbackId);
    const snapshot = await ref.get();
    const existing = snapshot.data();
    if (!existing || existing.userId !== user.id) throw new Error("Feedback not found.");
    if (existing.status === "ready") return { success: true };
    if (!Array.isArray(existing.transcript) || !existing.transcript.length)
      throw new Error("This older feedback has no saved transcript. Retake the interview to generate a score.");

    const content = await ollamaChat(
      "Evaluate this mock interview fairly. Return only JSON matching the schema. Scores are integers from 0 to 100. Give specific, actionable comments tied to the candidate's actual answers.",
      JSON.stringify(existing.transcript),
      { type: "object", properties: {
        totalScore: { type: "integer" },
        categoryScores: { type: "array", items: { type: "object", properties: {
          name: { type: "string" }, score: { type: "integer" }, comment: { type: "string" },
        }, required: ["name", "score", "comment"] } },
        strengths: { type: "array", items: { type: "string" } },
        areasForImprovement: { type: "array", items: { type: "string" } },
        finalAssessment: { type: "string" },
      }, required: ["totalScore", "categoryScores", "strengths", "areasForImprovement", "finalAssessment"] }
    );
    const feedback = JSON.parse(content);
    if (!Number.isFinite(feedback.totalScore) || !Array.isArray(feedback.categoryScores) ||
      !Array.isArray(feedback.strengths) || !Array.isArray(feedback.areasForImprovement) ||
      typeof feedback.finalAssessment !== "string") throw new Error("Ollama returned incomplete feedback.");
    await ref.update({ ...feedback, scored: true, status: "ready" });
    return { success: true };
  } catch (error) {
    console.error("Feedback generation error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Could not generate feedback." };
  }
}

export async function getInterviewById(id: string): Promise<Interview | null> {
  const interview = await db.collection("interviews").doc(id).get();
  return interview.data() as Interview | null;
}

export async function getFeedbackByInterviewId(params: GetFeedbackByInterviewIdParams): Promise<Feedback | null> {
  const { interviewId, userId } = params;
  const snapshot = await db.collection("feedback")
    .where("interviewId", "==", interviewId).where("userId", "==", userId).limit(1).get();
  if (snapshot.empty) return null;
  const doc = snapshot.docs[0];
  return { id: doc.id, ...doc.data() } as Feedback;
}

export async function getLatestInterviews(params: GetLatestInterviewsParams): Promise<Interview[] | null> {
  const { userId, limit = 20 } = params;
  const interviews = await db.collection("interviews").orderBy("createdAt", "desc")
    .where("finalized", "==", true).where("userId", "!=", userId).limit(limit).get();
  return interviews.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as Interview[];
}

export async function getInterviewsByUserId(userId: string): Promise<Interview[] | null> {
  const interviews = await db.collection("interviews").where("userId", "==", userId).orderBy("createdAt", "desc").get();
  return interviews.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as Interview[];
}
