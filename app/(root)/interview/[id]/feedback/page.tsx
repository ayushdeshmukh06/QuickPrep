import dayjs from "dayjs";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import {
  getFeedbackByInterviewId,
  getInterviewById,
} from "@/lib/actions/general.action";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/actions/auth.action";
import FeedbackGenerator from "@/components/FeedbackGenerator";
import { parseIntakeAnswer } from "@/lib/interview-intake";

const Feedback = async ({ params }: RouteParams) => {
  const { id } = await params;
  const user = await getCurrentUser();

  const interview = await getInterviewById(id);
  if (!interview) redirect("/");

  const feedback = await getFeedbackByInterviewId({
    interviewId: id,
    userId: user?.id!,
  });

  if (!feedback) {
    return <section className="section-feedback">
      <h1 className="text-4xl font-semibold">Feedback is not available yet</h1>
      <p>Your interview feedback has not been saved. Return to the interview and use “Retry saving feedback.”</p>
      <Button asChild className="btn-primary"><Link href={`/interview/${id}`}>Back to interview</Link></Button>
    </section>;
  }

  const rawCategoryScores = feedback?.categoryScores;

  let categoryScores = rawCategoryScores;

  // ✅ Handle string → parse JSON
  if (typeof rawCategoryScores === "string") {
    try {
      categoryScores = JSON.parse(rawCategoryScores);
    } catch (e) {
      console.error("Invalid JSON:", e);
      categoryScores = [];
    }
  }

  // ✅ Ensure it's always an array
  if (!Array.isArray(categoryScores)) {
    categoryScores = [];
  }

  return (
    <section className="section-feedback">
      <div className="flex flex-row justify-center">
        <h1 className="text-4xl font-semibold">
          Feedback on the Interview -{" "}
          <span className="capitalize">{parseIntakeAnswer(0, interview.role) || interview.role}</span> Interview
        </h1>
      </div>

      <div className="flex flex-row justify-center ">
        <div className="flex flex-row gap-5">
          {/* Overall Impression */}
          <div className="flex flex-row gap-2 items-center">
            <Image src="/star.svg" width={22} height={22} alt="star" />
            <p>
              Overall Impression:{" "}
              {(feedback as (Feedback & { scored?: boolean }) | null)?.scored === false ? "Score unavailable" : <><span className="text-primary-200 font-bold">{feedback?.totalScore ?? "N/A"}</span>/100</>}
            </p>
          </div>

          {/* Date */}
          <div className="flex flex-row gap-2">
            <Image src="/calendar.svg" width={22} height={22} alt="calendar" />
            <p>
              {feedback?.createdAt
                ? dayjs(feedback.createdAt).format("MMM D, YYYY h:mm A")
                : "N/A"}
            </p>
          </div>
        </div>
      </div>

      <hr />

      <p>{feedback?.finalAssessment}</p>
      {(feedback as Feedback & { status?: string }).status === "pending" &&
        <FeedbackGenerator feedbackId={feedback.id} autoStart />}

      {/* Interview Breakdown */}
      <div className="flex flex-col gap-4">
        <h2>Breakdown of the Interview:</h2>

        {categoryScores.length > 0 ? (
          categoryScores.map((category, index) => (
            <div key={index}>
              <p className="font-bold">
                {index + 1}. {category.name} ({category.score}/100)
              </p>
              <p>{category.comment}</p>
            </div>
          ))
        ) : (
          <p className="text-gray-500">No feedback available</p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h3>Strengths</h3>
        <ul>
          {feedback?.strengths?.map((strength, index) => (
            <li key={index}>{strength}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-3">
        <h3>Areas for Improvement</h3>
        <ul>
          {feedback?.areasForImprovement?.map((area, index) => (
            <li key={index}>{area}</li>
          ))}
        </ul>
      </div>

      <div className="buttons">
        <Button className="btn-secondary flex-1">
          <Link href="/" className="flex w-full justify-center">
            <p className="text-sm font-semibold text-primary-200 text-center">
              Back to dashboard
            </p>
          </Link>
        </Button>

        <Button className="btn-primary flex-1">
          <Link
            href={`/interview/${id}`}
            className="flex w-full justify-center"
          >
            <p className="text-sm font-semibold text-black text-center">
              Retake Interview
            </p>
          </Link>
        </Button>
      </div>
    </section>
  );
};

export default Feedback;
