// Проверка слов, повторение и итоговая проверка курса. Открывается из бота, из кабинета и из уроков.
// В итоговой четыре вида заданий: картинка, чтение, слух и сборка слова из букв.
// Все вопросы приходят сразу, поэтому между ними ждать не нужно; ответы уходят в конце.
// Без входа повторяются слова уроков, пройденных на этом устройстве (из lessons.js).
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const token = localStorage.getItem("arwords-token");
const wanted = new URLSearchParams(location.search).get("mode");
const mode = wanted === "repeat" || wanted === "final" ? wanted : "test";
const box = document.getElementById("quiz");
const player = new Audio();

const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};
const action = (text, className, work) => {
  const el = make("button", "btn " + className, text);
  el.type = "button";
  el.onclick = work;
  return el;
};
const row = (...items) => {
  const el = make("div", "row");
  el.append(...items.filter(Boolean));
  return el;
};
let screens = 0;
const screen = (...items) => {
  screens++;
  const card = document.createElement("div"), frame = document.createElement("div");
  card.className = "quiz-screen";
  card.append(...items.filter(Boolean));
  frame.append(card);
  box.replaceChildren(frame);
  window.scrollTo(0, 0);
  window.FIT?.watch(card);
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let release; // прерванный звук тоже считается законченным
// вернёт обещание, которое выполнится, когда всё отзвучит
function play(parts, text) {
  release?.();
  const over = new Promise((done) => { release = done; });
  const end = release;
  // при проверке на своём компьютере есть временные громкие записи
  const spare = !parts.length && window.TEMP_VOICE?.[text];
  if (spare) {
    player.onended = player.onerror = end;
    player.src = spare;
    player.play().catch(end);
    return over;
  }
  // записи нет: читает арабский голос самого устройства, если он есть
  if (!parts.length) {
    const voice = window.speechSynthesis?.getVoices().find((one) => one.lang.startsWith("ar"));
    if (!voice) { end(); return over; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.onend = utterance.onerror = end;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    return over;
  }
  let next = 0;
  player.onerror = end;
  player.onended = () => {
    if (next >= parts.length) return end();
    const part = parts[next++];
    player.src = "sounds/" + encodeURIComponent(part) + (part.startsWith("u") ? ".mp3" : ".ogg");
    player.play().catch(end);
  };
  player.onended();
  return over;
}

async function call(quiz) {
  document.body.classList.add("busy");
  try {
    const body = inTelegram ? { initData: tg.initData, quiz } : { web: "quiz", token, quiz };
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
        const result = await response.json();
        if (!result.busy || attempt >= 3) return result;
      } catch (error) {
        if (quiz.do !== "start" || attempt >= 3) throw error;
      }
      await new Promise((done) => setTimeout(done, 2500));
    }
  } finally {
    document.body.classList.remove("busy");
  }
}

const leave = () => (inTelegram ? tg.close() : location.assign("app.html"));
const leaveButton = (className = "") => action(inTelegram ? "Вернуться в бота" : "На главный экран", className, leave);
const message = (text, ...buttons) => screen(make("p", "big", text), row(...buttons, leaveButton()));
const offline = (again) => message("Нет связи. Проверьте интернет.", action("Попробовать ещё раз", "main", again));

const shuffled = (list) => {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
const link = (text, href) => {
  const el = make("a", "btn main", text);
  el.href = href;
  return el;
};
const lessonLink = () => link("📚 К урокам", "lessons.html");
const arabic = (tag, className, text) => {
  const el = make(tag, className, text);
  el.lang = "ar";
  el.dir = "rtl";
  return el;
};

// вопросы из уроков, пройденных на этом устройстве
function localQuiz() {
  let done = [];
  try { done = JSON.parse(localStorage.getItem("arwords-done") || "[]"); } catch { /* отметки не обязательны */ }
  const words = [], seen = new Set();
  for (const number of done) {
    for (const item of window.LESSONS?.cards[number - 1]?.words ?? []) {
      if (!seen.has(item.ar)) { seen.add(item.ar); words.push(item); }
    }
  }
  if (words.length < 2) return null;
  const view = (item) => {
    const others = shuffled(words.filter((other) => other !== item && other.ru !== item.ru)).slice(0, 3);
    const options = shuffled([item, ...others]);
    return { options: options.map((one) => ({ ar: one.ar, parts: one.sound || [] })), correct: options.indexOf(item) };
  };
  const questions = shuffled(words).slice(0, 10).map((item) =>
    ({ picture: item.img, emoji: item.emoji, ru: item.ru, once: false, ...view(item), again: view(item) }));
  return { ok: true, local: true, mode: "repeat", questions };
}

async function start() {
  screen();
  const local = mode === "repeat" ? localQuiz : () => null;
  if (!inTelegram && !token) {
    const own = local();
    if (own) return run(own);
    return mode === "repeat"
      ? message("Сначала пройдите урок: потом его слова появятся здесь.", lessonLink())
      : message("Откройте эту страницу кнопкой из бота или сначала войдите.");
  }
  let data;
  try { data = await call({ do: "start", mode }); }
  catch { return offline(start); }
  if (data.error === "locked") return message("🔒 Итоговая проверка входит в полный доступ.", link("💳 Открыть все уроки", "app.html?do=offer"));
  if (!data.ok || data.empty) {
    const own = local(); // в кабинете ещё пусто, а на этом устройстве уроки уже пройдены
    if (own) return run({ ...own, signed: data.ok });
    if (!data.ok) return message(data.error === "login" ? "Войдите ещё раз на вкладке «Я»." : data.error);
    return data.mode === "repeat"
      ? message("Повторять пока нечего. Пройдите урок.", lessonLink())
      : message("Проверять пока нечего. Отсканируйте QR из игры.");
  }
  run(data);
}

function run(data) {
  const queue = data.questions.map((question, n) => ({ question, n, second: false }));
  const answers = data.questions.map(() => ({}));
  let shown = 0;

  const final = data.mode === "final";

  // после ответа следующий вопрос открывается сам; после ошибки дольше виден правильный ответ
  async function advance(sound, right) {
    const here = screens;
    await Promise.all([Promise.race([sound, wait(6000)]), wait(right ? 1200 : 2800)]);
    if (here === screens) next();
  }

  // задание «собери слово»: буквы (или слова фразы) нажимаются по порядку, справа налево
  function build(question, n, title) {
    const picked = [];
    const line = arabic("div", "ar huge", "…");
    const tray = arabic("div", "tiles");
    const check = action("✅ Это оно", "gold wide", () => done(picked.map((k) => question.tokens[k]).join(" ")));
    const update = () => {
      line.textContent = picked.map((k) => question.tokens[k]).join(question.phrase ? " " : "") || "…";
      check.disabled = picked.length !== question.tokens.length;
    };
    const tiles = question.tokens.map((token, k) => {
      const tile = action(token, "tile ar", () => {
        picked.push(k);
        tile.disabled = true;
        tile.classList.add("used");
        update();
      });
      return tile;
    });
    tray.append(...tiles);
    const erase = action("⌫ Стереть", "small", () => {
      picked.length = 0;
      for (const tile of tiles) { tile.disabled = false; tile.classList.remove("used"); }
      update();
    });
    const skip = action("Не знаю", "small", () => done(null));
    const buttons = row(erase, skip);

    function done(value) {
      answers[n].first = value;
      const right = value === question.answer;
      line.textContent = question.ar;
      tray.remove();
      buttons.remove();
      check.replaceWith(make("p", "big", right ? "✅ Верно!" : "Почти! Вот правильный ответ."));
      advance(play(question.parts, question.ar), right);
    }

    const picture = question.picture ? make("img", "quiz-picture") : question.emoji ? make("div", "emoji-big", question.emoji) : null;
    if (question.picture) {
      picture.src = "pictures/" + encodeURIComponent(question.picture) + ".png";
      picture.alt = "";
    }
    screen(make("p", "step", title), picture, make("p", "picture-name", question.ru),
      make("p", "hint", question.phrase ? "Расставь слова по порядку, начинай справа." : "Собери слово по буквам, начинай справа."),
      line, tray, buttons, check);
    update();
  }

  function next() {
    const item = queue.shift();
    if (!item) return finish();
    const view = item.second ? item.question.again : item.question;
    const type = item.question.type || "look";
    let picked = null;

    const title = item.second ? "Ещё раз это слово" : (final ? "Итоговая проверка: " : "") + ++shown + " из " + data.questions.length;
    if (type === "build") return build(item.question, item.n, title);
    const emoji = !item.question.picture && item.question.emoji;
    const picture = item.question.picture ? make("img", "quiz-picture") : emoji ? make("div", "emoji-big", emoji) : make("p", "big", item.question.ru);
    if (item.question.picture) {
      picture.src = "pictures/" + encodeURIComponent(item.question.picture) + ".png";
      picture.alt = "Картинка: что это по-арабски?";
      picture.onerror = () => { picture.replaceWith(make("p", "big", item.question.ru)); name?.remove(); };
    }
    // русское название под картинкой
    const name = item.question.picture || emoji ? make("p", "picture-name", item.question.ru) : null;

    // варианты по-арабски звучат при нажатии, варианты по-русски (чтение и слух) — без звука
    const sound = (option) => option.ar && play(option.parts, option.ar);
    function done() {
      const right = picked === view.correct;
      answers[item.n][item.second ? "again" : "first"] = picked;
      cards.forEach((card, k) => {
        card.onclick = () => sound(view.options[k]); // после ответа карточки только звучат
        if (k === view.correct) card.classList.add("right");
        else if (k === picked) card.classList.add("wrong");
      });
      if (!right && !item.second && !item.question.once) queue.push({ ...item, second: true });
      const answer = make("p", "big", right ? "✅ Верно!" : "Почти! Вот правильное слово.");
      confirm.replaceWith(answer);
      skip?.remove();
      if (type === "listen") answer.after(arabic("p", "ar huge", item.question.ar));
      // звучит верное слово; в «чтении» варианты русские, поэтому звучит само слово из вопроса
      const word = view.options[view.correct].ar ? view.options[view.correct] : item.question;
      advance(play(word.parts || [], word.ar), right);
    }
    const confirm = action("✅ Это оно", "gold wide", done);
    confirm.disabled = true;
    const skip = final ? row(action("Не знаю", "small", done)) : null;

    const cards = view.options.map((option, k) => {
      const card = action("", "answer", () => {
        picked = k;
        cards.forEach((other) => other.classList.toggle("picked", other === card));
        confirm.disabled = false;
        sound(option);
      });
      if (option.ar) card.append(arabic("span", "ar", option.ar), make("span", "sound", "🔊"));
      else card.append(make("span", "meaning-option", option.ru));
      return card;
    });
    const grid = make("div", "answers");
    grid.append(...cards);

    const listen = () => play(item.question.parts, item.question.ar);
    const prompt = type === "read" ? [arabic("p", "ar huge", item.question.ar), make("p", "hint", "Прочитай. Что это значит?")]
      : type === "listen" ? [row(action("🔊 Послушать ещё раз", "gold", listen)), make("p", "hint", "Что ты слышишь?")]
        : [picture, name, make("p", "hint", "Нажимай на слова и слушай. Выбери верное.")];
    screen(make("p", "step", title), ...prompt, grid, confirm, skip);
    if (type === "listen") listen();
  }

  async function finish() {
    screen();
    if (data.local) {
      const score = answers.filter((answer, n) => answer.first === data.questions[n].correct).length;
      return screen(
        make("p", "big", "🎉 Верно " + score + " из " + data.questions.length),
        data.signed ? null : make("p", "", "Чтобы слова повторялись по расписанию и не забывались, войдите на вкладке «Я»."),
        row(action("↻ Ещё раз", "main", start), lessonLink()),
      );
    }
    let result;
    try { result = await call({ do: "finish", id: data.id, answers }); }
    catch { return offline(finish); }
    if (!result.ok) return message(result.error, action("Начать заново", "main", start));
    results(result);
  }

  next();
}

function results(result) {
  if (result.final) {
    const passed = Boolean(result.certificate);
    return screen(
      make("p", "big", passed ? "🎓 Поздравляем! Курс пройден." : "Почти получилось!"),
      make("p", "", "Верно " + result.right + " из " + result.total + (passed ? "." : ". Для сертификата нужно " + result.need + ".")),
      passed ? row(link("🎓 Открыть сертификат", result.certificate.replace(/^.*\//, "")))
        : row(action("↻ Ещё раз", "main", start), link("🔁 Повторить слова", "quiz.html?mode=repeat")),
      row(leaveButton()),
    );
  }
  const items = [
    make("p", "big", "🎉 Верно " + result.right + " из " + result.total + (result.saved ? ", со второй попытки ещё " + result.saved : "")),
    result.wrong.length ? make("p", "", "Эти слова ещё встретятся в игре: " + result.wrong.join(", ") + ".") : null,
    result.tomorrow?.length ? make("p", "", "Эти слова спрошу ещё раз завтра: " + result.tomorrow.join(", ") + ".") : null,
  ];
  if (result.trial) {
    items.push(make("p", "", "Это была бесплатная проверка. Полный доступ за " + result.price + " открывается на вкладке «Я»."));
  } else if (result.left && mode === "test") {
    items.push(make("p", "", "Осталось проверить: " + result.left + ". Передохни и продолжай."), row(action("Продолжить", "main", start)));
  } else if (result.repeat && !result.code) {
    items.push(row(action("↻ Повторить ещё", "main", start)));
  } else if (result.code) {
    const copy = action("📋 Скопировать код", "main", () => navigator.clipboard.writeText(result.code)
      .then(() => { copy.textContent = "Скопировано ✓"; }, () => { copy.textContent = "Выделите код и скопируйте вручную"; }));
    items.push(make("p", "", "Код для игры: книжка настроек → Прогресс → Ввести код."), make("pre", "code", result.code), row(copy));
  }
  screen(...items, row(leaveButton()));
}

if (tg) { tg.ready(); tg.expand(); }
start();
