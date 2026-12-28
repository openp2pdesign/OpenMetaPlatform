"""
An invented large project: 500 people, 3,000 actions in 52 weeks. Most people
do little, a few do much, as in real projects. Always the same.
"""

import datetime
import random

START = datetime.datetime(2026, 1, 5, tzinfo=datetime.timezone.utc)
WEEKS = 52


def large_project(people=500, number=3000, items=300):
    chance = random.Random(7)
    names = ["P%016x" % chance.getrandbits(64) for _ in range(people)]
    # The first people do more than the last ones
    weights = [1 / (position + 5) for position in range(people)]
    step = datetime.timedelta(weeks=WEEKS) / number
    actions, messages = [], []

    for count in range(number):
        # Everybody acts at least once
        actor = names[count] if count < people else chance.choices(
            names, weights)[0]
        action = {
            "id": "a%05d" % count, "project": "large",
            "date": (START + step * count).isoformat(timespec="milliseconds"),
            "actor": {"kind": "person", "id": actor}, "about": None,
            "replyTo": None, "mentions": [], "causedBy": None}
        if chance.random() < 0.5:
            action.update(verb="commented", object={
                "kind": "discussion", "id": "d%d" % chance.randrange(100)})
            if messages and chance.random() < 0.6:
                action["replyTo"] = chance.choice(messages[-50:])
            if chance.random() < 0.4:
                action["mentions"] = chance.sample(names, 2)
            messages.append(action["id"])
        else:
            action.update(verb=chance.choice(["created", "edited", "moved"]),
                          object={"kind": "activity",
                                  "id": "i%d" % chance.randrange(items)})
        actions.append(action)
    return {"format": "openmeta-actions", "formatVersion": "0.1",
            "source": "OpenMetaPlatform", "project": "large",
            "pseudonyms": True, "actions": actions}


def weeks(cumulative=False):
    """52 periods: each week, or from the start to the end of each week."""
    day = datetime.timedelta(days=1)
    first = START.date()
    return [{"from": str(first if cumulative else first + 7 * week * day),
             "to": str(first + (7 * week + 6) * day)}
            for week in range(WEEKS)]
