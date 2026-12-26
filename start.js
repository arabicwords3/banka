// «Слушай и находи»: самые первые уроки, читать не нужно. Всё лежит на сайте, поэтому ждать нечего.
// Урок: сначала знакомство с четырьмя словами, потом «услышал — нажми на картинку».
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const box = document.getElementById("start");
const DONE = "arwords-starter"; // номера пройденных уроков, только в этом браузере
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
const screen = (...items) => {
  box.replaceChildren(...items);
  window.scrollTo(0, 0);
};
const picture = (word, className) => {
  const img = make("img", className);
  img.src = "pictures/" + encodeURIComponent(word.picture) + ".png";
  img.alt = word.ru;
  return img;
};
const shuffled = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

function play(parts) {
  let next = 0;
  player.onended = () => {
    if (next >= parts.length) return;
    player.src = "sounds/" + encodeURIComponent(parts[next++]) + ".ogg";
    player.play().catch(() => {}); // без касания браузер не даст играть: есть кнопка 🔊
  };
  player.onended();
}

const done = () => {
  try { return JSON.parse(localStorage.getItem(DONE)) || []; } catch { return []; }
};

function menu() {
  const passed = done();
  const grid = make("div", "answers");
  STARTER.forEach((words, n) => {
    const tile = action("", "answer", () => meet(n, 0));
    tile.setAttribute("aria-label", "Урок " + (n + 1));
    tile.append(picture(words[0], "tile-picture"), make("span", "", (passed.includes(n) ? "⭐ " : "") + (n + 1)));
    grid.append(tile);
  });
  screen(make("p", "big", "🐣 Слушай и находи"), grid,
    action(inTelegram ? "Вернуться в бота" : "← На главную", "wide", () => (inTelegram ? tg.close() : location.assign("./"))));
}

function meet(n, i) {
  const word = STARTER[n][i];
  const arabic = make("p", "ar huge", word.ar);
  arabic.dir = "rtl";
  screen(
    make("p", "step", (i + 1) + " из " + STARTER[n].length),
    picture(word, "quiz-picture"), arabic, make("p", "hint", word.ru),
    action("🔊", "gold wide huge", () => play(word.parts)),
    action("Дальше →", "main wide", () => (i + 1 < STARTER[n].length ? meet(n, i + 1) : find(n))),
  );
  play(word.parts);
}

function find(n) {
  const words = STARTER[n];
  const queue = shuffled(words);
  const total = queue.length;
  let asked = 0;

  function next() {
    const word = queue.shift();
    if (!word) return finish(n);
    const count = ++asked <= 2 ? 2 : 4; // начинаем с выбора из двух
    const others = shuffled(words.filter((other) => other !== word)).slice(0, count - 1);
    let missed = false, solved = false;
    const grid = make("div", "answers");
    const praise = make("p", "big", " ");
    for (const option of shuffled([word, ...others])) {
      const card = action("", "answer", () => {
        if (solved) return;
        if (option !== word) {
          card.classList.add("wrong");
          card.disabled = true;
          praise.textContent = "Послушай ещё раз 👂";
          // слово с ошибкой спросим ещё раз в конце
          if (!missed) queue.push(word);
          missed = true;
          return play(word.parts);
        }
        solved = true;
        card.classList.add("right");
        praise.textContent = "⭐ " + word.ru;
        play(word.parts);
        setTimeout(next, 1400);
      });
      card.append(picture(option, "card-picture"));
      grid.append(card);
    }
    screen(make("p", "step", "Найди, что услышишь " + Math.min(asked, total) + "/" + total),
      action("🔊", "gold wide huge", () => play(word.parts)), grid, praise);
    play(word.parts);
  }

  next();
}

function finish(n) {
  const passed = done();
  if (!passed.includes(n)) localStorage.setItem(DONE, JSON.stringify([...passed, n]));
  screen(make("p", "big huge", "⭐⭐⭐"), make("p", "big", "Молодец!"),
    ...(n + 1 < STARTER.length ? [action("Следующий урок →", "main wide", () => meet(n + 1, 0))] : []),
    action("Все уроки", "wide", menu));
}

if (tg) { tg.ready(); tg.expand(); }
menu();
