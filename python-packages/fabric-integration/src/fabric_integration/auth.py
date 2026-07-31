"""Token acquisition abstractions. Tokens are returned, never retained."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, Sequence, runtime_checkable


@dataclass(frozen=True, slots=True)
class TokenRequest:
    scopes: tuple[str, ...]
    delegated: bool = True
    user_assertion: str | None = None

    def __init__(self, scopes: Sequence[str], delegated: bool = True, user_assertion: str | None = None):
        object.__setattr__(self, "scopes", tuple(scopes))
        object.__setattr__(self, "delegated", delegated)
        object.__setattr__(self, "user_assertion", user_assertion)
        if not self.scopes or any(not scope.strip() for scope in self.scopes):
            raise ValueError("at least one non-empty scope is required")
        if not delegated and user_assertion is not None:
            raise ValueError("user_assertion is only valid for delegated/OBO acquisition")


@runtime_checkable
class TokenProvider(Protocol):
    def acquire_token(self, request: TokenRequest) -> str:
        """Acquire and return a short-lived token without persisting it."""


@dataclass(slots=True)
class MockTokenProvider:
    """Local-only provider for tests; records requests but never keeps a token."""

    token_value: str = "local-mock-token"
    last_request: TokenRequest | None = None

    def acquire_token(self, request: TokenRequest) -> str:
        self.last_request = request
        return self.token_value
