class DataProfilerError(Exception):
    """Base exception for safe ingestion and profiling failures."""


class LimitExceededError(DataProfilerError):
    """Raised when an input exceeds a configured resource limit."""


class InvalidInputError(DataProfilerError):
    """Raised when an input is malformed or unsupported."""

