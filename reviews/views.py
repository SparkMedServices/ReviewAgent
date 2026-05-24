import json
import logging

import requests
from django.http import (
    HttpResponseBadRequest,
    HttpResponseNotAllowed,
    StreamingHttpResponse,
)
from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie

from .models import ReviewLog


logger = logging.getLogger(__name__)

AI_CHAT_COMPLETIONS_URL = "http://192.168.1.2:1234/v1/chat/completions"
AI_MODEL = "google/gemma-4-e2b"
AI_AUTHORIZATION_TOKEN = ""

SYSTEM_PROMPT = """<|think|>You are a careful review-writing assistant. Reason privately, but never reveal reasoning, hidden notes, analysis, markdown, labels, or alternate drafts. Write like a real customer with a specific lived experience.

Rules:
- Vary sentence length and sentence structure so the review does not sound patterned.
- Use natural contractions when they fit, such as don't, couldn't, wouldn't, I've, and it's.
- Include organic emotional pacing: a small observation, a grounded feeling, and a concrete takeaway.
- Avoid robotic polish and inflated praise.
- Do not use classic AI hallmark phrases, including "In today's digital landscape," "testament to," "delightful array," "game-changer," "exceeded my expectations," or "highly recommend" unless the user's notes explicitly require that wording.
- Output only the final review narrative text."""

BUSINESS_TYPES = [
    "Dental Clinic / Surgeon",
    "Restaurant / Cafe",
    "Auto Repair Shop",
    "Hotel / Resort",
    "Salon / Spa",
    "Fitness Studio / Gym",
    "Veterinary Clinic",
    "Real Estate Agent",
    "Home Contractor",
    "Retail Store",
    "Medical Clinic",
    "Law Office",
]


@ensure_csrf_cookie
def index(request):
    return render(request, "reviews/index.html", {"business_types": BUSINESS_TYPES})


def generate_review_stream(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])

    try:
        payload = json.loads(request.body.decode("utf-8"))
    except json.JSONDecodeError:
        return HttpResponseBadRequest("Invalid JSON payload.")

    business_type = str(payload.get("business_type", "")).strip()
    raw_keywords = str(payload.get("raw_keywords", "")).strip()

    try:
        star_rating = int(payload.get("star_rating"))
    except (TypeError, ValueError):
        return HttpResponseBadRequest("Star rating must be an integer from 1 to 5.")

    if not business_type:
        return HttpResponseBadRequest("Business type is required.")
    if star_rating < 1 or star_rating > 5:
        return HttpResponseBadRequest("Star rating must be between 1 and 5.")
    if not raw_keywords:
        return HttpResponseBadRequest("Experience notes are required.")

    ai_payload = {
        "model": AI_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": _build_user_prompt(star_rating, business_type, raw_keywords),
            },
        ],
        "stream": True,
        "temperature": 1.0,
        "top_p": 0.95,
        "top_k": 64,
    }

    def stream_review_text():
        generated_parts = []

        try:
            headers = {
                "Content-Type": "application/json",
                "Accept": "text/event-stream",
            }
            if AI_AUTHORIZATION_TOKEN:
                headers["Authorization"] = AI_AUTHORIZATION_TOKEN

            with requests.post(
                AI_CHAT_COMPLETIONS_URL,
                headers=headers,
                json=ai_payload,
                stream=True,
                timeout=(10, 180),
            ) as response:
                response.raise_for_status()

                for raw_line in response.iter_lines(decode_unicode=True):
                    if not raw_line:
                        continue

                    for token in _extract_stream_tokens(raw_line):
                        generated_parts.append(token)
                        yield token

        except requests.RequestException:
            logger.exception("AI review generation request failed.")
            yield "\n\nThe review server couldn't be reached. Please try again in a moment."
        except Exception:
            logger.exception("Unexpected review generation failure.")
            yield "\n\nSomething went wrong while generating the review."
        finally:
            generated_text = "".join(generated_parts).strip()
            if generated_text:
                ReviewLog.objects.create(
                    business_type=business_type[:120],
                    star_rating=star_rating,
                    raw_keywords=raw_keywords,
                    generated_text=generated_text,
                )

    response = StreamingHttpResponse(stream_review_text(), content_type="text/plain; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    response["X-Accel-Buffering"] = "no"
    return response


def _build_user_prompt(star_rating, business_type, raw_keywords):
    tone = _infer_tone(star_rating)
    return (
        f"Write a {star_rating}-star review for a {business_type}. "
        f"Desired Tone: {tone}. "
        f"Coherently weave in these raw voice notes/keywords: {raw_keywords}. "
        "Output ONLY the final review narrative text."
    )


def _infer_tone(star_rating):
    tones = {
        1: "frustrated, direct, and specific without sounding abusive",
        2: "disappointed but fair, with clear details about what went wrong",
        3: "mixed and balanced, acknowledging both positives and drawbacks",
        4: "warm and positive, with one or two grounded specifics",
        5: "enthusiastic, personal, and believable without overdoing it",
    }
    return tones[star_rating]


def _extract_stream_tokens(raw_line):
    line = raw_line.strip()
    if line.startswith("data:"):
        line = line[5:].strip()

    if line == "[DONE]":
        return []

    try:
        event = json.loads(line)
    except json.JSONDecodeError:
        return [line]

    if "choices" in event:
        tokens = []
        for choice in event.get("choices", []):
            delta = choice.get("delta") or {}
            text = delta.get("content") or choice.get("text") or ""
            if text:
                tokens.append(text)
        return tokens

    message = event.get("message") or {}
    content = message.get("content") or event.get("response") or event.get("content") or ""
    return [content] if content else []
