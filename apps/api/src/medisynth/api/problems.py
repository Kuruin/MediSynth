"""Errors as RFC 9457 problem+json.

Raise ``Problem`` from any endpoint for a domain error; FastAPI's own HTTP and validation
errors are converted too. Never put patient data in ``detail`` (spec §10: no patient data in
errors). Use a stable ``type`` URI per error kind once a client needs to branch on it.
"""

from collections.abc import Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

MEDIA_TYPE = "application/problem+json"

PROBLEM_BASE = "https://medisynth.app/problems"
"""Every problem ``type`` URI is ``f"{PROBLEM_BASE}/<kind>"``."""


class Problem(Exception):
    def __init__(
        self,
        status: int,
        *,
        type: str = "about:blank",
        title: str | None = None,
        detail: str | None = None,
        headers: Mapping[str, str] | None = None,
        **extensions: Any,
    ) -> None:
        self.status = status
        self.type = type
        self.title = title or HTTPStatus(status).phrase
        self.detail = detail
        self.headers = headers
        self.extensions = extensions
        super().__init__(self.title)


def problem_response(problem: Problem) -> JSONResponse:
    body: dict[str, Any] = {"type": problem.type, "title": problem.title, "status": problem.status}
    if problem.detail is not None:
        body["detail"] = problem.detail
    body.update(problem.extensions)
    headers = dict(problem.headers) if problem.headers else None
    return JSONResponse(body, status_code=problem.status, media_type=MEDIA_TYPE, headers=headers)


async def _handle_problem(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, Problem):  # registered for Problem only
        raise exc
    return problem_response(exc)


async def _handle_http(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):  # registered for StarletteHTTPException only
        raise exc
    detail = exc.detail if exc.detail != HTTPStatus(exc.status_code).phrase else None
    return problem_response(Problem(exc.status_code, detail=detail, headers=exc.headers))


async def _handle_validation(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):  # registered for RequestValidationError only
        raise exc
    # Report where the input was wrong, never the submitted values (they may be patient data).
    errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return problem_response(Problem(422, detail="Request validation failed", errors=errors))


async def _handle_unexpected(_: Request, exc: Exception) -> JSONResponse:
    return problem_response(Problem(500))


def install_problem_handlers(app: FastAPI) -> None:
    app.add_exception_handler(Problem, _handle_problem)
    app.add_exception_handler(StarletteHTTPException, _handle_http)
    app.add_exception_handler(RequestValidationError, _handle_validation)
    app.add_exception_handler(Exception, _handle_unexpected)
