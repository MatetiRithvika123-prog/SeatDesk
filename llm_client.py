"""LLM client wrapper supporting offline mock mode (default) and optional Gemini mode."""
import os

from dotenv import load_dotenv
from pydantic import ValidationError

from mock_llm import mock_parse_trip_request
from schemas import TripQuery

load_dotenv()


class LLMOutputError(Exception):
    """Raised when the model returns an empty or invalid structured response."""


def extract_trip_query(text: str) -> TripQuery:
    """Parse a natural-language trip search into a validated TripQuery."""
    mode = os.getenv("LLM_MODE", "mock").strip().lower() or "mock"

    if mode == "mock":
        raw = mock_parse_trip_request(text)
    elif mode == "gemini":
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise LLMOutputError("GEMINI_API_KEY is not configured")
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=api_key)
            resp = client.models.generate_content(
                model="gemini-2.5-flash",
                contents=text,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=TripQuery,
                    system_instruction=(
                        "Extract origin, destination, max_fare_inr, and bus_type "
                        "(AC Sleeper, AC Seater, Non-AC Seater) as JSON. Use null when absent."
                    ),
                ),
            )
            raw = resp.text or ""
        except Exception as exc:
            raise LLMOutputError(f"Gemini request failed: {exc}") from exc
    else:
        raise LLMOutputError(f"Unsupported LLM_MODE: {mode}")

    if not raw or not raw.strip():
        raise LLMOutputError("Model returned an empty response")

    try:
        return TripQuery.model_validate_json(raw)
    except (ValidationError, ValueError) as exc:
        raise LLMOutputError(f"Invalid model JSON output: {exc}") from exc
