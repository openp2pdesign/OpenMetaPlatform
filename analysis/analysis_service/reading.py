"""
The reading of the actions: the only place that calls the reader of
platform_analysis.

The reader of commit f445de0 only reads files. From platform_analysis 0.40
there will be actions.load_openmeta_actions(data), without a file: then only
load() changes, and the temporary file goes away.
"""

import json
import re
import tempfile
import warnings

from platform_analysis import actions


class WrongActions(Exception):
    """
    The actions cannot be read. The number is the one of the wrong action, or
    None. The text of the library's error is not here, on purpose: it can have
    ids and codes, and it must not reach the answer or the log.
    """

    def __init__(self, number=None):
        super().__init__()
        self.number = number


def load(data):
    """The actions (a dict), checked by the library, with real dates."""
    # The file has no name in the folder: the system deletes it when it is
    # closed, also if this process is stopped at any moment
    with tempfile.TemporaryFile("w+", encoding="utf-8") as file:
        file.write(json.dumps(data))
        file.flush()
        file.seek(0)
        filename = "/dev/fd/%d" % file.fileno()
        try:
            with warnings.catch_warnings():
                # About people that the platform does not know
                warnings.simplefilter("ignore")
                return actions.read_openmeta_actions(filename)
        except ValueError as error:
            # Only at the start of the text: after it there can be an id
            found = re.match(re.escape(filename) + r", action (\d+)\b",
                             str(error))
            raise WrongActions(int(found[1]) if found else None) from None
