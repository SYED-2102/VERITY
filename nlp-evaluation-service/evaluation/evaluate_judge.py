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
    # --- Operating Systems ---
    {
        "domain": "Operating Systems",
        "question": "Explain the difference between a process and a thread, and how context switching works between them.",
        "rubric": "A process is an independent execution unit with its own address space, while a thread is a lightweight unit within a process sharing the same memory. Context switching involves saving/loading CPU state (registers, stack pointer) and updating page tables for processes.",
        "tier": "Weak",
        "answer": "A process is a running program and a thread is part of it. They both run on the CPU.",
        "human_score": 1.4,
    },
    {
        "domain": "Operating Systems",
        "question": "Explain the difference between a process and a thread, and how context switching works between them.",
        "rubric": "A process is an independent execution unit with its own address space, while a thread is a lightweight unit within a process sharing the same memory. Context switching involves saving/loading CPU state (registers, stack pointer) and updating page tables for processes.",
        "tier": "Average",
        "answer": "Processes have their own memory space while threads share the memory of their parent process. Context switching is when the OS saves the state of one process to run another, but it is faster for threads since they share memory.",
        "human_score": 3.2,
    },
    {
        "domain": "Operating Systems",
        "question": "Explain the difference between a process and a thread, and how context switching works between them.",
        "rubric": "A process is an independent execution unit with its own address space, while a thread is a lightweight unit within a process sharing the same memory. Context switching involves saving/loading CPU state (registers, stack pointer) and updating page tables for processes.",
        "tier": "Expert",
        "answer": "A process is the unit of resource allocation with a private virtual address space and file descriptors, whereas a thread is the unit of execution within that process, sharing the heap but having a private stack. Context switching for processes requires flushing the TLB and reloading CR3 (on x86) to switch page tables, incurring a heavy performance penalty compared to thread context switching which only swaps registers and stack pointers.",
        "human_score": 4.9,
    },
    # --- DBMS ---
    {
        "domain": "DBMS",
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "tier": "Weak",
        "answer": "Indexing makes databases faster I think, you just put an index on a table.",
        "human_score": 1.3,
    },
    {
        "domain": "DBMS",
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "tier": "Average",
        "answer": "An index creates a data structure like a B-tree so the database doesn't scan every row during queries. The trade-off is that it uses extra memory and slows down inserts.",
        "human_score": 3.2,
    },
    {
        "domain": "DBMS",
        "question": "Explain how indexing improves relational database query performance and its trade-offs.",
        "rubric": "B-tree or hash indexes accelerate SELECT lookups by avoiding full table scans, at the cost of extra disk space and slower INSERT/UPDATE/DELETE writes.",
        "tier": "Expert",
        "answer": "Database indexes—commonly B+ trees—maintain sorted pointers to table rows, turning O(N) full table scans into O(log N) lookups for WHERE, JOIN, and ORDER BY clauses. However, every index increases storage overhead and write amplification because INSERT, UPDATE, and DELETE operations must rebalance index structures.",
        "human_score": 4.8,
    },
    # --- Computer Networks ---
    {
        "domain": "Computer Networks",
        "question": "Describe the TCP three-way handshake and its importance in reliable communication.",
        "rubric": "SYN, SYN-ACK, ACK. It synchronizes sequence numbers and ensures both sides are ready for bidirectional data transfer.",
        "tier": "Weak",
        "answer": "TCP uses a handshake to connect two computers before sending data.",
        "human_score": 1.5,
    },
    {
        "domain": "Computer Networks",
        "question": "Describe the TCP three-way handshake and its importance in reliable communication.",
        "rubric": "SYN, SYN-ACK, ACK. It synchronizes sequence numbers and ensures both sides are ready for bidirectional data transfer.",
        "tier": "Average",
        "answer": "The TCP handshake consists of a SYN, a SYN-ACK, and an ACK. It's used to establish a reliable connection and agree on sequence numbers so data doesn't get lost.",
        "human_score": 3.1,
    },
    {
        "domain": "Computer Networks",
        "question": "Describe the TCP three-way handshake and its importance in reliable communication.",
        "rubric": "SYN, SYN-ACK, ACK. It synchronizes sequence numbers and ensures both sides are ready for bidirectional data transfer.",
        "tier": "Expert",
        "answer": "The TCP three-way handshake (SYN, SYN-ACK, ACK) establishes a full-duplex virtual circuit. The client sends a random Initial Sequence Number (ISN), the server responds with its own ISN and acknowledges the client's, and the client acknowledges the server's. This prevents stale connection requests from causing errors and allows for reliable, ordered delivery via sequence tracking.",
        "human_score": 4.8,
    },
    # --- System Design ---
    {
        "domain": "System Design",
        "question": "How would you design a load balancer for a high-traffic web application?",
        "rubric": "Discuss distribution algorithms (round-robin, least-connections), health checks, and high availability (failover).",
        "tier": "Weak",
        "answer": "You put a load balancer in front of your servers to split the traffic.",
        "human_score": 1.2,
    },
    {
        "domain": "System Design",
        "question": "How would you design a load balancer for a high-traffic web application?",
        "rubric": "Discuss distribution algorithms (round-robin, least-connections), health checks, and high availability (failover).",
        "tier": "Average",
        "answer": "I would use a load balancer like Nginx or AWS ELB. It would use an algorithm like Round Robin to send requests to different servers and perform health checks to ignore dead servers.",
        "human_score": 3.3,
    },
    {
        "domain": "System Design",
        "question": "How would you design a load balancer for a high-traffic web application?",
        "rubric": "Discuss distribution algorithms (round-robin, least-connections), health checks, and high availability (failover).",
        "tier": "Expert",
        "answer": "A robust load balancer design requires a multi-tier approach: DNS-based load balancing (GSLB) for regional routing, followed by L4 (TCP/UDP) or L7 (HTTP) balancers. I'd use 'Least Connections' with weighted servers for distribution and active health-check heartbeats. For high availability, balancers would be deployed in an Active-Passive pair using VRRP or Keepalived to prevent a single point of failure.",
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
    
    domain_data = {}

    print(f"Running Verity Judge Evaluation across {len(SYNTHETIC_BENCHMARK)} items x {runs} passes...")
    for idx, item in enumerate(SYNTHETIC_BENCHMARK, start=1):
        domain = item["domain"]
        if domain not in domain_data:
            domain_data[domain] = {"human": [], "pred": [], "stds": []}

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
        
        domain_data[domain]["human"].append(item["human_score"])
        domain_data[domain]["pred"].append(mean_pred)
        domain_data[domain]["stds"].append(std_pred)

        print(
            f"  [{domain}] {item['tier']} Tier: Human={item['human_score']:.2f} | JudgeMean={mean_pred:.2f} | Std={std_pred:.3f}"
        )

    print("\n--- Per-Domain Metrics ---")
    for domain, data in domain_data.items():
        rho_d, _ = spearmanr(data["human"], data["pred"])
        mae_d = float(np.mean(np.abs(np.array(data["human"]) - np.array(data["pred"]))))
        avg_std_d = float(np.mean(data["stds"]))
        print(f"{domain:20}: rho={rho_d:.4f}, MAE={mae_d:.4f}, sigma={avg_std_d:.4f}")

    rho, _ = spearmanr(human_targets, all_predicted_means)
    mae = float(np.mean(np.abs(np.array(human_targets) - np.array(all_predicted_means))))
    avg_std = float(np.mean(per_item_stds))

    print("\n--- Overall Summary Metrics ---")
    print(f"Overall Spearman Rank Correlation (rho): {rho:.4f}")
    print(f"Overall Mean Absolute Error (MAE):       {mae:.4f}")
    print(f"Overall Mean Run-to-Run Std Dev (sigma): {avg_std:.4f}")


if __name__ == "__main__":
    run_benchmark()
