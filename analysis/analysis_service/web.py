"""
The web part: it receives a request, gives it to a process of its own
(calculate.py), and sends the answer. It stores nothing. The log has only the
path, the status and the time of each request.
"""

import asyncio
import logging
import os
import sys
import time
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from starlette.requests import ClientDisconnect

FOLDER = Path(__file__).resolve().parent.parent
log = logging.getLogger("uvicorn.error")


def limit(name, default):
    """A limit from the environment: a whole number above 0."""
    text = os.environ.get(name) or str(default)
    if not text.isdecimal() or int(text) == 0:
        raise SystemExit("%s should be a whole number above 0." % name)
    return int(text)


MAX_REQUEST_MB = limit("ANALYSIS_MAX_REQUEST_MB", 10)
MAX_PERIODS = limit("ANALYSIS_MAX_PERIODS", 400)
MAX_SECONDS = limit("ANALYSIS_MAX_SECONDS", 60)
# How many calculations at the same time. The others wait their turn, and the
# wait counts in their seconds
MAX_CALCULATIONS = limit("ANALYSIS_MAX_CALCULATIONS", 1)

free = asyncio.Semaphore(MAX_CALCULATIONS)
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


def refuse(status, reason):
    return JSONResponse({"error": reason}, status)


async def read_body(request):
    """The body of a request, or None as soon as it is too large."""
    most, body = MAX_REQUEST_MB * 1024 * 1024, bytearray()
    size = request.headers.get("content-length", "")
    if size.isdecimal() and int(size) > most:
        return None
    async for part in request.stream():
        body += part
        if len(body) > most:
            return None
    return bytes(body)


async def calculate(kind, body, encoding):
    """The status and the answer of a calculation, in its own process."""
    process = None
    try:
        process = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "analysis_service.calculate", kind,
            str(MAX_PERIODS), encoding, cwd=FOLDER,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE)
        output, problem = await process.communicate(body)
        if process.returncode != 0:
            # For example, there was not enough memory
            log.error("the calculation stopped, code %d", process.returncode)
            return 503, None
        if problem:
            log.error("the calculation did not work: %s",
                      problem.decode(errors="replace").strip()[:200])
        return int(output[:3]), output[3:]
    finally:
        if process is not None and process.returncode is None:
            process.kill()
            await process.wait()


async def answer(kind, request):
    started = time.monotonic()
    accepted = request.headers.get("accept-encoding", "").lower()
    encoding = "gzip" if "gzip" in accepted else "plain"
    try:
        async with asyncio.timeout(MAX_SECONDS):
            body = await read_body(request)
            if body is None:
                response = refuse(413, "The request is too large. The limit "
                                  "is %d MB." % MAX_REQUEST_MB)
            else:
                async with free:
                    status, content = await calculate(kind, body, encoding)
                if content is None:
                    response = refuse(503, "The calculation stopped before "
                                      "the end.")
                else:
                    headers = {"Vary": "Accept-Encoding"}
                    if encoding == "gzip":
                        headers["Content-Encoding"] = "gzip"
                    response = Response(content, status, headers,
                                        "application/json")
    except TimeoutError:
        response = refuse(503, "The calculation takes too long. The limit is "
                          "%d seconds." % MAX_SECONDS)
    except ClientDisconnect:
        # Nobody reads this answer
        response = refuse(400, "The request is not complete.")
    log.info("%s %d %.2f s", request.url.path, response.status_code,
             time.monotonic() - started)
    return response


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/v1/network")
async def network(request: Request):
    return await answer("network", request)


@app.post("/v1/similar")
async def similar(request: Request):
    return await answer("similar", request)
