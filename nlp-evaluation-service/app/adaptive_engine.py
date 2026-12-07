from app.schemas import NextQuestionRequest, NextQuestionResponse


def select_next_question_parameters(payload: NextQuestionRequest) -> NextQuestionResponse:
    """
    Selects the optimal next topic and difficulty using per-topic Elo mastery
    and recent response performance signals.
    """
    topic_map = payload.topic_elo_map or {"Core Concepts": 1200.0}

    # Target the lowest-Elo topic when struggling, or rotate weakest/mid topic otherwise
    sorted_topics = sorted(topic_map.items(), key=lambda kv: kv[1])
    weakest_topic, weakest_elo = sorted_topics[0]

    last_score = payload.recent_scores[-1] if payload.recent_scores else 3.0
    confused = payload.recent_confusion != "none"

    if confused or last_score < 2.5:
        next_diff = max(1, payload.current_difficulty - 1)
        strategy = "remedial_step_down"
        target_topic = weakest_topic
        target_elo = weakest_elo - 100.0
    elif last_score > 3.7:
        next_diff = min(5, payload.current_difficulty + 1)
        strategy = "mastery_escalation"
        target_topic = sorted_topics[-1][0]
        target_elo = sorted_topics[-1][1] + 100.0
    else:
        next_diff = payload.current_difficulty
        strategy = "calibration_probe"
        target_topic = weakest_topic
        target_elo = weakest_elo

    return NextQuestionResponse(
        recommended_topic=target_topic,
        recommended_difficulty=next_diff,
        target_question_elo=round(target_elo, 1),
        strategy=strategy,
    )
