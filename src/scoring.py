import copy
import re

import gradebook
import pictures

_NUMBER = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?")


class AttemptError(ValueError):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def to_student_test(test, course_id):
    questions = []
    for question in test.get("questions") or []:
        options = []
        for option in question.get("options") or []:
            student_option = {
                "id": option["id"],
                "text": option.get("text") or "",
                "image": option_image_path(course_id, test["id"], question["id"], option),
                "correct": bool(option.get("correct")),
            }
            if student_option["image"]:
                student_option["imagePercent"] = pictures.picture_percent(option.get("imagePercent"), None)
            options.append(student_option)
        student_question = {
            "id": question["id"],
            "prompt": copy.deepcopy(question.get("prompt") or []),
            "options": [] if question.get("type") == "calc" else options,
        }
        if question.get("type") == "calc":
            student_question["type"] = "calc"
            student_question["expected"] = question.get("expected") or ""
            student_question["tolerance"] = tolerance_percent(question.get("tolerance"), None)
            student_question["unit"] = question.get("unit") or ""
        picture = question_image_path(course_id, test["id"], question)
        if picture:
            student_question["image"] = picture
            student_question["imagePercent"] = pictures.picture_percent(question.get("imagePercent"), None)
            student_question["imageAlign"] = pictures.picture_align(question.get("imageAlign"))
        questions.append(student_question)
    return {
        "id": test["id"],
        "title": test.get("title") or "Тест",
        "allowRetake": bool(test.get("allowRetake", True)),
        "edition": gradebook.grade_edition(test),
        "publishedOn": test.get("gradePublishedOn") or "",
        "questions": questions,
    }


def student_tests(course):
    visible = []
    for test in course.get("tests") or []:
        if not test.get("published"):
            continue
        visible.append(to_student_test(test, course["id"]))
    return visible


def question_image_path(course_id, test_id, question):
    image = question.get("image") or ""
    if not image:
        return ""
    return "tests/published/%s/%s/%s-%s" % (course_id, test_id, question["id"], image)


def option_image_path(course_id, test_id, question_id, option):
    image = option.get("image") or ""
    if not image:
        return ""
    return "tests/published/%s/%s/%s-%s-%s" % (
        course_id, test_id, question_id, option["id"], image
    )


def ready_to_publish(test):
    questions = test.get("questions") or []
    if not questions:
        return False
    for question in questions:
        if question.get("type") == "calc":
            if parse_number(question.get("expected")) is None:
                return False
            continue
        options = question.get("options") or []
        if len(options) < 2:
            return False
        if not any(option.get("correct") for option in options):
            return False
    return True


def score_attempt(test, answers):
    score = 0
    questions = test.get("questions") or []
    for question in questions:
        if question_correct(question, answers if isinstance(answers, dict) else {}):
            score += 1
    return {"score": score, "total": len(questions)}


def question_correct(question, answers):
    if question.get("type") == "calc":
        typed = answers.get(question["id"])
        if isinstance(typed, list):
            typed = typed[0] if typed else ""
        return accepts_number(question.get("expected"), question.get("tolerance"), typed)
    return selection_matches(question, answers)


def accepts_number(expected, tolerance, typed):
    target = parse_number(expected)
    student = parse_number(typed)
    if target is None or student is None:
        return False
    if target == 0:
        return student == 0
    allowance = tolerance_percent(tolerance, None)
    if allowance == 0:
        return student == target
    return abs(student - target) <= abs(target) * (allowance / 100.0)


def tolerance_percent(value, previous):
    kept = _whole_percent(previous)
    if kept is None:
        kept = 3
    if value is None or (isinstance(value, str) and not str(value).strip()):
        return kept
    number = _whole_percent(value)
    if number is None or number < 0 or number > 100:
        return kept
    return number


def parse_number(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        if value != value or value in (float("inf"), float("-inf")):
            return None
        return float(value)
    text = str(value).strip().replace(",", ".")
    if not text or _NUMBER.fullmatch(text) is None:
        return None
    try:
        number = float(text)
    except ValueError:
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _whole_percent(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            number = float(text.replace(",", "."))
        except ValueError:
            return None
    elif isinstance(value, (int, float)):
        number = float(value)
    else:
        return None
    if number != int(number):
        return None
    return int(number)


def selection_matches(question, answers):
    option_ids = {option["id"] for option in question.get("options") or []}
    correct = {
        option["id"]
        for option in question.get("options") or []
        if option.get("correct")
    }
    chosen = chosen_ids(answers, question["id"])
    if not chosen <= option_ids:
        return False
    return chosen == correct


def chosen_ids(answers, question_id):
    if not isinstance(answers, dict):
        return set()
    raw = answers.get(question_id)
    if not isinstance(raw, list):
        return set()
    return {str(item) for item in raw}


def prepare_attempt(test, course_id, course_title, name, email, answers, prior, submitted_at):
    name_key = " ".join((name or "").split())
    email_key = (email or "").strip().lower()
    if not name_key:
        raise AttemptError("identity")
    same = [
        item for item in prior
        if item.get("nameKey") == name_key
        and item.get("emailKey") == email_key
        and item.get("testId") == test["id"]
        and item.get("courseId") == course_id
    ]
    if not test.get("allowRetake", True) and same:
        raise AttemptError("retake")
    result = score_attempt(test, answers if isinstance(answers, dict) else {})
    return {
        "courseId": course_id,
        "courseTitle": course_title,
        "testId": test["id"],
        "testTitle": test.get("title") or "Тест",
        "name": (name or "").strip(),
        "email": (email or "").strip(),
        "nameKey": name_key,
        "emailKey": email_key,
        "answers": answers if isinstance(answers, dict) else {},
        "snapshot": copy.deepcopy(test.get("questions") or []),
        "score": result["score"],
        "total": result["total"],
        "attemptNumber": len(same) + 1,
        "submittedAt": submitted_at,
    }
