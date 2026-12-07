import gc
import os
from dotenv import load_dotenv
from fastapi import FastAPI

from app.adaptive_engine import select_next_question_parameters
from app.grader import HybridLLMClient, LazyEmbedder, grade_and_update_elo
from app.schemas import (
    GradeAnswerRequest,
    GradeAnswerResponse,
    NextQuestionRequest,
    NextQuestionResponse,
)

load_dotenv()

app = FastAPI(
    title="Verity NLP & Statistical Evaluation Microservice",
    version="1.0.0",
    description="Stateless rubric grading, semantic similarity, and Elo difficulty calibration",
)

embedder = LazyEmbedder(os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2"))
llm_client = HybridLLMClient()
gc.collect()


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "nlp-evaluation-service"}


@app.post("/api/v1/grade-answer", response_model=GradeAnswerResponse)
def api_grade_answer(payload: GradeAnswerRequest):
    result = grade_and_update_elo(
        embedder=embedder,
        llm_client=llm_client,
        question_text=payload.question_text,
        reference_rubric=payload.reference_rubric,
        candidate_answer=payload.candidate_answer,
        topic_elo=payload.topic_elo,
        question_elo=payload.question_elo,
    )
    return result


@app.post("/api/v1/next-question", response_model=NextQuestionResponse)
def api_next_question(payload: NextQuestionRequest):
    return select_next_question_parameters(payload)
