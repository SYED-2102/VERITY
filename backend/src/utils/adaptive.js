export const FIXED_ROUND_COUNTS = {
  hr: 3,
  technical: 6,
  behavioral: 3
};

export const DYNAMIC_BASELINE_COUNTS = {
  hr: 2,
  technical: 5,
  behavioral: 2
};

export const DYNAMIC_MAX_COUNTS = {
  hr: 5,
  technical: 12,
  behavioral: 5
};

export function jaccardSimilarity(strA, strB) {
  const tokenize = (s) =>
    new Set(
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, "")
        .split(/\s+/)
        .filter(Boolean)
    );

  const setA = tokenize(strA);
  const setB = tokenize(strB);

  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return intersection / union;
}

export function isQuestionUnique(candidateText, pastQuestions, threshold = 0.5) {
  return (pastQuestions || []).every(
    (oldQ) => jaccardSimilarity(candidateText, oldQ) < threshold
  );
}

/**
 * Dynamic Adaptive Round Controller (Algorithm 4.3)
 * Evaluates completed answers in the current round against baseline & max limits.
 */
export function evaluateDynamicExpansion(roundQuestions, maxLimit) {
  if (!Array.isArray(roundQuestions) || roundQuestions.length === 0) {
    return { expand: false };
  }
  if (roundQuestions.length >= maxLimit) {
    return { expand: false };
  }

  const avgScores = roundQuestions.map((q) => {
    const c = Number(q?.scores?.correctness ?? 3);
    const cl = Number(q?.scores?.clarity ?? 3);
    const d = Number(q?.scores?.depth ?? 3);
    return (c + cl + d) / 3;
  });

  const roundMean = avgScores.reduce((a, b) => a + b, 0) / avgScores.length;
  const recentTwo = roundQuestions.slice(-2);

  const hasRecentStruggle = recentTwo.some(
    (q) =>
      (q?.analysis?.confusion && q.analysis.confusion !== "none") ||
      (q?.analysis?.confidence !== null &&
        q?.analysis?.confidence !== undefined &&
        Number(q.analysis.confidence) <= 2)
  );

  if ((roundMean >= 2.5 && roundMean <= 3.7) || hasRecentStruggle) {
    const lastQ = roundQuestions[roundQuestions.length - 1];
    const lastScore = avgScores[avgScores.length - 1];
    const needsRemedialProbe =
      (lastQ?.analysis?.confusion && lastQ.analysis.confusion !== "none") ||
      lastScore < 2.5;

    return {
      expand: true,
      mode: needsRemedialProbe ? "remedial_probe" : "difficulty_step",
      targetTopic: lastQ.topic || "General",
      nextDifficulty: needsRemedialProbe
        ? Math.max(1, Number(lastQ.difficulty || 2) - 1)
        : Math.min(5, Math.max(1, Number(lastQ.difficulty || 2) + (lastScore > 3.7 ? 1 : -1)))
    };
  }

  return { expand: false };
}

export function computeTextDeliveryMetrics(answerText) {
  const cleaned = String(answerText || "").trim();
  const words = cleaned ? cleaned.split(/\s+/).filter(Boolean) : [];
  const fillerRegex = /\b(um+|uh+|like|basically|actually|literally|sort of|kind of|you know)\b/gi;
  const fillerMatches = cleaned.match(fillerRegex);

  return {
    wordCount: words.length,
    fillerCount: fillerMatches ? fillerMatches.length : 0
  };
}
