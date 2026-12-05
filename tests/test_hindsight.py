import unittest

from followthrough.hindsight import story


def problem(status, timeline, minor=False, fixed=False):
    return {"status": status, "timeline": timeline, "minor": minor, "fixed_since_first": fixed}


REPEATED = [
    {"date": "2022-04-20", "text": "Reported in inspection", "kind": "report"},
    {"date": "2022-12-30", "text": "Emergency shoring / temporary repair (WO-1)", "kind": "related"},
    {"date": "2024-03-20", "text": "Reported again", "kind": "report"},
]


class StoryTest(unittest.TestCase):
    def test_repeated_open_problem_tells_the_story(self):
        plain = {"problems": [problem("REPEATED_NOT_DONE", REPEATED), problem("REPEATED_NOT_DONE", [REPEATED[0], REPEATED[2]])]}
        self.assertEqual([(e["date"], e["kind"]) for e in story(plain)],
                         [("2022-04-20", "report"), ("2022-12-30", "related"), ("2024-03-20", "report")])

    def test_new_minor_or_fixed_problems_have_no_story(self):
        first = [{"date": "2023-10-15", "text": "First reported", "kind": "report"}, {"date": "2023-12-03", "text": "First reported", "kind": "report"}]
        plain = {"problems": [problem("NEW", first), problem("REPEATED_NOT_DONE", REPEATED, minor=True), problem("REPEATED_NOT_DONE", REPEATED, fixed=True)]}
        self.assertEqual(story(plain), [])


if __name__ == "__main__":
    unittest.main()
