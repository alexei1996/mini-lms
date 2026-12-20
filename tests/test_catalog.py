import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import catalog
import scoring


def choice(text):
    return [{
        "prompt": [{"type": "text", "text": text}],
        "options": [
            {"id": "a", "text": "да", "correct": True},
            {"id": "b", "text": "нет", "correct": False},
        ],
    }]


class CatalogTest(unittest.TestCase):
    def test_new_course_has_a_student_link_and_no_materials(self):
        course = catalog.create_course("Новый курс", [])
        self.assertEqual(course["title"], "Новый курс")
        self.assertEqual(course["presentations"], [])
        self.assertEqual(course["tests"], [])
        self.assertTrue(course["id"])

    def test_blank_title_is_rejected(self):
        with self.assertRaises(ValueError):
            catalog.create_course("   ", [])

    def test_draft_is_hidden_from_the_student(self):
        course = catalog.create_course("Курс", [])
        catalog.add_prepared_presentation(course)
        public = catalog.public_course(course)
        self.assertEqual(public["presentations"], [])
        self.assertEqual(public["tests"], [])
        self.assertNotIn("published", str(public))

    def test_publish_then_unpublish(self):
        course = catalog.create_course("Курс", [])
        presentation = catalog.add_prepared_presentation(course)
        catalog.set_published(course, presentation["id"], True)
        public = catalog.public_course(course)
        self.assertEqual(public["presentations"][0]["title"], "Подготовленная презентация")
        self.assertEqual(len(public["presentations"][0]["slides"]), 3)
        self.assertNotIn("published", public["presentations"][0])
        catalog.set_published(course, presentation["id"], False)
        self.assertEqual(catalog.public_course(course)["presentations"], [])

    def test_rename_keeps_the_slides_and_shows_the_new_title(self):
        course = catalog.create_course("Курс", [])
        presentation = catalog.add_prepared_presentation(course)
        catalog.set_published(course, presentation["id"], True)
        catalog.rename_presentation(course, presentation["id"], "  Тема 2.1   Сера  ")
        self.assertEqual(presentation["title"], "Тема 2.1 Сера")
        self.assertEqual(len(presentation["slides"]), 3)
        self.assertTrue(presentation["published"])
        public = catalog.public_course(course)
        self.assertEqual(public["presentations"][0]["title"], "Тема 2.1 Сера")
        catalog.rename_presentation(course, presentation["id"], "   ")
        self.assertEqual(presentation["title"], "Презентация")
        with self.assertRaises(KeyError):
            catalog.rename_presentation(course, "missing", "Другое")

    def test_section_text_stays_hidden_until_published(self):
        course = catalog.create_course("Курс", [])
        catalog.ensure_sections(course)
        self.assertEqual([section["id"] for section in course["sections"]], ["method", "announce"])
        catalog.set_section(course, "method", "Для ученика", False)
        self.assertEqual(catalog.public_course(course)["sections"], [])
        catalog.set_section(course, "method", "Для ученика", True)
        visible = catalog.public_course(course)["sections"]
        self.assertEqual(visible[0]["text"], "Для ученика")
        catalog.set_section(
            course,
            "method",
            '<p style="text-align: center"><strong>Глава</strong> <a href="https://example.com">ссылка</a></p><script>bad</script>',
            True,
        )
        cleaned = catalog.public_course(course)["sections"][0]["text"]
        self.assertIn("<strong>Глава</strong>", cleaned)
        self.assertIn('href="https://example.com"', cleaned)
        self.assertIn("text-align: center", cleaned)
        self.assertNotIn("script", cleaned)
        self.assertNotIn("published", visible[0])

    def test_delete_removes_course_presentation_and_test(self):
        course = catalog.create_course("Курс", [])
        presentation = catalog.add_prepared_presentation(course)
        course["tests"].append({"id": "t1", "title": "Проверка"})
        catalog.delete_presentation(course, presentation["id"])
        catalog.delete_test(course, "t1")
        self.assertEqual(course["presentations"], [])
        self.assertEqual(course["tests"], [])
        self.assertEqual(catalog.delete_course([course], course["id"]), [])

    def test_save_keeps_the_grade_sheet_until_the_teacher_asks(self):
        course = catalog.create_course("Курс", [])
        test = catalog.add_test(course, "Тема")
        catalog.save_test(course, test["id"], "Тема", True, choice("Первый"), False)
        self.assertNotIn("gradeEdition", test)
        catalog.save_test(course, test["id"], "Тема", True, choice("Первый"), True)
        kept = test["gradeEdition"]
        day = test["gradePublishedOn"]
        catalog.save_test(course, test["id"], "Новое название", True, choice("Другой вопрос"), True)
        self.assertEqual(test["gradeEdition"], kept)
        self.assertEqual(test["gradePublishedOn"], day)
        self.assertEqual(scoring.to_student_test(test, course["id"])["edition"], kept)
        catalog.save_test(course, test["id"], "Новое название", True, choice("Другой вопрос"), True, True)
        self.assertNotEqual(test["gradeEdition"], kept)
        self.assertEqual(
            scoring.to_student_test(test, course["id"])["edition"],
            test["gradeEdition"],
        )

    def test_password_check_does_not_accept_a_wrong_pair(self):
        login = {"email": "teacher@localhost", "password": "secret-pass"}
        self.assertTrue(catalog.password_matches(login, "teacher@localhost", "secret-pass"))
        self.assertFalse(catalog.password_matches(login, "teacher@localhost", "nope"))
        self.assertFalse(catalog.password_matches(login, "other@localhost", "secret-pass"))


if __name__ == "__main__":
    unittest.main()
