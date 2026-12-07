/**
 * Lightweight HTTP client for the decoupled Python FastAPI NLP microservice.
 * Fails open to null if the microservice is offline so the Node.js gateway stays resilient.
 */
export async function gradeViaNlpMicroservice({
  questionText,
  referenceRubric,
  candidateAnswer,
  topicElo = 1200,
  questionElo = 1200
}) {
  const baseUrl = (process.env.NLP_SERVICE_URL || "").replace(/\/+$/, "");
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(`${baseUrl}/api/v1/grade-answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        question_text: questionText,
        reference_rubric: referenceRubric || questionText,
        candidate_answer: candidateAnswer,
        topic_elo: topicElo,
        question_elo: questionElo
      })
    });

    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
