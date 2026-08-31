export function needsQuestionSplit(question: string): boolean {
  const questionMarks = (question.match(/[？?]/g) ?? []).length;
  if (questionMarks >= 2) return true;
  return (
    /还有|另外|同时|顺便|分别|以及/.test(question) &&
    questionMarks >= 1
  );
}

export function parseQuestionList(
  content: string,
  fallback: string,
): string[] {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as { questions?: unknown };
    if (Array.isArray(parsed.questions)) {
      const questions = parsed.questions
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean);
      if (questions.length) return questions;
    }
  } catch {
    // fall through to deterministic fallback
  }
  return [fallback];
}

export function formatQuestionList(questions: string[]): string {
  return questions
    .map((question, index) => `${index + 1}. ${question}`)
    .join("\n");
}
