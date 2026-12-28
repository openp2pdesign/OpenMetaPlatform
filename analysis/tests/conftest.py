import copy
import json
import os
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
# In the image the examples are somewhere else
FIXTURES = Path(os.environ.get(
    "FIXTURES", HERE.parent.parent / "tests" / "fixtures"))

from analysis_service import network  # noqa: E402


@pytest.fixture
def example():
    return json.loads((FIXTURES / "actions-example.json").read_text())


@pytest.fixture
def codes():
    return json.loads((FIXTURES / "actions-example-codes.json").read_text())


@pytest.fixture
def changed(example):
    """The example with carla in place of ben as the author of a06."""
    data = copy.deepcopy(example)
    data["actions"][5]["actor"]["id"] = "carla"
    assert data["actions"][5]["id"] == "a06"
    return data


@pytest.fixture
def ask():
    """The answer of the calculation, without the web part."""
    def ask(actions, **request):
        return network.answer_network(
            json.dumps({"actions": actions, **request}).encode(), 400)
    return ask


@pytest.fixture
def similar():
    def similar(actions, name, person, **request):
        return network.answer_similar(
            json.dumps({"actions": actions, "network": name,
                        "person": person, **request}).encode(), 400)["people"]
    return similar
