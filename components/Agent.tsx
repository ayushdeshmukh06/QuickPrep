"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createFeedback } from "@/lib/actions/general.action";
import { parseIntakeAnswer } from "@/lib/interview-intake";

type Line = { role: "user" | "assistant"; content: string };
type RecognitionResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type RecognitionError = { error: string };
type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: RecognitionResult) => void) | null;
  onerror: ((event: RecognitionError) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserRecognition;
  webkitSpeechRecognition?: new () => BrowserRecognition;
};

const prompts = [
  "What job role would you like to prepare for?",
  "What experience level: junior, mid-level, or senior?",
  "Which technologies should I cover? You can name several.",
  "Should this be technical, behavioral, system design, or mixed?",
  "How many interview questions would you like, from one to fifteen?",
];

export default function Agent({ userName, userId, interviewId, feedbackId, type, questions = [] }: AgentProps) {
  const router = useRouter();
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [microphoneError, setMicrophoneError] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<Line[]>([]);
  const [index, setIndex] = useState(0);
  const [details, setDetails] = useState<string[]>([]);
  const [complete, setComplete] = useState(false);
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState("");
  const recognition = useRef<BrowserRecognition | null>(null);
  const inputHandler = useRef<(value: string) => void>(() => {});
  const pending = useRef(false);
  const sessionActive = useRef(false);
  const completeRef = useRef(false);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishing = useRef(false);
  const alive = useRef(true);
  const transcript = useRef<Line[]>([]);
  const stopAudio = useRef<() => void>(() => {});

  useEffect(() => {
    setRecognitionSupported(!!((window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition));
    const speech = window.speechSynthesis;
    const refreshVoices = () => {
      const english = speech.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("en"));
      setVoices(english);
      setVoiceName((current) => current ||
        english.find((voice) => /natural|neural|online/i.test(voice.name))?.name ||
        english.find((voice) => /google/i.test(voice.name))?.name || english[0]?.name || "");
    };
    refreshVoices();
    speech.addEventListener("voiceschanged", refreshVoices);
    alive.current = true;
    return () => {
      alive.current = false;
      sessionActive.current = false;
      if (restartTimer.current) clearTimeout(restartTimer.current);
      recognition.current?.stop();
      stopAudio.current();
      speech.removeEventListener("voiceschanged", refreshVoices);
      speech.cancel();
    };
  }, []);

  function addLine(role: Line["role"], content: string) {
    const line = { role, content };
    transcript.current.push(line);
    setHistory([...transcript.current]);
  }

  function browserSpeak(content: string): Promise<void> {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(content);
      const selected = window.speechSynthesis.getVoices().find((voice) => voice.name === voiceName);
      if (selected) utterance.voice = selected;
      utterance.lang = selected?.lang || "en-US";
      utterance.rate = 1;
      utterance.onend = utterance.onerror = () => { if (alive.current) setSpeaking(false); resolve(); };
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
    });
  }

  async function speak(content: string): Promise<void> {
    stopAudio.current();
    return browserSpeak(content);
  }

  function say(content: string): Promise<void> {
    addLine("assistant", content);
    return speak(content);
  }

  function previewVoice() {
    void speak("Hello. This is how my voice sounds.");
  }

  async function begin() {
    if (started) return;
    if (!(window as SpeechWindow).SpeechRecognition && !(window as SpeechWindow).webkitSpeechRecognition) {
      setError("Speech recognition is unavailable. Open QuickPrep in Chrome or Edge and allow microphone access.");
      return;
    }
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      microphone.getTracks().forEach((track) => track.stop());
    } catch {
      setError("Microphone access is required for the voice session. Allow microphone access and try again.");
      return;
    }
    setError("");
    sessionActive.current = true;
    setStarted(true);
    if (type === "generate") await say(`Hello ${userName}. I will help set up your practice interview. ${prompts[0]}`);
    else if (questions.length) await say(`Hello ${userName}. Let's begin your interview. ${questions[0]}`);
    else { setError("This interview has no questions."); sessionActive.current = false; }
    if (sessionActive.current) startListening();
  }

  async function submit(value: string) {
    const answer = value.trim();
    if (!answer || !started || pending.current || completeRef.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    addLine("user", answer);
    try {
      if (type === "generate") {
        if (index < prompts.length) {
          const value = parseIntakeAnswer(index, answer);
          if (!value) {
            await say(`I didn't catch that detail. ${prompts[index]}`);
            return;
          }
          const updated = [...details, value];
          setDetails(updated);
          const next = index + 1;
          setIndex(next);
          if (next < prompts.length) await say(prompts[next]);
          else await say(`Please confirm: role ${updated[0]}, level ${updated[1]}, technologies ${updated[2]}, interview type ${updated[3]}, and ${updated[4]} questions. Say yes to create it, or no to start over.`);
        } else if (/^(yes|yeah|yep|correct|confirm|sure|okay|ok)\b/i.test(answer)) {
          const level = details[1];
          const focus = details[3];
          const amount = Number(details[4]);
          if (!Number.isInteger(amount) || amount < 1 || amount > 15) {
            setIndex(4); setDetails(details.slice(0, 4));
            await say("I need a number between one and fifteen. How many questions would you like?");
          } else {
            const response = await fetch("/api/interviews/generate", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ role: details[0], level, techstack: details[2], type: focus, amount }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Could not create interview.");
            completeRef.current = true;
            setComplete(true);
            await say("Your interview is ready. Opening your dashboard.");
            router.push("/"); router.refresh();
          }
        } else {
          setDetails([]); setIndex(0);
          await say(`Let's start over. ${prompts[0]}`);
        }
      } else {
        const acknowledgment = "Thank you for your answer.";
        const next = index + 1;
        setIndex(next);
        if (next < questions.length) await say(`${acknowledgment} ${questions[next]}`);
        else {
          completeRef.current = true;
          setComplete(true);
          await say(`${acknowledgment} That concludes the interview. I am saving your answers now. Your detailed feedback will appear shortly.`);
          await finish();
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please retry.");
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
      if (sessionActive.current && !completeRef.current) startListening();
    }
  }
  inputHandler.current = (value) => { void submit(value); };

  async function finish() {
    if (finishing.current) return;
    if (!interviewId || !userId) {
      setError("Cannot save feedback: interview or user information is missing.");
      return;
    }
    finishing.current = true;
    completeRef.current = true;
    sessionActive.current = false;
    recognition.current?.stop();
    setListening(false);
    setComplete(true);
    setBusy(true);
    setError("");
    try {
      const result = await createFeedback({ interviewId, userId, feedbackId, transcript: transcript.current });
      if (!result.success) throw new Error(result.error || "Could not save feedback. Check that Ollama is running.");
      setFeedbackSaved(true);
      // A full navigation also works when the Next.js client router is still rendering this page.
      window.location.assign(`/interview/${encodeURIComponent(interviewId)}/feedback`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save feedback.");
    } finally {
      finishing.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function startListening() {
    const SpeechRecognition = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
    if (!SpeechRecognition || !sessionActive.current || completeRef.current || recognition.current) return;
    const instance = new SpeechRecognition();
    recognition.current = instance;
    instance.lang = "en-US";
    instance.interimResults = false;
    let receivedAnswer = false;
    let retry = true;
    instance.onresult = (event) => {
      if (receivedAnswer) return;
      receivedAnswer = true;
      retry = false;
      instance.stop();
      inputHandler.current(event.results[0][0].transcript);
    };
    instance.onerror = (event) => {
      setListening(false);
      if (event.error !== "no-speech" && event.error !== "aborted") {
        retry = false;
        setMicrophoneError(true);
        setError(`Microphone error: ${event.error}. Check microphone permission, then resume the voice session.`);
      }
    };
    instance.onend = () => {
      if (recognition.current === instance) recognition.current = null;
      setListening(false);
      if ((receivedAnswer ? !pending.current : retry) && sessionActive.current && !completeRef.current && alive.current) {
        restartTimer.current = setTimeout(() => { restartTimer.current = null; startListening(); }, 500);
      }
    };
    try {
      instance.start();
      setMicrophoneError(false);
      setListening(true);
    } catch {
      recognition.current = null;
      setMicrophoneError(true);
      setError("Could not start the microphone. Check browser permission and resume the voice session.");
    }
  }

  return (
    <>
      <div className="call-view">
        <div className="card-interviewer">
          <div className="avatar"><Image src="/ai-avatar.png" alt="AI interviewer" width={65} height={54} className="object-cover" />
            {speaking && <span className="animate-speak" />}
          </div>
          <h3>{type === "generate" ? "Interview Setup" : "AI Interviewer"}</h3>
        </div>
        <div className="card-border"><div className="card-content">
          <Image src="/user-avatar.png" alt="Your profile" width={120} height={120} className="rounded-full object-cover size-[120px]" />
          <h3>{userName}</h3>
        </div></div>
      </div>
      {history.length > 0 && <div className="transcript-border"><div className="transcript" aria-live="polite">
        <p>{history[history.length - 1].content}</p>
      </div></div>}
      {error && <p role="alert" className="text-center text-red-400 mt-4">{error}</p>}
      <div className="flex flex-col items-center gap-3 mt-5">
        {!started && <label className="flex items-center gap-2 text-sm text-gray-300">
          Voice
          <select aria-label="Voice" className="rounded-lg bg-dark-200 border border-gray-600 px-3 py-2 max-w-xs"
            value={voiceName} onChange={(event) => setVoiceName(event.target.value)}>
            {voices.map((voice) => <option key={`${voice.name}-${voice.lang}`} value={voice.name}>{voice.name} ({voice.lang})</option>)}
          </select>
          <button type="button" className="underline" onClick={previewVoice}>Preview</button>
        </label>}
        {complete && type === "interview" && <>
          <p className="text-sm text-gray-400">{busy ? "Saving feedback…" : feedbackSaved ? "Feedback saved. Opening your results…" : "Interview finished"}</p>
          {feedbackSaved && interviewId && <a className="btn-call" href={`/interview/${encodeURIComponent(interviewId)}/feedback`}>View feedback</a>}
          {!busy && !feedbackSaved && <button className="btn-call" type="button" onClick={() => void finish()}>Retry saving feedback</button>}
        </>}
        {!started ? <button className="btn-call" onClick={() => void begin()}>Start voice session</button> : !complete && <>
          <p className="text-sm text-gray-400" aria-live="polite">{speaking ? "Interviewer speaking…" : busy ? "Preparing the next prompt…" : listening ? "Listening—answer aloud" : "Starting microphone…"}</p>
          {!recognitionSupported && <p role="alert" className="text-sm text-red-400">Speech recognition is unavailable in this browser. Use Chrome or Edge with microphone permission.</p>}
          {microphoneError && <button className="btn-call" type="button" onClick={() => { setError(""); startListening(); }}>Resume voice session</button>}
          {type === "interview" && index > 0 && <button className="text-sm underline" onClick={() => void finish()}>Finish and view feedback</button>}
        </>}
      </div>
    </>
  );
}
