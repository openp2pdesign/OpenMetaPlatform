"""The web part: errors, limits, the log."""

import asyncio
import gzip
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from analysis_service import web
from large import large_project, weeks

client = TestClient(web.app)


def refused(response, status, words):
    assert response.status_code == status
    assert list(response.json()) == ["error"]
    reason = response.json()["error"]
    assert words in reason
    assert "Traceback" not in reason and "/" not in reason
    return reason


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_network(example):
    response = client.post("/v1/network", json={"actions": example})
    assert response.status_code == 200
    assert list(response.json()) == [
        "version", "nodes", "edges", "measures", "made_with", "cite"]
    assert response.json()["cite"] == "10.5281/zenodo.598290"
    assert response.headers["content-type"] == "application/json"


def test_compressed(example):
    with client.stream("POST", "/v1/network", json={"actions": example},
                       headers={"Accept-Encoding": "gzip"}) as response:
        assert response.headers["content-encoding"] == "gzip"
        content = b"".join(response.iter_raw())
    plain = client.post("/v1/network", json={"actions": example},
                        headers={"Accept-Encoding": "identity"})
    assert "content-encoding" not in plain.headers
    assert gzip.decompress(content) == plain.content
    assert len(content) < len(plain.content)


def test_similar(example):
    response = client.post("/v1/similar", json={
        "actions": example, "network": "discussions",
        "period": {"from": "2026-03-01", "to": "2026-03-31"},
        "person": "ben"})
    assert response.status_code == 200
    assert response.json()["people"] == {"anna": 0}
    assert response.json()["cite"] == "10.5281/zenodo.598290"


@pytest.mark.parametrize("change", [
    {}, {"network": ["changes"]}, {"network": "all"}, {"network": None}])
def test_similar_takes_one_network(example, change):
    refused(client.post("/v1/similar", json={
        "actions": example, "person": "ben", **change}), 422,
        "network should be")


def test_unknown_person(example):
    refused(client.post("/v1/similar", json={
        "actions": example, "network": "changes", "person": "nobody"}), 422, "not in the actions")


@pytest.mark.parametrize("content", [
    b"", b"not JSON", b"\xff\xfe\x00", b"[" * 200000])
def test_not_json(content):
    refused(client.post("/v1/network", content=content), 400, "not JSON")


@pytest.mark.parametrize("change, words", [
    ({"actions": None}, "openmeta-actions"),
    ({"actions": {"format": "other"}}, "in the format openmeta-actions"),
    ({"networks": []}, "networks"), ({"networks": ["answered"]}, "networks"),
    ({"networks": "changes"}, "networks"), ({"networks": [{}]}, "networks"),
    ({"resolution": 0}, "above 0"), ({"resolution": -1}, "above 0"),
    ({"resolution": "1"}, "above 0"), ({"resolution": True}, "above 0"),
    ({"resolution": 1e-320}, "above 0"),
    ({"resolution": 10 ** 400}, "above 0"),
    ({"periods": []}, "periods"), ({"periods": {}}, "periods"),
    ({"periods": ["2026-03-01"]}, "Period 1"),
    ({"periods": [{"since": "2026-03-01"}]}, "Period 1"),
    ({"periods": [{"from": "2026-02-30"}]}, "does not exist"),
    ({"periods": [{"from": "01.03.2026"}]}, "2026-03-31"),
    ({"periods": [{"from": 5}]}, "2026-03-31"),
    ({"periods": [{}, {"from": "2026-03-02", "to": "2026-03-01"}]},
     "Period 2"),
    ({"periods": [{}] * (web.MAX_PERIODS + 1)}, "Too many periods"),
    ({"measures": []}, "measures"), ({"measures": "degree"}, "measures"),
    ({"measures": ["degree", "size"]}, "measures"),
    ({"measures": [["degree"]]}, "measures"),
    ({"edges": "no"}, "edges"), ({"period": {}}, "unknown key")])
def test_wrong_request(example, change, words):
    refused(client.post("/v1/network", json={"actions": example, **change}),
            422, words)


# Everywhere an id or a code can be, also as a wrong value
SECRET = "P7f31c0"


@pytest.mark.parametrize("change", [
    {"id": "a01"}, {"id": None}, {"date": SECRET},
    {"date": "0001-01-01T00:00:00+05:00"}, {"verb": SECRET}, {"actor": None},
    {"actor": {"kind": SECRET, "id": SECRET}}, {"actor": {"id": SECRET}},
    {"object": {"kind": "a:" + SECRET, "id": SECRET}},
    {"about": {"kind": "system", "id": SECRET}}, {"mentions": SECRET},
    {"mentions": [[SECRET]]}, {"mentions": [1]}, {"replyTo": [SECRET]},
    {"causedBy": {"id": SECRET}}])
def test_wrong_action(example, change):
    """Only the number of the action, and no id."""
    example["actions"][1].update(change)
    reason = refused(client.post("/v1/network", json={"actions": example}),
                     422, "Action number 2 ")
    for hidden in (SECRET, "a01", "a02", "anna"):
        assert hidden not in reason


def test_number_of_the_action_is_not_from_an_id(example):
    example["actions"][1].update(id=", action 9 (x)", verb="danced")
    refused(client.post("/v1/network", json={"actions": example}), 422,
            "Action number 2 ")


@pytest.mark.parametrize("change", [
    {"format": SECRET}, {"formatVersion": SECRET}, {"product": [SECRET]},
    {"actions": {"id": SECRET}}])
def test_wrong_list(example, change):
    reason = refused(client.post("/v1/network", json={
        "actions": {**example, **change}}), 422,
        "in the format openmeta-actions, version 0.1")
    assert SECRET not in reason


def test_too_many_levels(example):
    """Lists in lists: the library copies the actions, one level at a time."""
    example["actions"][1]["fields"] = json.loads("[" * 2000 + "]" * 2000)
    refused(client.post("/v1/network", json={"actions": example}), 422,
            "in the format openmeta-actions")


def test_other_addresses():
    assert client.get("/v1/network").status_code == 405
    for path in ("/", "/docs", "/openapi.json"):
        assert client.get(path).status_code == 404


def test_too_large(monkeypatch, example):
    monkeypatch.setattr(web, "MAX_REQUEST_MB", 1)
    refused(client.post("/v1/network", content=b" " * (1024 * 1024 + 1)),
            413, "too large")
    # Without its size at the start
    sent = []

    def parts():
        for _ in range(20):
            sent.append(1)
            yield b" " * 100000
    refused(client.post("/v1/network", content=parts()), 413, "too large")


def test_too_long(monkeypatch):
    monkeypatch.setattr(web, "MAX_SECONDS", 1)
    started = time.monotonic()
    refused(client.post("/v1/network", json={
        "actions": large_project(), "periods": weeks(cumulative=True)}),
        503, "too long")
    assert time.monotonic() - started < 4


def test_waits_too_long(monkeypatch, example):
    """The wait counts in the seconds of a request."""
    monkeypatch.setattr(web, "MAX_SECONDS", 1)
    monkeypatch.setattr(web, "free", asyncio.Semaphore(0))
    refused(client.post("/v1/network", json={"actions": example}),
            503, "too long")
    monkeypatch.undo()
    assert client.post("/v1/network", json={"actions": example}
                       ).status_code == 200


def test_process_that_dies(monkeypatch):
    """As when there is not enough memory."""
    monkeypatch.setattr(web.sys, "executable", shutil.which("false"))
    refused(client.post("/v1/network", json={}), 503, "stopped")


@pytest.fixture
def server(tmp_path):
    """The real server, in its own process, and what it writes in the log."""
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    log = tmp_path / "log"
    with log.open("w") as output:
        process = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "analysis_service.web:app",
             "--port", str(port), "--no-access-log"], cwd=web.FOLDER,
            stdout=output, stderr=output)
    address = "http://127.0.0.1:%d" % port
    try:
        for _ in range(100):
            try:
                httpx.get(address + "/health")
                break
            except httpx.TransportError:
                time.sleep(0.1)
        yield address, log
    finally:
        process.terminate()
        process.wait(10)


def test_health_during_a_calculation(server):
    address, _ = server
    answers = []
    request = threading.Thread(target=lambda: answers.append(httpx.post(
        address + "/v1/network", timeout=60, json={
            "actions": large_project(),
            "periods": weeks(cumulative=True)[-10:]})))
    request.start()
    slowest, count = 0, 0
    while request.is_alive():
        started = time.monotonic()
        assert httpx.get(address + "/health").status_code == 200
        slowest = max(slowest, time.monotonic() - started)
        count += 1
        time.sleep(0.02)
    assert answers[0].status_code == 200
    assert count > 10
    assert slowest < 0.5


def test_one_at_a_time(server, example):
    """A small request waits for the large one before it."""
    address, _ = server
    ended = {}

    def ask(name, **request):
        response = httpx.post(address + "/v1/network", timeout=60,
                              json=request)
        ended[name] = response.status_code, time.monotonic()

    large = threading.Thread(target=ask, args=["large"], kwargs={
        "actions": large_project(), "periods": weeks(cumulative=True)[-10:]})
    large.start()
    time.sleep(0.5)
    assert not ended
    ask("small", actions=example)
    large.join()
    assert ended["large"][0] == ended["small"][0] == 200
    assert ended["large"][1] < ended["small"][1]


def test_nothing_in_the_log_and_in_the_errors(server, codes):
    address, log = server
    person = codes["actions"][0]["actor"]["id"]

    def wrong(**change):
        """The second action, with something wrong and all its ids."""
        data = json.loads(json.dumps(codes))
        data["actions"][1].update(change)
        return {"actions": data}

    requests = [
        ("network", {"actions": codes}, 200),
        ("similar", {"actions": codes, "network": "changes",
                     "person": person}, 200),
        ("network", wrong(verb="danced " + person), 422),
        ("network", wrong(id="a01"), 422),
        ("network", wrong(date=person), 422),
        ("network", wrong(actor={"kind": person, "id": person}), 422),
        ("network", wrong(mentions=[[person]]), 422),
        ("network", {"actions": {**codes, "format": person}}, 422),
        ("network", {"actions": codes, person: 1}, 422),
        ("network", {"actions": codes, "networks": [person]}, 422),
        ("network", {"actions": codes, "measures": [person]}, 422),
        ("network", {"actions": codes, "periods": [{"from": person}]}, 422),
        ("network", {"actions": codes, "resolution": person}, 422),
        ("similar", {"actions": codes, "network": "changes",
                     "person": person + "0"}, 422),
        ("similar", {"actions": codes, "network": person,
                     "person": person}, 422),
        ("similar?person=" + person, {"actions": codes}, 422)]
    ids = {codes["project"]}
    for action in codes["actions"]:
        ids |= {action["id"], action["actor"]["id"], action["object"]["id"]}
    ids -= {"platform"}
    assert {"a01", "act1", person} <= ids

    errors = []
    for path, request, status in requests:
        response = httpx.post(address + "/v1/" + path, json=request)
        assert response.status_code == status
        if status != 200:
            errors.append(response.text)
    text = log.read_text()
    assert len(re.findall(r"/v1/(network|similar) \d{3} [\d.]+ s", text)
               ) == len(requests)
    for hidden in ids | {"danced"}:
        assert hidden not in text
        assert hidden not in "".join(errors)


def test_error_in_the_calculation():
    """An error nobody expected: its text could have an id."""
    code = ("import sys\n"
            "from analysis_service import calculate\n"
            "def wrong(*all): raise KeyError('P7f31c0')\n"
            "calculate.ANSWERS['network'] = wrong\n"
            "calculate.main('network', '1', 'plain')\n")
    done = subprocess.run([sys.executable, "-c", code], cwd=web.FOLDER,
                          input=b"{}", capture_output=True)
    assert done.stdout[:3] == b"500"
    assert b"KeyError, wrong line" in done.stderr
    assert b"P7f31c0" not in done.stdout + done.stderr


def test_wrong_limit():
    done = subprocess.run(
        [sys.executable, "-c", "import analysis_service.web"],
        cwd=web.FOLDER, capture_output=True,
        env={**os.environ, "ANALYSIS_MAX_PERIODS": "many"})
    assert b"ANALYSIS_MAX_PERIODS should be a whole number" in done.stderr
