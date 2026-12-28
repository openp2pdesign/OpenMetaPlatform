"""
One calculation, in its own process, so that it can be stopped at any moment:

    python -m analysis_service.calculate <network|similar> <periods> <gzip|plain>

It reads the request from the standard input, and writes the status (three
digits) and the answer. <periods> is the
largest number of periods.
"""

import gzip
import json
import sys
import traceback

from .network import Refused, answer_network, answer_similar

ANSWERS = {"network": answer_network, "similar": answer_similar}


def main(kind, most_periods, encoding):
    try:
        status, answer = 200, ANSWERS[kind](
            sys.stdin.buffer.read(), int(most_periods))
    except Refused as refused:
        status, answer = refused.status, {"error": refused.reason}
    except Exception as error:
        # The text of the error could have an id: only its name and its place
        place = traceback.extract_tb(error.__traceback__)[-1]
        print("%s, %s line %d" % (
            type(error).__name__, place.name, place.lineno), file=sys.stderr)
        status, answer = 500, {"error": "The calculation did not work."}
    content = json.dumps(answer, separators=(",", ":")).encode()
    if encoding == "gzip":
        content = gzip.compress(content, 6)
    sys.stdout.buffer.write(b"%d" % status + content)


if __name__ == "__main__":
    main(*sys.argv[1:])
