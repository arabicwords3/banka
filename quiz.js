// Проверка слов и повторение: картинка и четыре слова с озвучкой. Открывается из бота, из кабинета и из уроков.
// Все вопросы приходят сразу, поэтому между ними ждать не нужно; ответы уходят в конце.
// Без входа повторяются слова уроков, пройденных на этом устройстве (из lessons.js).
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const token = localStorage.getItem("arwords-token");
const mode = new URLSearchParams(location.search).get("mode") === "repeat" ? "repeat" : "test";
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
const screen = (...items) => {
  box.replaceChildren(...items.filter(Boolean));
  window.scrollTo(0, 0);
};

function play(parts, text) {
  // при проверке на своём компьютере есть временные громкие записи
  const spare = !parts.length && window.TEMP_VOICE?.[text];
  if (spare) {
    player.onended = null;
    player.src = spare;
    return player.play().catch(() => {});
  }
  // записи нет: читает арабский голос самого устройства, если он есть
  if (!parts.length) {
    const voice = window.speechSynthesis?.getVoices().find((one) => one.lang.startsWith("ar"));
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    speechSynthesis.cancel();
    return speechSynthesis.speak(utterance);
  }
  let next = 0;
  player.onended = () => {
    if (next >= parts.length) return;
    const part = parts[next++];
    player.src = "sounds/" + encodeURIComponent(part) + (part.startsWith("u") ? ".mp3" : ".ogg");
    player.play().catch(() => {});
  };
  player.onended();
}

async function call(quiz) {
  document.body.classList.add("busy");
  try {
    const body = inTelegram ? { initData: tg.initData, quiz } : { web: "quiz", token, quiz };
    const response = await fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
    return await response.json();
  } finally {
    document.body.classList.remove("busy");
  }
}

const leave = () => (inTelegram ? tg.close() : location.assign("app.html"));
const leaveButton = (className = "") => action(inTelegram ? "Вернуться в бота" : "В кабинет", className, leave);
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
const lessonLink = () => {
  const el = make("a", "btn main", "📚 К урокам");
  el.href = "lessons.html";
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
      : message("Откройте эту страницу кнопкой из бота или сначала войдите в кабинет.");
  }
  let data;
  try { data = await call({ do: "start", mode }); }
  catch { return offline(start); }
  if (!data.ok || data.empty) {
    const own = local(); // в кабинете ещё пусто, а на этом устройстве уроки уже пройдены
    if (own) return run({ ...own, signed: data.ok });
    if (!data.ok) return message(data.error === "login" ? "Войдите в кабинет ещё раз." : data.error);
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

  function next() {
    const item = queue.shift();
    if (!item) return finish();
    const view = item.second ? item.question.again : item.question;
    let picked = null;

    const title = item.second ? "Ещё раз это слово" : ++shown + " из " + data.questions.length;
    const emoji = !item.question.picture && item.question.emoji;
    const picture = item.question.picture ? make("img", "quiz-picture") : emoji ? make("div", "emoji-big", emoji) : make("p", "big", item.question.ru);
    if (item.question.picture) {
      picture.src = "pictures/" + encodeURIComponent(item.question.picture) + ".png";
      picture.alt = "Картинка: что это по-арабски?";
      picture.onerror = () => { picture.replaceWith(make("p", "big", item.question.ru)); name?.remove(); };
    }
    // русское название под картинкой
    const name = item.question.picture || emoji ? make("p", "picture-name", item.question.ru) : null;

    const confirm = action("✅ Это оно", "gold wide", () => {
      const right = picked === view.correct;
      answers[item.n][item.second ? "again" : "first"] = picked;
      cards.forEach((card, k) => {
        card.onclick = () => play(view.options[k].parts, view.options[k].ar); // после ответа карточки только звучат
        if (k === view.correct) card.classList.add("right");
        else if (k === picked) card.classList.add("wrong");
      });
      if (!right && !item.second && !item.question.once) queue.push({ ...item, second: true });
      const answer = make("p", "big", right ? "✅ Верно!" : "Почти! Вот правильное слово.");
      confirm.replaceWith(answer, action("Дальше →", "main wide", next));
      if (!right) play(view.options[view.correct].parts, view.options[view.correct].ar);
    });
    confirm.disabled = true;

    const cards = view.options.map((option, k) => {
      const card = action("", "answer", () => {
        picked = k;
        cards.forEach((other) => other.classList.toggle("picked", other === card));
        confirm.disabled = false;
        play(option.parts, option.ar);
      });
      const word = make("span", "ar", option.ar);
      word.dir = "rtl";
      card.append(word, make("span", "sound", "🔊"));
      return card;
    });
    const grid = make("div", "answers");
    grid.append(...cards);
    screen(make("p", "step", title), picture, name, make("p", "hint", "Нажимай на слова и слушай. Выбери верное."), grid, confirm);
  }

  async function finish() {
    screen();
    if (data.local) {
      const score = answers.filter((answer, n) => answer.first === data.questions[n].correct).length;
      return screen(
        make("p", "big", "🎉 Верно " + score + " из " + data.questions.length),
        data.signed ? null : make("p", "", "Чтобы слова повторялись по расписанию и не забывались, войдите в кабинет."),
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
  const items = [
    make("p", "big", "🎉 Верно " + result.right + " из " + result.total + (result.saved ? ", со второй попытки ещё " + result.saved : "")),
    result.wrong.length ? make("p", "", "Эти слова ещё встретятся в игре: " + result.wrong.join(", ") + ".") : null,
    result.tomorrow?.length ? make("p", "", "Эти слова спрошу ещё раз завтра: " + result.tomorrow.join(", ") + ".") : null,
  ];
  if (result.trial) {
    items.push(make("p", "", "Это была бесплатная проверка. Полный доступ за " + result.price + " открывается в боте или в кабинете."));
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
