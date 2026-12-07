import gc
import json
import math
import os
import re
from collections import Counter
from typing import Any, Dict, Optional

import httpx
import numpy as np


class LazyEmbedder:
    """
    Computes semantic similarity using lightweight NumPy TF-IDF cosine similarity by default
    (safe for Render's 512 MB RAM tier), and lazily loads sentence-transformers all-MiniLM-L6-v2
    only when USE_LOCAL_EMBEDDINGS=true.
    """

    def __init__(self, model_name: str = "all-MiniLM-L6-v2") -> None:
        self.model_name = model_name
        self._model = None
        self._load_failed = False
        gc.collect()

    @staticmethod
    def _local_embeddings_enabled() -> bool:
        return os.getenv("USE_LOCAL_EMBEDDINGS", "false").lower() == "true"

    def _ensure_loaded(self) -> Optional[Any]:
        if not self._local_embeddings_enabled():
            return None
        if self._model is not None:
            return self._model
        if self._load_failed:
            return None
        try:
            from sentence_transformers import SentenceTransformer

            self._model = SentenceTransformer(self.model_name)
            gc.collect()
            return self._model
        except Exception:
            self._load_failed = True
            return None

    def similarity(self, text_a: str, text_b: str) -> float:
        model = self._ensure_loaded()
        if model is not None:
            try:
                from sentence_transformers import util

                emb_a = model.encode(text_a, convert_to_tensor=True)
                emb_b = model.encode(text_b, convert_to_tensor=True)
                sim = float(util.cos_sim(emb_a, emb_b).item())
                return max(0.0, min(1.0, sim))
            except Exception:
                pass

        # Lightweight pure-Python / NumPy TF-IDF token cosine similarity (no torch/transformers)
        tokens_a = re.findall(r"[a-z0-9]+", text_a.lower())
        tokens_b = re.findall(r"[a-z0-9]+", text_b.lower())
        if not tokens_a or not tokens_b:
            return 0.0

        counts_a = Counter(tokens_a)
        counts_b = Counter(tokens_b)
        vocab = list(counts_a.keys() | counts_b.keys())

        len_a = float(len(tokens_a))
        len_b = float(len(tokens_b))
        tf_a = np.array([counts_a[w] / len_a for w in vocab], dtype=np.float64)
        tf_b = np.array([counts_b[w] / len_b for w in vocab], dtype=np.float64)
        df = np.array(
            [(1 if w in counts_a else 0) + (1 if w in counts_b else 0) for w in vocab],
            dtype=np.float64,
        )
        idf = np.log((2.0 + 1.0) / (df + 1.0)) + 1.0

        vec_a = tf_a * idf
        vec_b = tf_b * idf
        norm_a = float(np.linalg.norm(vec_a))
        norm_b = float(np.linalg.norm(vec_b))
        if norm_a == 0.0 or norm_b == 0.0:
            return 0.0
        sim = float(np.dot(vec_a, vec_b) / (norm_a * norm_b))
        return max(0.0, min(1.0, sim))


class HybridLLMClient:
    """Calls configured OpenAI-compatible LLM when available, otherwise uses anchored heuristic."""

    def __init__(self) -> None:
        self.base_url = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
        self.api_key = os.getenv("LLM_API_KEY", "")
        self.model = os.getenv("LLM_MODEL", "openai/gpt-oss-120b")

    def evaluate_rubric(
        self,
        question: str,
        rubric: str,
        answer: str,
        semantic_anchor: float,
    ) -> Dict[str, int]:
        if self.api_key and self.api_key != "your_groq_api_key_here":
            try:
                prompt = (
                    "Grade the candidate answer against the rubric on 1-5 integer scales for "
                    "correctness, clarity, and depth. Return ONLY JSON: "
                    '{"correctness": int, "clarity": int, "depth": int}.\n\n'
                    f"Question: {question}\n"
                    f"Reference Rubric: {rubric}\n"
                    f"Semantic Similarity Anchor: {semantic_anchor}\n"
                    f"Candidate Answer: {answer}"
                )
                with httpx.Client(timeout=12.0) as client:
                    resp = client.post(
                        f"{self.base_url}/chat/completions",
                        headers={"Authorization": f"Bearer {self.api_key}"},
                        json={
                            "model": self.model,
                            "messages": [{"role": "user", "content": prompt}],
                            "temperature": 0.1,
                            "response_format": {"type": "json_object"},
                        },
                    )
                if resp.status_code == 200:
                    content = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(content)
                    return {
                        "correctness": max(1, min(5, int(round(parsed.get("correctness", 3))))),
                        "clarity": max(1, min(5, int(round(parsed.get("clarity", 3))))),
                        "depth": max(1, min(5, int(round(parsed.get("depth", 3))))),
                    }
            except Exception:
                pass

        return self._heuristic_rubric(answer, semantic_anchor)

    @staticmethod
    def _heuristic_rubric(answer: str, semantic_anchor: float) -> Dict[str, int]:
        words = len(re.findall(r"\b\w+\b", answer))
        length_bonus = 1.0 if words >= 35 else (0.5 if words >= 15 else 0.0)
        base = 1.0 + semantic_anchor * 3.5 + length_bonus * 0.6

        correctness = max(1, min(5, int(round(base))))
        clarity = max(1, min(5, int(round(1.5 + semantic_anchor * 2.5 + (0.8 if words >= 12 else 0.0)))))
        depth = max(1, min(5, int(round(1.0 + semantic_anchor * 2.8 + length_bonus))))
        return {"correctness": correctness, "clarity": clarity, "depth": depth}


def grade_and_update_elo(
    embedder: LazyEmbedder,
    llm_client: HybridLLMClient,
    question_text: str,
    reference_rubric: str,
    candidate_answer: str,
    topic_elo: float = 1200.0,
    question_elo: float = 1200.0,
) -> Dict[str, Any]:
    semantic_sim = embedder.similarity(candidate_answer, reference_rubric)
    rubric_scores = llm_client.evaluate_rubric(
        question=question_text,
        rubric=reference_rubric,
        answer=candidate_answer,
        semantic_anchor=round(semantic_sim, 3),
    )

    composite_pct = (
        (rubric_scores["correctness"] + rubric_scores["clarity"] + rubric_scores["depth"]) / 15.0
    ) * 100.0

    # Elo rating update (K = 32)
    expected = 1.0 / (1.0 + math.pow(10.0, (question_elo - topic_elo) / 400.0))
    updated_elo = round(topic_elo + 32.0 * ((composite_pct / 100.0) - expected), 1)

    return {
        "scores": rubric_scores,
        "semantic_similarity": round(semantic_sim, 3),
        "composite_percentage": round(composite_pct, 2),
        "updated_topic_elo": updated_elo,
    }
