"""
Offline Judge Validation Benchmark Suite (Section 3.2.7 / 5.3.2 / 7.3)
Evaluates synthetic multi-tier answer sets (Weak, Average, Expert) across repeated runs
and computes Spearman rank correlation (rho), Mean Absolute Error (MAE), and run-to-run std dev.
"""

import os
import statistics
import sys
from pathlib import Path

import numpy as np
from scipy.stats import spearmanr

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from app.grader import HybridLLMClient, LazyEmbedder, grade_and_update_elo

SYNTHETIC_BENCHMARK = [
    # Weak tier (target human mean ~1.3)
    {
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "answer": "Indexing makes databases faster I think, you just put an index on a table.",
        "human_score": 1.3,
    },
    {
        "question": "What is the purpose of React's useEffect hook and dependency array?",
        "rubric": "useEffect runs side effects after render; the dependency array controls re-execution and cleanup prevents memory leaks.",
        "answer": "useEffect is used in React to do things when the page loads.",
        "human_score": 1.4,
    },
    # Average tier (target human mean ~3.0)
    {
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "answer": "An index creates a data structure like a B-tree so the database doesn't scan every row during queries. The trade-off is that it uses extra memory and slows down inserts.",
        "human_score": 3.2,
    },
    {
        "question": "What is the purpose of React's useEffect hook and dependency array?",
        "rubric": "useEffect runs side effects after render; the dependency array controls re-execution and cleanup prevents memory leaks.",
        "answer": "useEffect handles side effects like fetching API data after rendering. Passing an empty dependency array runs it once on mount, or passing variables runs it when they change.",
        "human_score": 3.1,
    },
    # Expert tier (target human mean ~4.8)
    {
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "answer": "Database indexes—commonly B+ trees—maintain sorted pointers to table rows, turning O(N) full table scans into O(log N) lookups for WHERE, JOIN, and ORDER BY clauses. However, every index increases storage overhead and write amplification because INSERT, UPDATE, and DELETE operations must rebalance index structures.",
        "human_score": 4.8,
    },
    {
        "question": "What is the purpose of React's useEffect hook and dependency array?",
        "rubric": "useEffect runs side effects after render; the dependency array controls re-execution and cleanup prevents memory leaks.",
        "answer": "useEffect synchronizes React components with external systems like network subscriptions or DOM timers after commit. React compares the dependency array with Object.is to skip unnecessary re-runs, and returning a cleanup function cancels pending listeners or requests before unmount or re-execution to prevent race conditions and memory leaks.",
        "human_score": 4.9,
    },
]


def run_benchmark(runs: int = 3) -> None:
    os.environ.setdefault("USE_LOCAL_EMBEDDINGS", "true")
    embedder = LazyEmbedder()
    llm_client = HybridLLMClient()

    all_predicted_means = []
    human_targets = [item["human_score"] for item in SYNTHETIC_BENCHMARK]
    per_item_stds = []

    print(f"Running Verity Judge Evaluation across {len(SYNTHETIC_BENCHMARK)} items x {runs} passes...")
    for idx, item in enumerate(SYNTHETIC_BENCHMARK, start=1):
        run_scores = []
        for _ in range(runs):
            res = grade_and_update_elo(
                embedder=embedder,
                llm_client=llm_client,
                question_text=item["question"],
                reference_rubric=item["rubric"],
                candidate_answer=item["answer"],
            )
            mean_1_to_5 = (
                res["scores"]["correctness"] + res["scores"]["clarity"] + res["scores"]["depth"]
            ) / 3.0
            run_scores.append(mean_1_to_5)

        mean_pred = statistics.mean(run_scores)
        std_pred = statistics.pstdev(run_scores)
        all_predicted_means.append(mean_pred)
        per_item_stds.append(std_pred)
        print(
            f"  Case {idx}: Human={item['human_score']:.2f} | JudgeMean={mean_pred:.2f} | Std={std_pred:.3f}"
        )

    rho, _ = spearmanr(human_targets, all_predicted_means)
    mae = float(np.mean(np.abs(np.array(human_targets) - np.array(all_predicted_means))))
    avg_std = float(np.mean(per_item_stds))

    print("\n--- Summary Metrics ---")
    print(f"Spearman Rank Correlation (rho): {rho:.4f}")
    print(f"Mean Absolute Error (MAE):       {mae:.4f}")
    print(f"Mean Run-to-Run Std Dev (sigma): {avg_std:.4f}")


if __name__ == "__main__":
    run_benchmark()
