import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import catalog
import gradebook
import scoring


class AcceptsNumberTest(unittest.TestCase):
    def test_scientific_notation_and_comma_match_within_three_percent(self):
        self.assertTrue(scoring.accepts_number(1.5e-5, 3, "1,5E-5"))
        self.assertTrue(scoring.accepts_number("1.5E-5", None, "0.000015"))
        self.assertFalse(scoring.accepts_number(1.5e-5, 3, "1.6E-5"))

    def test_empty_and_text_are_wrong(self):
        self.assertFalse(scoring.accepts_number(1.5, 3, ""))
        self.assertFalse(scoring.accepts_number(1.5, 3, "много"))

    def test_zero_tolerance_is_exact_and_expected_zero_is_exact(self):
        self.assertTrue(scoring.accepts_number("1,50", 0, "1.5"))
        self.assertFalse(scoring.accepts_number(1.5, 0, "1.51"))
        self.assertTrue(scoring.accepts_number(0, 3, "0"))
        self.assertFalse(scoring.accepts_number(0, 3, "0.0001"))

    def test_tolerance_outside_range_keeps_previous(self):
        self.assertEqual(scoring.tolerance_percent("", None), 3)
        self.assertEqual(scoring.tolerance_percent(0, None), 0)
        self.assertEqual(scoring.tolerance_percent(100, None), 100)
        self.assertEqual(scoring.tolerance_percent(101, 5), 5)
        self.assertEqual(scoring.tolerance_percent(-1, 5), 5)


class CalculationQuestionTest(unittest.TestCase):
    def test_publish_accepts_a_calculation_and_still_checks_choices(self):
        course = catalog.create_course("Курс", [])
        test = catalog.add_test(course, "Смешанный")
        catalog.save_test(course, test["id"], "Смешанный", True, [
            {
                "id": "q1",
                "type": "calc",
                "prompt": [{"type": "text", "text": "Сколько?"}],
                "expected": "1,5E-5",
                "tolerance": "",
                "unit": " моль/л ",
                "options": [],
            },
            {
                "id": "q2",
                "type": "choice",
                "prompt": [{"type": "text", "text": "Выбор"}],
                "options": [
                    {"id": "a", "text": "да", "correct": True},
                    {"id": "b", "text": "нет", "correct": False},
                ],
            },
        ], True)
        saved = course["tests"][0]["questions"]
        self.assertEqual(saved[0]["tolerance"], 3)
        self.assertEqual(saved[0]["unit"], "моль/л")
        student = scoring.to_student_test(course["tests"][0], "c1")
        self.assertEqual(student["questions"][0]["unit"], "моль/л")
        self.assertEqual(student["questions"][0]["options"], [])
        score = scoring.score_attempt(course["tests"][0], {
            "q1": "0.000015",
            "q2": ["a"],
        })
        self.assertEqual(score, {"score": 2, "total": 2})

    def test_changed_expected_number_starts_a_new_edition(self):
        first = {
            "title": "Тест",
            "questions": [{
                "type": "calc",
                "prompt": [{"type": "text", "text": "Сколько?"}],
                "expected": "1.5",
                "tolerance": 3,
                "unit": "эВ",
            }],
        }
        same = {
            "title": "Тест",
            "allowRetake": False,
            "questions": [{
                "type": "calc",
                "prompt": [{"type": "text", "text": "Сколько?"}],
                "expected": "1.5",
                "tolerance": 3,
                "unit": "эВ",
            }],
        }
        changed = {
            "title": "Тест",
            "questions": [{
                "type": "calc",
                "prompt": [{"type": "text", "text": "Сколько?"}],
                "expected": "2.5",
                "tolerance": 3,
                "unit": "эВ",
            }],
        }
        self.assertTrue(gradebook.continues_sheet(first, same))
        self.assertFalse(gradebook.continues_sheet(first, changed))


if __name__ == "__main__":
    unittest.main()
