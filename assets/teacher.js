(function () {
  var root = document.getElementById("app");

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function clear() {
    root.replaceChildren();
  }

  function api(path, body) {
    var options = { headers: { "Content-Type": "application/json" } };
    if (body !== undefined) {
      options.method = "POST";
      options.body = JSON.stringify(body);
    }
    return fetch(path, options).then(function (response) {
      return response.json().then(function (payload) {
        return { ok: response.ok, status: response.status, payload: payload };
      });
    });
  }

  function showLogin(message) {
    clear();
    root.append(el("h1", null, "Вход учителя"));
    if (message) root.append(el("p", "message", message));
    var form = el("form", "stack");
    var email = field("Имя", "text");
    var password = field("Пароль", "password");
    var submit = el("button", "button", "Войти");
    submit.type = "submit";
    form.append(email.label, password.label, submit);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      api("/api/login", {
        email: email.input.value,
        password: password.input.value,
      }).then(function (result) {
        if (!result.ok) {
          showLogin("Неверное имя или пароль.");
          return;
        }
        showCourses();
      });
    });
    root.append(form);
    root.append(homeLink());
  }

  function field(labelText, type) {
    var label = el("label", null, labelText);
    var input = document.createElement("input");
    input.type = type;
    input.required = true;
    input.autocomplete = type === "password" ? "current-password" : "username";
    label.append(input);
    return { label: label, input: input };
  }

  function homeLink() {
    var link = el("a", "text-link back", "Ко всем курсам");
    link.href = "index.html";
    return link;
  }

  var feedback = null;
  var opened = {};

  function markOpen(place) {
    if (!place || !place.courseId) return;
    opened["course-" + place.courseId] = true;
    if (place.kind === "presentation" || place.kind === "presentations") {
      opened["presentations-" + place.courseId] = true;
    }
    if (place.kind === "announce") opened["announce-" + place.courseId] = true;
    if (place.kind === "method") opened["materials-" + place.courseId] = true;
    if (place.kind === "test" || place.kind === "tests") {
      opened["tests-" + place.courseId] = true;
      if (place.kind === "test") opened["test-" + place.courseId + "-" + place.id] = true;
    }
  }

  function feedbackNote() {
    var line = el("p", "message", feedback.text);
    line.dataset.feedback = "1";
    return line;
  }

  function here(courseId, kind, id) {
    return feedback && feedback.place &&
      feedback.place.courseId === courseId &&
      feedback.place.kind === kind &&
      (feedback.place.id || "") === (id || "");
  }

  function showFeedback(text, place) {
    feedback = { text: text, place: place };
    markOpen(place);
    showCourses();
  }

  function busy(button, label, place, work) {
    if (button.disabled) return;
    var previous = button.textContent;
    button.disabled = true;
    button.textContent = label;
    Promise.resolve().then(work).then(function (text) {
      button.disabled = false;
      button.textContent = previous;
      showFeedback(text, place);
    }, function () {
      button.disabled = false;
      button.textContent = previous;
      showFeedback("Не удалось сохранить.", place);
    });
  }

  function showCourses() {
    Promise.all([api("/api/courses"), api("/api/attempts")]).then(function (results) {
      var result = results[0];
      var attempts = results[1].ok ? results[1].payload : [];
      if (!result.ok) {
        showLogin();
        return;
      }
      clear();
      root.append(el("h1", null, "Курсы учителя"));
      var logout = el("button", "button button-quiet", "Выйти");
      logout.type = "button";
      logout.addEventListener("click", function () {
        api("/api/logout", {}).then(function () { showLogin(); });
      });
      root.append(logout);

      var form = el("form", "stack");
      var title = document.createElement("input");
      title.required = true;
      title.placeholder = "Название курса";
      var create = el("button", "button", "Создать курс");
      create.type = "submit";
      form.append(title, create);
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        busy(create, "Создаю…", { courseId: "", kind: "courses" }, function () {
          return api("/api/courses", { title: title.value }).then(function (created) {
            if (!created.ok) throw new Error("course");
            return "Курс создан.";
          });
        });
      });
      root.append(form);
      if (feedback && feedback.place && feedback.place.kind === "courses") {
        root.append(feedbackNote());
      }

      result.payload.forEach(function (course) {
        root.append(courseCard(course, attempts));
      });
      root.append(homeLink());
      var shown = root.querySelector("[data-feedback]");
      if (shown) shown.scrollIntoView({ block: "nearest" });
    });
  }

  function courseCard(course, attempts) {
    var tools = el("div", "row");
    tools.append(removeButton("Удалить курс «" + course.title + "»?", {
      courseId: course.id,
    }, { courseId: "", kind: "courses" }));
    var link = el("a", "text-link", "Ссылка для ученика");
    link.href = "course.html?course=" + encodeURIComponent(course.id);
    tools.append(link);
    var presentations = [];
    if (here(course.id, "presentations")) presentations.push(feedbackNote());
    presentations.push(uploadControl(course));
    if (course.presentations.length === 0) {
      var add = el("button", "button", "Добавить подготовленную презентацию");
      add.type = "button";
      add.addEventListener("click", function () {
        busy(add, "Создаю…", { courseId: course.id, kind: "presentations" }, function () {
          return api("/api/presentations", { courseId: course.id }).then(function (result) {
            if (!result.ok) throw new Error("presentation");
            return "Презентация добавлена.";
          });
        });
      });
      presentations.push(add);
    }
    course.presentations.forEach(function (presentation) {
      presentations.push(presentationRow(course, presentation));
    });
    return fold("course-" + course.id, course.title, [
      tools,
      fold("presentations-" + course.id, "Презентации", presentations),
      fold("announce-" + course.id, "Объявления", [sectionEditor(course, "announce")]),
      fold("materials-" + course.id, "Методические материалы", [sectionEditor(course, "method")]),
      fold("tests-" + course.id, "Тесты", [testsBlock(course, attempts)]),
    ]);
  }

  function fold(id, title, nodes) {
    var box = document.createElement("details");
    box.className = "fold";
    if (opened[id]) box.open = true;
    var summary = document.createElement("summary");
    summary.textContent = title;
    box.append(summary);
    nodes.forEach(function (node) { box.append(node); });
    box.addEventListener("toggle", function () { opened[id] = box.open; });
    return box;
  }

  function presentationRow(course, presentation) {
    var row = el("div", "row");
    var title = document.createElement("input");
    title.className = "presentation-title";
    title.value = presentation.title || "";
    title.setAttribute("aria-label", "Название презентации");
    var saveTitle = el("button", "button", "Сохранить название");
    saveTitle.type = "button";
    var titlePlace = { courseId: course.id, kind: "presentation", id: presentation.id };
    saveTitle.addEventListener("click", function () {
      busy(saveTitle, "Сохраняю…", titlePlace, function () {
        return api("/api/presentations/title", {
          courseId: course.id,
          presentationId: presentation.id,
          title: title.value,
        }).then(function (result) {
          if (!result.ok) throw new Error("title");
          return "Название презентации сохранено.";
        });
      });
    });
    row.append(title, saveTitle);
    var state = presentation.published ? "Опубликована" : "Черновик";
    row.append(el("p", null, state));
    var toggle = el("button", "button", presentation.published ? "Снять с публикации" : "Опубликовать");
    toggle.type = "button";
    var nextPublished = !presentation.published;
    toggle.addEventListener("click", function () {
      busy(toggle, nextPublished ? "Публикую…" : "Снимаю с публикации…", titlePlace, function () {
        return api("/api/publish", {
          courseId: course.id,
          presentationId: presentation.id,
          published: nextPublished,
        }).then(function (result) {
          if (!result.ok) throw new Error("publish");
          return nextPublished ? "Презентация опубликована." : "Презентация снята с публикации.";
        });
      });
    });
    row.append(toggle);
    row.append(removeButton("Удалить презентацию «" + presentation.title + "»?", {
      courseId: course.id,
      presentationId: presentation.id,
    }, { courseId: course.id, kind: "presentations" }));
    if (here(course.id, "presentation", presentation.id)) row.append(feedbackNote());
    if (presentation.slides && presentation.slides.length) {
      var thumbs = el("div", "thumbs");
      presentation.slides.forEach(function (src, index) {
        var image = document.createElement("img");
        image.src = src;
        image.alt = "Слайд " + (index + 1);
        thumbs.append(image);
      });
      row.append(thumbs);
    }
    return row;
  }

  function testsBlock(course, attempts) {
    var block = el("div");
    var createRow = el("div", "row");
    var title = document.createElement("input");
    title.placeholder = "Название теста";
    var create = el("button", "button", "Создать тест");
    create.type = "button";
    create.addEventListener("click", function () {
      busy(create, "Создаю…", { courseId: course.id, kind: "tests" }, function () {
        return api("/api/tests", { courseId: course.id, title: title.value }).then(function (result) {
          if (!result.ok) throw new Error("test");
          return "Тест создан.";
        });
      });
    });
    createRow.append(title, create);
    block.append(createRow);
    if (here(course.id, "tests")) block.append(feedbackNote());
    if (!course.tests || course.tests.length === 0) {
      block.append(el("p", "empty", "Тестов пока нет."));
      return block;
    }
    course.tests.forEach(function (test) {
      block.append(fold(
        "test-" + course.id + "-" + test.id,
        test.title || "Тест",
        [testEditor(course, test, attempts)]
      ));
    });
    return block;
  }

  function testEditor(course, test, attempts) {
    var card = el("div", "question");
    var head = el("div", "row");
    var title = document.createElement("input");
    title.value = test.title || "";
    head.append(title);
    head.append(removeButton("Удалить тест «" + (test.title || "Тест") + "»?", {
      courseId: course.id,
      testId: test.id,
    }, { courseId: course.id, kind: "tests" }));
    card.append(head);
    var retake = document.createElement("input");
    retake.type = "checkbox";
    retake.checked = test.allowRetake !== false;
    var retakeLabel = el("label", "choice", "Можно сдать ещё раз");
    retakeLabel.prepend(retake);
    card.append(retakeLabel);
    var state = test.published ? "Опубликован" : "Черновик";
    card.append(el("p", null, state));
    var questions = el("div");
    (test.questions || []).forEach(function (question, index) {
      questions.append(questionFold(question, index));
    });
    card.append(questions);
    var add = el("button", "button button-quiet", "Добавить вопрос");
    add.type = "button";
    add.addEventListener("click", function () {
      var added = {
        id: "q" + Date.now(),
        prompt: [{ type: "text", text: "" }],
        options: [
          { id: "o1", text: "", image: "", correct: false },
          { id: "o2", text: "", image: "", correct: false },
        ],
      };
      var folded = questionFold(added, questions.children.length);
      folded.open = true;
      questions.append(folded);
    });
    var save = el("button", "button", "Сохранить");
    save.type = "button";
    var refresh = el("button", "button", "Сохранить и обновить таблицу");
    refresh.type = "button";
    var publish = el("button", "button", test.published ? "Снять с публикации" : "Опубликовать");
    publish.type = "button";
    var testPlace = { courseId: course.id, kind: "test", id: test.id };
    function send(published, refreshSheet, button, busyLabel, naming) {
      busy(button, busyLabel, testPlace, function () {
        return api("/api/tests/save", {
          courseId: course.id,
          testId: test.id,
          title: title.value,
          allowRetake: retake.checked,
          questions: readQuestions(questions),
          published: published,
          refreshSheet: !!refreshSheet,
        }).then(function (result) {
          if (!result.ok) {
            return "В тестовом вопросе нужно два варианта и один верный. В расчётной задаче нужно ожидаемое число.";
          }
          if (naming === "publish") {
            return published ? "Тест опубликован." : "Тест снят с публикации.";
          }
          if (result.payload && result.payload.sheetUpdated) {
            return "Тест сохранён. Новые сдачи пойдут в новую таблицу.";
          }
          return "Тест сохранён. Таблица с оценками остаётся прежней.";
        });
      });
    }
    save.addEventListener("click", function () {
      send(test.published, false, save, "Сохраняю…", "save");
    });
    refresh.addEventListener("click", function () {
      send(test.published, true, refresh, "Сохраняю…", "refresh");
    });
    publish.addEventListener("click", function () {
      var next = !test.published;
      send(next, false, publish, next ? "Публикую…" : "Снимаю с публикации…", "publish");
    });
    var actions = el("div", "row");
    actions.append(add, save, refresh, publish);
    card.append(actions);
    if (here(course.id, "test", test.id)) card.append(feedbackNote());
    var mine = (attempts || []).filter(function (attempt) {
      return attempt.courseId === course.id && attempt.testId === test.id;
    });
    if (mine.length) {
      var lines = [];
      mine.forEach(function (attempt) {
        var who = attempt.email ? attempt.name + ", " + attempt.email : attempt.name;
        var line = el("p", null, attempt.submittedAt + " — " + who +
          " — " + attempt.score + " из " + attempt.total + ", попытка " + attempt.attemptNumber);
        lines.push(line);
        (attempt.snapshot || []).forEach(function (question, index) {
          var chosen = attempt.answers && attempt.answers[question.id] ? attempt.answers[question.id] : [];
          var correct = (question.options || []).filter(function (option) { return option.correct; }).map(function (option) {
            return option.text || option.id;
          }).join(", ");
          var picked = (question.options || []).filter(function (option) {
            return chosen.indexOf(option.id) !== -1;
          }).map(function (option) { return option.text || option.id; }).join(", ");
          lines.push(el("p", "empty", "Вопрос " + (index + 1) + ". Выбрано: " + (picked || "ничего") + ". Верно: " + correct));
        });
      });
      card.append(fold("attempts-" + course.id + "-" + test.id, "Сдачи", lines));
    }
    return card;
  }

  function questionLabel(index, type) {
    var name = type === "calc" ? "расчётная задача" : "тестовый вопрос";
    return "Вопрос " + (index + 1) + " — " + name;
  }

  function questionFold(question, index) {
    return fold("question-" + question.id, questionLabel(index, question.type), [questionEditor(question, index)]);
  }

  function questionEditor(question, index) {
    var block = el("fieldset", "question");
    block.dataset.question = question.id;
    block.append(el("legend", null, questionLabel(index, question.type)));
    var kindLabel = el("label", null, "Тип вопроса");
    var kind = document.createElement("select");
    kind.className = "question-kind";
    kind.dataset.kind = "1";
    [["choice", "Тестовый вопрос"], ["calc", "Расчётная задача"]].forEach(function (item) {
      var option = document.createElement("option");
      option.value = item[0];
      option.textContent = item[1];
      kind.append(option);
    });
    kind.value = question.type === "calc" ? "calc" : "choice";
    kindLabel.append(kind);
    block.append(kindLabel);
    var removeQuestion = el("button", "button button-quiet", "Удалить вопрос");
    removeQuestion.type = "button";
    removeQuestion.addEventListener("click", function () {
      if (!window.confirm("Удалить этот вопрос?")) return;
      var fold = block.closest("details");
      var list = fold.parentElement;
      fold.remove();
      renumberQuestions(list);
    });
    block.append(removeQuestion);
    var fragments = el("div");
    (question.prompt || [{ type: "text", text: "" }]).forEach(function (fragment) {
      fragments.append(fragmentEditor(fragment));
    });
    var addFragment = el("button", "button button-quiet", "Добавить фрагмент");
    addFragment.type = "button";
    addFragment.addEventListener("click", function () {
      fragments.append(fragmentEditor({ type: "text", text: "" }));
    });
    block.append(fragments, addFragment);
    var picture = questionPicture(question.image || "", question.imagePercent, question.imageAlign);
    block.dataset.image = question.image || "";
    picture.onImage = function (id) { block.dataset.image = id; };
    block.append(picture);
    var options = el("div");
    (question.options || []).forEach(function (option) {
      options.append(optionEditor(option));
    });
    var count = document.createElement("input");
    count.type = "number";
    count.min = "2";
    count.value = String(Math.max(2, (question.options || []).length));
    var applyCount = el("button", "button button-quiet", "Задать число вариантов");
    applyCount.type = "button";
    applyCount.addEventListener("click", function () {
      var wanted = Math.max(2, Number(count.value) || 2);
      while (options.children.length < wanted) {
        options.append(optionEditor({ id: "o" + Date.now() + options.children.length, text: "", image: "", correct: false }));
      }
      while (options.children.length > wanted) options.removeChild(options.lastElementChild);
    });
    var countRow = el("div", "row");
    countRow.append(count, applyCount);
    var calc = el("div", "row");
    var expected = document.createElement("input");
    expected.type = "text";
    expected.dataset.expected = "1";
    expected.placeholder = "Ожидаемое число";
    expected.value = question.expected || "";
    var tolerance = document.createElement("input");
    tolerance.type = "number";
    tolerance.dataset.tolerance = "1";
    tolerance.min = "0";
    tolerance.max = "100";
    tolerance.step = "1";
    tolerance.placeholder = "3";
    tolerance.setAttribute("aria-label", "Допуск, %");
    if (question.tolerance === 0 || question.tolerance) tolerance.value = String(question.tolerance);
    var unit = document.createElement("input");
    unit.type = "text";
    unit.dataset.unit = "1";
    unit.placeholder = "Единица";
    unit.value = question.unit || "";
    calc.append(expected, tolerance, unit);
    function applyKind() {
      var calcOn = kind.value === "calc";
      calc.hidden = !calcOn;
      options.hidden = calcOn;
      countRow.hidden = calcOn;
    }
    kind.addEventListener("change", function () {
      applyKind();
      var details = block.closest("details");
      if (!details || !details.parentElement) return;
      var position = Array.prototype.indexOf.call(details.parentElement.children, details);
      var text = questionLabel(position, kind.value);
      var summary = details.querySelector("summary");
      if (summary) summary.textContent = text;
      var legend = block.querySelector("legend");
      if (legend) legend.textContent = text;
    });
    applyKind();
    block.append(options, countRow, calc);
    return block;
  }

  function renumberQuestions(list) {
    Array.prototype.forEach.call(list.children, function (fold, index) {
      var summary = fold.querySelector("summary");
      var kind = fold.querySelector("[data-kind]");
      var text = questionLabel(index, kind ? kind.value : "choice");
      if (summary) summary.textContent = text;
      var legend = fold.querySelector("legend");
      if (legend) legend.textContent = text;
    });
  }

  function questionPicture(imageId, percent, align) {
    var row = el("div", "question-picture");
    var controls = el("div", "row");
    var file = document.createElement("input");
    file.type = "file";
    file.accept = "image/png,image/jpeg";
    var place = document.createElement("select");
    place.dataset.align = "1";
    [["left", "Слева"], ["center", "По центру"]].forEach(function (item) {
      var option = document.createElement("option");
      option.value = item[0];
      option.textContent = item[1];
      place.append(option);
    });
    place.value = align === "center" ? "center" : "left";
    var preview = el("div", "option-preview");
    var caption = el("p", null, "");
    var thumb = document.createElement("img");
    thumb.alt = "Картинка вопроса";
    var removePicture = el("button", "button button-quiet", "Удалить картинку");
    removePicture.type = "button";
    removePicture.hidden = true;
    function applyPlace() {
      thumb.classList.toggle("is-centered", place.value === "center");
    }
    function showImage(src) {
      thumb.src = src;
      caption.textContent = "Эту картинку ученик увидит под текстом вопроса";
      if (!preview.contains(thumb)) preview.prepend(thumb);
      removePicture.hidden = false;
      applyPlace();
    }
    function showEmpty() {
      thumb.removeAttribute("src");
      if (preview.contains(thumb)) preview.removeChild(thumb);
      caption.textContent = "Картинки к вопросу нет.";
      removePicture.hidden = true;
      file.value = "";
      row.onImage("");
    }
    row.onImage = function () {};
    thumb.addEventListener("load", function () {
      if (thumb.getAttribute("src")) caption.textContent = "Эту картинку ученик увидит под текстом вопроса";
    });
    thumb.addEventListener("error", function () {
      caption.textContent = "Картинку не удалось открыть.";
    });
    place.addEventListener("change", applyPlace);
    removePicture.addEventListener("click", function () {
      showEmpty();
    });
    if (imageId) showImage("/api/test-image/" + imageId);
    else showEmpty();
    file.addEventListener("change", function () {
      var image = file.files && file.files[0];
      if (!image) return;
      var reader = new FileReader();
      reader.onload = function () {
        showImage(String(reader.result));
        api("/api/test-image", { contentBase64: String(reader.result).split(",")[1] }).then(function (result) {
          if (result.ok) row.onImage(result.payload.id);
          else showEmpty();
        });
      };
      reader.readAsDataURL(image);
    });
    preview.append(caption);
    controls.append(file, percentField(percent), place, removePicture);
    row.append(controls, preview);
    return row;
  }

  function percentField(value) {
    var input = document.createElement("input");
    input.type = "number";
    input.min = "10";
    input.max = "40";
    input.step = "1";
    input.className = "percent";
    input.dataset.percent = "1";
    input.placeholder = "20";
    input.setAttribute("aria-label", "Высота, %");
    if (value) input.value = String(value);
    return input;
  }

  function fragmentEditor(fragment) {
    var row = el("div", "row");
    row.dataset.fragment = "1";
    var kind = document.createElement("select");
    [["text", "Текст"], ["bold", "Жирный"], ["italic", "Курсив"], ["list", "Список"], ["formula", "Формула"]].forEach(function (item) {
      var option = document.createElement("option");
      option.value = item[0];
      option.textContent = item[1];
      if (item[0] === fragment.type) option.selected = true;
      kind.append(option);
    });
    var text = document.createElement("textarea");
    text.value = fragment.text || "";
    row.append(kind, text);
    return row;
  }

  function optionEditor(option) {
    var row = el("div", "row");
    row.dataset.option = option.id;
    if (option.image) row.dataset.image = option.image;
    var text = document.createElement("input");
    text.type = "text";
    text.value = option.text || "";
    text.placeholder = "Текст варианта";
    var correct = document.createElement("input");
    correct.type = "checkbox";
    correct.checked = !!option.correct;
    var correctLabel = el("label", "choice", "Верный");
    correctLabel.prepend(correct);
    var file = document.createElement("input");
    file.type = "file";
    file.accept = "image/png,image/jpeg";
    var preview = el("div", "option-preview");
    var caption = el("p", null, "");
    var thumb = document.createElement("img");
    thumb.alt = "Картинка варианта";
    var removePicture = el("button", "button button-quiet", "Удалить картинку");
    removePicture.type = "button";
    removePicture.hidden = true;
    function showImage(src) {
      thumb.src = src;
      caption.textContent = "Ученик увидит эту картинку";
      if (!preview.contains(thumb)) preview.prepend(thumb);
      removePicture.hidden = false;
    }
    function showEmpty() {
      thumb.removeAttribute("src");
      if (preview.contains(thumb)) preview.removeChild(thumb);
      caption.textContent = "Картинки нет. Ученик увидит только текст.";
      removePicture.hidden = true;
      file.value = "";
      delete row.dataset.image;
    }
    if (option.image) showImage("/api/test-image/" + option.image);
    else showEmpty();
    file.addEventListener("change", function () {
      var image = file.files && file.files[0];
      if (!image) return;
      var reader = new FileReader();
      reader.onload = function () {
        showImage(String(reader.result));
        api("/api/test-image", { contentBase64: String(reader.result).split(",")[1] }).then(function (result) {
          if (result.ok) row.dataset.image = result.payload.id;
          else showEmpty();
        });
      };
      reader.readAsDataURL(image);
    });
    removePicture.addEventListener("click", function () {
      showEmpty();
    });
    preview.append(caption);
    var height = percentField(option.imagePercent);
    var removeOption = el("button", "button button-quiet", "Удалить вариант");
    removeOption.type = "button";
    removeOption.addEventListener("click", function () {
      if (!window.confirm("Удалить этот вариант ответа?")) return;
      var list = row.parentElement;
      row.remove();
      var count = list.parentElement.querySelector("input[type=number]");
      if (count) count.value = String(Math.max(list.children.length, 2));
    });
    row.append(text, correctLabel, file, height, removePicture, removeOption, preview);
    return row;
  }

  function readQuestions(container) {
    var questions = [];
    container.querySelectorAll("[data-question]").forEach(function (block) {
      var prompt = [];
      block.querySelectorAll("[data-fragment]").forEach(function (row) {
        prompt.push({
          type: row.querySelector("select").value,
          text: row.querySelector("textarea").value,
        });
      });
      var options = [];
      block.querySelectorAll("[data-option]").forEach(function (row) {
        options.push({
          id: row.dataset.option,
          text: row.querySelector("input[type=text]").value,
          image: row.dataset.image || "",
          imagePercent: row.querySelector("[data-percent]").value,
          correct: row.querySelector("input[type=checkbox]").checked,
        });
      });
      questions.push({
        id: block.dataset.question,
        type: block.querySelector("[data-kind]").value,
        prompt: prompt,
        image: block.dataset.image || "",
        imagePercent: block.querySelector(".question-picture [data-percent]").value,
        imageAlign: block.querySelector(".question-picture [data-align]").value,
        expected: block.querySelector("[data-expected]").value,
        tolerance: block.querySelector("[data-tolerance]").value,
        unit: block.querySelector("[data-unit]").value,
        options: options,
      });
    });
    return questions;
  }

  function sectionEditor(course, sectionId) {
    var section = (course.sections || []).filter(function (item) {
      return item.id === sectionId;
    })[0] || { id: sectionId, text: "", published: false };
    var block = el("div");
    var state = section.published ? "Опубликованы" : "Черновик";
    block.append(el("p", null, state));
    var editor = richEditor(section.text || "");
    var row = el("div", "row");
    var save = el("button", "button", "Сохранить");
    save.type = "button";
    save.addEventListener("click", function () {
      sendSection(course.id, section.id, editor.value(), section.published, save, "Сохраняю…", "save");
    });
    var toggle = el("button", "button", section.published ? "Снять с публикации" : "Опубликовать");
    toggle.type = "button";
    var sectionNext = !section.published;
    toggle.addEventListener("click", function () {
      sendSection(
        course.id,
        section.id,
        editor.value(),
        sectionNext,
        toggle,
        sectionNext ? "Публикую…" : "Снимаю с публикации…",
        "publish"
      );
    });
    row.append(save, toggle);
    block.append(editor.bar, editor.area, row);
    if (here(course.id, section.id)) block.append(feedbackNote());
    return block;
  }

  function richEditor(text) {
    var bar = el("div", "rich-bar");
    var area = el("div", "rich-text");
    area.contentEditable = "true";
    area.setAttribute("role", "textbox");
    if (window.LMS_RICH && window.LMS_RICH.looksRich(text)) {
      window.LMS_RICH.append(area, text);
    } else {
      area.classList.add("rich-plain");
      area.textContent = text || "";
    }
    function command(label, name, value) {
      var button = el("button", "button button-quiet", label);
      button.type = "button";
      button.addEventListener("mousedown", function (event) { event.preventDefault(); });
      button.addEventListener("click", function () {
        area.classList.remove("rich-plain");
        area.focus();
        document.execCommand(name, false, value || null);
      });
      bar.append(button);
    }
    command("Жирный", "bold");
    command("Курсив", "italic");
    command("Слева", "justifyLeft");
    command("По центру", "justifyCenter");
    command("Справа", "justifyRight");
    command("Абзац", "insertParagraph");
    var link = el("button", "button button-quiet", "Ссылка");
    link.type = "button";
    link.addEventListener("mousedown", function (event) { event.preventDefault(); });
    link.addEventListener("click", function () {
      var url = window.prompt("Адрес ссылки", "https://");
      if (!url || !/^(https?:|mailto:)/i.test(url)) return;
      area.classList.remove("rich-plain");
      area.focus();
      document.execCommand("createLink", false, url);
    });
    bar.append(link);
    return {
      bar: bar,
      area: area,
      value: function () {
        if (!area.querySelector("p, div, br, strong, em, b, i, a")) return area.innerText;
        return area.innerHTML;
      },
    };
  }

  function sendSection(courseId, sectionId, text, published, button, busyLabel, naming) {
    busy(button, busyLabel, { courseId: courseId, kind: sectionId }, function () {
      return api("/api/section", {
        courseId: courseId,
        sectionId: sectionId,
        text: text,
        published: published,
      }).then(function (result) {
        if (!result.ok) return "Не удалось сохранить раздел.";
        if (naming === "publish") {
          return published ? "Раздел опубликован." : "Раздел снят с публикации.";
        }
        return "Текст раздела сохранён.";
      });
    });
  }

  function removeButton(question, body, place) {
    var button = el("button", "button button-quiet", "Удалить");
    button.type = "button";
    button.addEventListener("click", function () {
      if (button.disabled) return;
      if (!window.confirm(question)) return;
      busy(button, "Удаляю…", place, function () {
        return api("/api/delete", body).then(function (result) {
          if (!result.ok) throw new Error("delete");
          return "Удалено.";
        });
      });
    });
    return button;
  }

  function uploadControl(course) {
    var label = el("label", "button file-button", "Открыть");
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".pdf,.pptx,application/pdf";
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      if (input.disabled) return;
      input.disabled = true;
      var wait = el("p", "message", "Готовим картинки слайдов. Это может занять минуту.");
      label.after(wait);
      var reader = new FileReader();
      var place = { courseId: course.id, kind: "presentations" };
      reader.onload = function () {
        var encoded = String(reader.result).split(",")[1];
        api("/api/upload", {
          courseId: course.id,
          filename: file.name,
          contentBase64: encoded,
        }).then(function (result) {
          input.disabled = false;
          if (result.ok) showFeedback("Слайды готовы.", place);
          else if (result.payload && result.payload.error === "render") {
            showFeedback("Не удалось нарисовать слайды. Закройте PowerPoint и загрузите файл ещё раз.", place);
          } else {
            showFeedback("Можно загрузить только PDF или PowerPoint.", place);
          }
        }, function () {
          input.disabled = false;
          showFeedback("Не удалось сохранить.", place);
        });
      };
      reader.readAsDataURL(file);
    });
    label.append(input);
    return label;
  }

  api("/api/me").then(function (result) {
    if (result.ok && result.payload.signedIn) showCourses();
    else showLogin();
  }).catch(function () {
    showLogin("Сервер входа не запущен.");
  });
})();
