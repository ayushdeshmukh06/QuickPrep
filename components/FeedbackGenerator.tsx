"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { generateScoredFeedback } from "@/lib/actions/general.action";

export default function FeedbackGenerator({ feedbackId, autoStart }: { feedbackId: string; autoStart: boolean }) {
  const router = useRouter();
  const launched = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const result = await generateScoredFeedback(feedbackId);
      if (!result.success) throw new Error(result.error || "Could not generate feedback.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not generate feedback.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (autoStart && !launched.current) {
      launched.current = true;
      void generate();
    }
  // Run once when this feedback page mounts; the Retry button handles later attempts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, feedbackId]);

  return <div className="flex flex-col items-center gap-3 text-center">
    <p aria-live="polite">{busy ? "Ollama is evaluating your answers. Keep this page open until scoring finishes." : error || "Your answers are saved. Generate a detailed score when Ollama is available."}</p>
    {!busy && <button type="button" className="btn-primary rounded-lg px-4 py-2" onClick={() => void generate()}>
      {error ? "Retry generating feedback" : "Generate scored feedback"}
    </button>}
  </div>;
}
