"""Algorithms toolkit and cosine similarity for SeatDesk Part C."""
import math
from typing import Callable, Iterable, TypeVar

T = TypeVar("T")


def merge_sorted(a: list[T], b: list[T], key: Callable[[T], object] = lambda x: x) -> list[T]:
    """Merge two pre-sorted lists in O(n + m) time using two pointers (ties favour `a`)."""
    result: list[T] = []
    i = 0
    j = 0
    len_a = len(a)
    len_b = len(b)
    while i < len_a and j < len_b:
        if key(a[i]) <= key(b[j]):
            result.append(a[i])
            i += 1
        else:
            result.append(b[j])
            j += 1
    if i < len_a:
        result.extend(a[i:])
    if j < len_b:
        result.extend(b[j:])
    return result


def second_highest_fare(fares: Iterable[int]) -> int | None:
    """Return the second-largest distinct value in `fares` in O(n) single pass, or None."""
    largest: int | None = None
    second: int | None = None
    for fare in fares:
        if largest is None or fare > largest:
            if largest is not None:
                second = largest
            largest = fare
        elif fare < largest and (second is None or fare > second):
            second = fare
    return second


def duplicate_bookings(bookings: Iterable[dict]) -> list[tuple[int, int]]:
    """Return sorted (passenger_id, trip_id) pairs that appear more than once."""
    counts: dict[tuple[int, int], int] = {}
    for booking in bookings:
        pair = (booking["passenger_id"], booking["trip_id"])
        counts[pair] = counts.get(pair, 0) + 1
    return sorted(pair for pair, count in counts.items() if count > 1)


def pairs_for_budget_nested(fares: list[int], budget: int) -> tuple[list[tuple[int, int]], int]:
    """Find all index pairs (i, j) with i < j summing to `budget` via O(n^2) nested loops."""
    pairs: list[tuple[int, int]] = []
    comparisons = 0
    n = len(fares)
    for i in range(n):
        for j in range(i + 1, n):
            comparisons += 1
            if fares[i] + fares[j] == budget:
                pairs.append((i, j))
    return pairs, comparisons


def pairs_for_budget_hashed(fares: list[int], budget: int) -> tuple[list[tuple[int, int]], int]:
    """Find all index pairs (i, j) with i < j summing to `budget` via a single hashed pass."""
    seen: dict[int, list[int]] = {}
    pairs: list[tuple[int, int]] = []
    lookups = 0
    for j, fare in enumerate(fares):
        complement = budget - fare
        lookups += 1
        if complement in seen:
            for i in seen[complement]:
                pairs.append((i, j))
        seen.setdefault(fare, []).append(j)
    pairs.sort()
    return pairs, lookups


def cosine_similarity(a: list[float], b: list[float]) -> float:
    """Compute manual cosine similarity between two equal-length numeric vectors."""
    dot = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(y * y for y in b))
    if mag_a == 0.0 or mag_b == 0.0:
        return 0.0
    return dot / (mag_a * mag_b)
