from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class GradeAnswerRequest(BaseModel):
    question_text: str = Field(..., min_length=1)
    reference_rubric: str = Field(..., min_length=1)
    candidate_answer: str = Field(..., min_length=1)
    topic_elo: float = Field(default=1200.0)
    question_elo: float = Field(default=1200.0)


class RubricScores(BaseModel):
    correctness: int = Field(..., ge=1, le=5)
    clarity: int = Field(..., ge=1, le=5)
    depth: int = Field(..., ge=1, le=5)


class GradeAnswerResponse(BaseModel):
    scores: RubricScores
    semantic_similarity: float
    composite_percentage: float
    updated_topic_elo: float


class NextQuestionRequest(BaseModel):
    role: str
    round_name: str = Field(default="technical")
    topic_elo_map: Dict[str, float] = Field(default_factory=dict)
    recent_scores: List[float] = Field(default_factory=list)
    recent_confusion: str = Field(default="none")
    current_difficulty: int = Field(default=2, ge=1, le=5)


class NextQuestionResponse(BaseModel):
    recommended_topic: str
    recommended_difficulty: int = Field(..., ge=1, le=5)
    target_question_elo: float
    strategy: str
