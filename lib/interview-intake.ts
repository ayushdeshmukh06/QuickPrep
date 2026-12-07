const numberWords = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];

/** Extract one interview setup field from a natural spoken answer. Return null when unclear. */
export function parseIntakeAnswer(step: number, spoken: string): string | null {
  const answer = spoken.trim().replace(/[.!?]+$/, "").trim();
  if (!answer) return null;

  if (step === 0) {
    const role = answer
      .replace(/^(?:(?:hi|hello)[, ]+)?(?:i(?:'d| would)? like to |i want to |i am |i'm |please )?(?:practice|prepare|train|apply|interview|be considered)(?:ing)?\s*(?:for|as|to be|for a|for an)?\s*/i, "")
      .replace(/^(?:(?:a|an|the)\s+)?(?:(?:job|position|role)\s+(?:of|as|for)\s+)/i, "")
      .replace(/^(?:a|an|the)\s+/i, "")
      .replace(/(?:\s+(?:job|position|role|interview))+\s*$/i, "")
      .trim();
    return role && role.split(/\s+/).length <= 8 && !/^(?:yes|no|okay)$/i.test(role) ? role : null;
  }

  if (step === 1) {
    if (/\b(?:senior|experienced|lead)\b/i.test(answer)) return "Senior";
    if (/\b(?:mid(?:dle)?[ -]?level|intermediate)\b/i.test(answer)) return "Mid-level";
    if (/\b(?:junior|entry[ -]?level|beginner|fresher|fresh graduate)\b/i.test(answer)) return "Junior";
    return null;
  }

  if (step === 2) {
    const technologies = answer
      .replace(/^(?:i(?:'d| would)? like to |i want to |please )?(?:cover|include|focus on|practice|use|learn|work with)\s*/i, "")
      .replace(/^(?:the\s+)?(?:technologies|tech(?:nology)? stack|stack)\s+(?:is|are|would be)\s*/i, "")
      .replace(/^(?:with|on|about|using)\s+/i, "")
      .replace(/\s+(?:technologies|tech stack|please)$/i, "")
      .replace(/\s+and\s+/gi, ", ")
      .split(/,|;/)
      .map((item) => item.trim())
      .filter(Boolean);
    return technologies.length && technologies.length <= 12 && technologies.every((item) => item.split(/\s+/).length <= 5)
      ? technologies.join(", ") : null;
  }

  if (step === 3) {
    if (/\b(?:mixed|mix|both|combination)\b/i.test(answer)) return "Mixed";
    if (/\b(?:system[ -]?design|architecture)\b/i.test(answer)) return "System Design";
    if (/\b(?:behavioral|behavioural|hr|soft[ -]?skills)\b/i.test(answer)) return "Behavioral";
    if (/\b(?:technical|coding|programming)\b/i.test(answer)) return "Technical";
    return null;
  }

  if (step === 4) {
    const digits = answer.match(/\b\d+\b/);
    const wordIndex = numberWords.findIndex((word) => new RegExp(`\\b${word}\\b`, "i").test(answer));
    const amount = digits ? Number(digits[0]) : wordIndex + 1;
    return Number.isInteger(amount) && amount >= 1 && amount <= 15 ? String(amount) : null;
  }
  return null;
}
