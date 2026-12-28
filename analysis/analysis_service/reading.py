"""
The reading of the actions: the only place that calls the reader of
platform_analysis.
"""

import re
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
    try:
        with warnings.catch_warnings():
            # About people that the platform does not know
            warnings.simplefilter("ignore")
            return actions.load_openmeta_actions(data)
    except ValueError as error:
        # Only at the start of the text: after it there can be an id
        found = re.match(r"the actions, action (\d+)\b", str(error))
        raise WrongActions(int(found[1]) if found else None) from None
    except RecursionError:
        # Too many lists or objects, one inside the other
        raise WrongActions() from None
