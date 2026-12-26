// Проверка слов: картинка и четыре слова с озвучкой. Открывается кнопкой из бота и из кабинета на сайте.
// Все вопросы приходят сразу, поэтому между ними ждать не нужно; ответы уходят в конце.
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

function play(parts) {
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

async function start() {
  screen();
  if (!inTelegram && !token) return message("Откройте эту страницу кнопкой из бота или сначала войдите в кабинет.");
  let data;
  try { data = await call({ do: "start", mode }); }
  catch { return offline(start); }
  if (!data.ok) return message(data.error === "login" ? "Войдите в кабинет ещё раз." : data.error);
  if (data.empty) {
    return message(data.mode === "repeat" ? "Повторять пока нечего." : "Проверять пока нечего. Отсканируйте QR из игры.");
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
    const picture = item.question.picture ? make("img", "quiz-picture") : make("p", "big", item.question.ru);
    if (item.question.picture) {
      picture.src = "pictures/" + encodeURIComponent(item.question.picture) + ".png";
      picture.alt = "Картинка: что это по-арабски?";
      picture.onerror = () => picture.replaceWith(make("p", "big", item.question.ru));
    }

    const confirm = action("✅ Это оно", "gold wide", () => {
      const right = picked === view.correct;
      answers[item.n][item.second ? "again" : "first"] = picked;
      cards.forEach((card, k) => {
        card.onclick = () => play(view.options[k].parts); // после ответа карточки только звучат
        if (k === view.correct) card.classList.add("right");
        else if (k === picked) card.classList.add("wrong");
      });
      if (!right && !item.second && !item.question.once) queue.push({ ...item, second: true });
      const answer = make("p", "big", (right ? "✅ Верно! " : "Почти! ") + item.question.ru);
      confirm.replaceWith(answer, action("Дальше →", "main wide", next));
      if (!right) play(view.options[view.correct].parts);
    });
    confirm.disabled = true;

    const cards = view.options.map((option, k) => {
      const card = action("", "answer", () => {
        picked = k;
        cards.forEach((other) => other.classList.toggle("picked", other === card));
        confirm.disabled = false;
        play(option.parts);
      });
      const word = make("span", "ar", option.ar);
      word.dir = "rtl";
      card.append(word, make("span", "sound", "🔊"));
      return card;
    });
    const grid = make("div", "answers");
    grid.append(...cards);
    screen(make("p", "step", title), picture, make("p", "hint", "Нажимай на слова и слушай. Выбери верное."), grid, confirm);
  }

  async function finish() {
    screen();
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
  ];
  if (result.trial) {
    items.push(make("p", "", "Это была бесплатная проверка. Полный доступ за " + result.price + " открывается в боте или в кабинете."));
  } else if (result.left && mode === "test") {
    items.push(make("p", "", "Осталось проверить: " + result.left + ". Передохни и продолжай."), row(action("Продолжить", "main", start)));
  } else if (result.code) {
    const copy = action("📋 Скопировать код", "main", () => navigator.clipboard.writeText(result.code)
      .then(() => { copy.textContent = "Скопировано ✓"; }, () => { copy.textContent = "Выделите код и скопируйте вручную"; }));
    items.push(make("p", "", "Код для игры: книжка настроек → Прогресс → Ввести код."), make("pre", "code", result.code), row(copy));
  }
  screen(...items, row(leaveButton()));
}

if (tg) { tg.ready(); tg.expand(); }
start();
