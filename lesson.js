// Урок для детей: по одной крупной картинке на экран. Арабское печатается справа налево, буква за буквой.
// Первые уроки лежат в lessons.js, остальные приходят с сервера после входа.
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const token = localStorage.getItem("arwords-token");
const number = Math.floor(Number(new URLSearchParams(location.search).get("n")) || 1);
const n = number - 1; // в данных уроки считаются с нуля
const level = n - window.LESSONS.spans[7][0]; // номер внутри курса чтения
const box = document.getElementById("lesson");
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
const link = (text, className, href) => {
  const el = make("a", "btn " + className, text);
  el.href = href;
  return el;
};
const row = (...items) => {
  const el = make("div", "row center-row");
  el.append(...items.filter(Boolean));
  return el;
};
const shuffled = (list) => {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
// буква вместе со своими значками
const clusters = (text) => text.match(/[^\u064B-\u0652\u0670][\u064B-\u0652\u0670]*/g) || [];

// ---------- звук ----------
const player = new Audio();
let ticks, turn = 0; // новый звук обрывает прошлую цепочку
const voiceFor = (lang) => window.speechSynthesis?.getVoices().find((voice) => voice.lang.startsWith(lang));
// русская фраза с арабским словом внутри читается русским голосом
const isArabic = (text) => /[\u0600-\u06FF]/.test(text) && !/[а-яё]/i.test(text);
voiceFor("ar"); // список голосов загружается не сразу

// щелчок печатающей машинки: «чик»
function tick() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  ticks = ticks || new Context();
  const now = ticks.currentTime, tone = ticks.createOscillator(), volume = ticks.createGain();
  tone.type = "square";
  tone.frequency.value = 900 + Math.random() * 500;
  volume.gain.setValueAtTime(0.05, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  tone.connect(volume).connect(ticks.destination);
  tone.start(now);
  tone.stop(now + 0.05);
}

// при проверке на своём компьютере здесь лежат временные громкие записи (на сайте этого нет)
const spare = (item) => (!item.sound && window.TEMP_VOICE?.[item.ar]) || "";
const canSay = (item) => Boolean(item.sound || spare(item) || voiceFor(isArabic(item.ar) ? "ar" : "ru"));

let release; // оборванный звук тоже должен «закончиться», иначе цепочка повиснет
const playFile = (url) => new Promise((done) => {
  release = done;
  player.onended = done;
  player.onerror = done;
  player.src = url;
  player.play().catch(done);
});

// голос самого устройства, если записи нет
const speak = (text) => new Promise((done) => {
  const voice = voiceFor(isArabic(text) ? "ar" : "ru");
  if (!voice) return done();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = isArabic(text) ? 0.7 : 0.95;
  utterance.onend = utterance.onerror = done;
  speechSynthesis.speak(utterance);
});

function hush() {
  turn++;
  player.pause();
  release?.();
  window.speechSynthesis?.cancel();
}

// сказать по очереди; started(i) подсвечивает то, что звучит. Вернёт false, если перебили
async function sayAll(list, started) {
  hush();
  const mine = turn;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const files = spare(item) ? [spare(item)]
      : (item.sound || []).map((part) => "sounds/" + encodeURIComponent(part) + (part.startsWith("u") ? ".mp3" : ".ogg"));
    started?.(i);
    if (!files.length) await speak(item.ar);
    for (const file of files) {
      if (mine !== turn) return false;
      await playFile(file);
    }
    if (mine !== turn) return false;
  }
  return true;
}
const say = (item) => sayAll([item]);
const tell = (item) => item && say(item); // в старых данных какой-то фразы может не быть
const speaker = (item, text = "🔊 Послушать") => (canSay(item) ? action(text, "gold", () => say(item)) : null);

// ---------- печать ----------
let screenNumber = 0; // чтобы печать прошлого экрана не продолжалась на новом
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function type(target, text, speed = 420) {
  const screen = screenNumber;
  target.textContent = "";
  if (calm) { target.textContent = text; return true; }
  const parts = clusters(text);
  for (let i = 0; i < parts.length; i++) {
    await wait(i ? speed : 250);
    if (screen !== screenNumber) return false;
    target.textContent = parts.slice(0, i + 1).join("");
    if (parts[i] !== " ") tick();
  }
  return true;
}

// доска, на которой печатают: курсор идёт в ту же сторону, что и письмо
function board(className, arabic = true) {
  const el = make("div", "board " + className);
  el.dir = arabic ? "rtl" : "ltr";
  if (arabic) el.lang = "ar";
  const typed = make("span");
  el.append(typed, make("span", "caret"));
  return { el, typed };
}
// буква с касрой или с «хвостом» не должна вылезать за доску: ставим рисунок букв по центру.
// У одной буквы считаем сразу а, и, у, чтобы при смене гласной она не прыгала.
function center(written, text) {
  document.fonts?.ready.then(() => {
    const span = written.typed;
    if (!span.isConnected || text.includes(" ")) return;
    const bare = text.replace(/[\u064B-\u0652]/g, "");
    const variants = bare.length === 1 ? [text, bare + "\u064E", bare + "\u0650", bare + "\u064F"] : [text];
    const shown = [...span.childNodes], mark = document.createElement("i");
    mark.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    span.replaceChildren(text, mark);
    const zoom = window.FIT?.scale() || 1, rect = written.el.getBoundingClientRect();
    const box = { height: rect.height / zoom }, base = (mark.getBoundingClientRect().top - rect.top) / zoom;
    span.replaceChildren(...shown);
    if (box.height > parseFloat(getComputedStyle(written.el).lineHeight) * 1.6) return; // слово в две строки не двигаем
    const style = getComputedStyle(span), context = document.createElement("canvas").getContext("2d");
    context.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    context.direction = "rtl";
    let top = Infinity, low = Infinity;
    for (const one of variants) {
      const size = context.measureText(one);
      top = Math.min(top, base - size.actualBoundingBoxAscent);
      low = Math.min(low, box.height - base - size.actualBoundingBoxDescent);
    }
    span.style.position = "relative";
    span.style.top = (low - top) / 2 + "px";
  });
}
const arrow = (arabic) => make("div", "arrow " + (arabic ? "to-left" : "to-right"), arabic ? "⬅️ пишем справа налево" : "пишем слева направо ➡️");

// ---------- экраны ----------
let lesson, slides = [], current = 0, stars = 0, asked = 0;
// вид предыдущего задания: в серии одинаковых «что сделать» звучит только в первом
let series = "";

function screen(...items) {
  screenNumber++;
  series = ""; // любой другой экран прерывает серию; задание ставит свой вид после отрисовки
  hush();
  const bar = make("div", "lesson-bar");
  if (current > 0) for (let i = 1; i < slides.length; i++) bar.append(make("i", i <= current ? "on" : ""));
  const card = make("div", "lesson-screen");
  card.append(...items.filter(Boolean));
  const frame = make("div", "fit");
  frame.append(card);
  box.replaceChildren(bar, frame);
  window.scrollTo(0, 0);
  window.FIT?.watch(card);
}
const forward = (text = "Дальше ➜") => action(text, "main big-button", () => { current++; slides[current](); });
const backward = () => (current > 1 ? action("← Назад", "small", () => { current--; slides[current](); }) : null);
const foot = (next) => row(backward(), next);
// после верного ответа следующая карточка открывается сама, когда ответ отзвучит
async function advance(sound) {
  const here = screenNumber;
  await Promise.all([Promise.race([sound, wait(6000)]), wait(1200)]);
  if (here === screenNumber) { current++; slides[current](); }
}

function cover() {
  const hello = make("img", "mascot");
  hello.src = "pictures/entity_" + ["cat", "bee", "fox", "panda", "frog", "camel", "wolf", "turtle"][n % 8] + ".png";
  hello.alt = "";
  screen(
    make("div", "lesson-word", "УРОК"),
    make("div", "lesson-number", String(number)),
    mixed("p", "lesson-title", lesson.title),
    window.LESSONS.trial?.includes(number) ? make("p", "hint", "Этот урок бесплатный") : null,
    hello,
    row(forward("▶ Начать")),
  );
}

// первый урок: чем письмо отличается от русского
const directions = (step) => () => {
  const russian = board("ru", false), arabic = board("word");
  const next = forward();
  screen(
    make("h2", "", "Смотри, как пишут!"),
    make("p", "big", "По-русски — вот так:"), arrow(false), russian.el,
    make("p", "big", "А по-арабски — наоборот:"), arrow(true), arabic.el,
    row(action("↻ Ещё раз", "", () => slides[current]())),
    foot(next),
  );
  const here = screenNumber, [first, second] = step.say || [];
  Promise.all([tell(first), type(russian.typed, "мама")]).then(async () => {
    await wait(500);
    if (here !== screenNumber) return;
    tell(second);
    type(arabic.typed, "مَامَا", 600);
  });
};

// карточки появляются по одной, вместе со своей фразой; pairs: [фраза, карточка или null]
function unfold(pairs, cards, whole = true) {
  sayAll(pairs.map(([item]) => item), (i) => {
    const card = pairs[i][1];
    card?.classList.remove("later");
    for (const other of cards) other.classList.toggle("on", other === card);
  }).then((done) => {
    if (done || whole) for (const card of cards) card.classList.remove("later");
    if (done) for (const card of cards) card.classList.remove("on");
  });
}
const hidden = calm ? "" : " later";

const letterSlide = (entry) => () => {
  const big = board("giant");
  const forms = entry.forms || [];
  const shelf = make("div", "forms");
  const tiles = forms.map((form) => {
    const tile = make("div", "form" + hidden);
    const sign = make("div", "ar form-sign", form.ar);
    sign.lang = "ar";
    tile.append(sign, make("div", "", form.label));
    tile.onclick = () => unfold(form.say.map((item) => [item, tile]), tiles, false);
    return tile;
  });
  const story = () => unfold([
    ...(entry.intro ? [[entry.intro, null]] : []),
    ...forms.flatMap((form, i) => form.say.map((item) => [item, tiles[i]])),
    ...(entry.after ? [[entry.after, null]] : []),
  ], tiles);
  shelf.dir = "rtl";
  shelf.append(...tiles);
  // название буквы: запись, а пока её нет — арабский голос этого устройства
  const spoken = { ar: entry.name, sound: entry.audio };
  const hear = make("div", "row center-row letter-name");
  if (entry.name) {
    const name = make("span", "ar", entry.name);
    name.lang = "ar";
    const note = make("span", "hint");
    hear.append(action("🔊 Послушать букву", "gold", () => {
      if (canSay(spoken)) return say(spoken);
      note.textContent = "Записи этой буквы ещё нет.";
    }), name, note);
  }
  screen(
    make("h2", "", "Вспоминаем букву"),
    big.el,
    make("p", "big", "Читается «" + entry.sound + "»"),
    hear,
    shelf,
    entry.joins ? null : make("p", "", "Эта буква не держится за следующую."),
    row(action("🔊 Всё по очереди", "gold", story)),
    foot(forward()),
  );
  story();
  center(big, entry.letter);
  type(big.typed, entry.letter);
};

// арабские куски внутри русской строки — крупнее, чтобы значки читались
function mixed(tag, className, text) {
  const el = make(tag, className);
  text.split(/([\u0600-\u06FF]+(?: +[\u0600-\u06FF]+)*)/).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 0) return el.append(part);
    const many = part.split(/ +/);
    const arabic = make("span", many.length > 4 && many.every((one) => one.length <= 2) ? "inline-ar letters" : "inline-ar", part);
    arabic.lang = "ar";
    arabic.dir = "rtl";
    el.append(arabic);
  });
  return el;
}

// значки гласных из объяснения показываются большими карточками: ـِ и под ним «и»
const SIGN = /ـ([\u064B-\u0652]+ا?)\s*(?:—\s*)?(«[^»]+»|гласной нет)/g;

function rules() {
  const bubble = make("div", "bubble"), signs = make("div", "signs"), heard = [];
  signs.dir = "rtl";
  for (const line of lesson.text.split("\n")) {
    if (/^[^=]*[\u0621-\u064A][^=]*? = /.test(line)) continue; // пример: он ниже карточкой
    const found = [...line.matchAll(SIGN)];
    for (const [, mark, sound] of found) {
      // карточку можно нажать и услышать этот гласный
      const vowel = (lesson.vowels || []).find((one) => one.mark === mark);
      const card = vowel ? action("", "", () => say({ ar: vowel.ar, sound: vowel.audio })) : make("div");
      card.className = "sign";
      if (vowel) heard.push({ card, item: { ar: vowel.ar, sound: vowel.audio } });
      const shape = make("div", "ar", "ـ" + mark);
      shape.lang = "ar";
      card.append(shape, make("b", "", sound));
      card.querySelector("b").dir = "ltr";
      if (vowel) card.append(make("span", "ear", "🔊"));
      signs.append(card);
    }
    if (found.length < 2) bubble.append(mixed("p", "", line)); // строку из одних значков заменяют карточки
  }
  const frame = make("div", "remember");
  if (bubble.childElementCount) frame.append(bubble);
  for (const example of lesson.examples || []) {
    const card = action("", "", () => say(example));
    card.className = "example";
    const shape = make("div", "ar", example.ar);
    shape.lang = "ar";
    shape.dir = "rtl";
    card.append(shape, make("div", "ru", example.meaning));
    heard.push({ card, item: example });
    frame.append(card);
  }
  // сначала объяснение целиком, потом значки и примеры по очереди
  const explain = lesson.explain?.ar ? lesson.explain : null;
  const story = () => unfold([...(explain ? [[explain, null]] : []), ...heard.map((one) => [one.item, one.card])], heard.map((one) => one.card));
  screen(make("h2", "", "Запомни!"), frame.childElementCount ? frame : null, signs.childElementCount ? signs : null,
    explain || heard.length ? row(action("🔊 Ещё раз", "gold", story)) : null, foot(forward()));
  if (explain || heard.length) story();
}

function pictureOf(item) {
  if (item.img) {
    const el = make("img", "lesson-picture");
    el.src = "pictures/" + item.img + ".png";
    el.alt = item.ru;
    return el;
  }
  return item.emoji ? make("div", "emoji-big", item.emoji) : null;
}

// читает сам ребёнок: голос и перевод открываются только после его попытки
const wordSlide = (item, phrase, first) => () => {
  // чем короче слово, тем крупнее: слоги и короткие слова — во всю доску
  const length = clusters(item.ar).length;
  const written = board(phrase ? "phrase" : length <= 3 ? "word short" : length <= 6 ? "word" : "word long");
  const meaning = make("div", "reveal meaning");
  meaning.append(
    item.read ? make("div", "read", "«" + item.read + "»") : "",
    make("div", "ru-meaning", item.ru),
  );
  const show = () => type(written.typed, item.ar, phrase ? 260 : 480);
  const check = () => {
    meaning.classList.add("on");
    if (canSay(item)) say(item);
  };
  screen(
    pictureOf(item),
    arrow(true),
    written.el,
    make("p", "hint", "Прочитай сам, потом проверь себя"),
    meaning,
    row(action("↻ Напечатать", "", show), action("🔊 Проверить себя", "gold", check)),
    foot(forward()),
  );
  show();
  if (!phrase) center(written, item.ar);
  if (first) tell(lesson.voice?.read);
};

// найди слово: картинка и перевод, ответ — арабское слово
const findSlide = (item, pool) => () => {
  const others = shuffled(pool.filter((other) => other.ar !== item.ar && other.ru !== item.ru)).slice(0, level < 10 ? 1 : 2);
  const options = make("div", "options");
  let missed = false;
  const first = series !== "word";
  for (const option of shuffled([item, ...others])) {
    const el = action(option.ar, "opt ar", () => {
      if (option.ar !== item.ar) {
        missed = true;
        el.classList.add("wrong");
        el.disabled = true;
        say(item); // ещё раз только то, что искать
        return;
      }
      el.classList.add("right");
      for (const other of options.children) other.disabled = true;
      if (!missed) stars++;
      advance(say(option));
    });
    el.lang = "ar";
    if (clusters(option.ar).length > 3) el.classList.add("long");
    options.append(el);
  }
  screen(make("h2", "", "Найди слово"), pictureOf(item), mixed("p", "target", item.ru),
    canSay(item) ? row(action("🔊 Ещё раз", "gold", () => say(item))) : null, options, foot());
  series = "word";
  sayAll((first ? [item.task, item] : [item]).filter(Boolean)); // «Найди слово» только в первом задании
};

// напиши сам: буквы нажимаются по порядку, и слово растёт справа налево
const writeSlide = (item) => () => {
  const letters = clusters(item.ar);
  const written = board("word");
  const tray = make("div", "tiles");
  tray.dir = "rtl";
  const first = series !== "write";
  const helped = level < 10; // в первых уроках чтения буквы лежат по порядку и нужная подсвечена
  let done = 0;
  const glow = () => {
    if (!helped) return;
    const tile = [...tray.children].find((el) => !el.disabled && el.textContent === letters[done]);
    tile?.classList.add("glow");
  };
  for (const letter of helped ? letters : shuffled(letters)) {
    const el = action(letter, "tile ar", () => {
      if (letter !== letters[done]) {
        el.classList.remove("wrong");
        void el.offsetWidth; // чтобы дрожание началось заново
        el.classList.add("wrong");
        return;
      }
      el.classList.remove("glow", "wrong");
      el.classList.add("used");
      el.disabled = true;
      done++;
      tick();
      written.typed.textContent = letters.slice(0, done).join("");
      if (done < letters.length) return glow();
      advance(say(item));
    });
    el.lang = "ar";
    tray.append(el);
  }
  const model = make("div", "ar model", item.ar);
  model.lang = "ar";
  model.dir = "rtl";
  screen(make("h2", "", "Напиши сам"), make("p", "", item.ru + " — начинай справа"), model, arrow(true), written.el, tray, foot());
  series = "write";
  center(written, item.ar);
  glow();
  if (first) tell(lesson.voice?.write);
};

// ---------- уроки 1–70: слушай и находи ----------
// буква урока в слове — другим цветом
function marked(target, text, letter) {
  target.textContent = "";
  text.split(new RegExp("(" + letter + "[\\u064B-\\u0652\\u0670]*)")).forEach((part, i) => {
    if (part) target.append(i % 2 ? make("span", "hl", part) : part);
  });
}

const again = (list, started) => action("🔊 Ещё раз", "gold big-button", () => sayAll(list, started));

const meetStep = (step) => () => {
  const word = step.word, length = clusters(word.ar).length;
  const written = board(length <= 3 ? "word short" : length <= 6 ? "word" : "word long");
  screen(
    make("h2", "", step.heading),
    pictureOf(word),
    written.el,
    make("div", "ru-meaning", word.ru),
    row(speaker(word)),
    foot(forward()),
  );
  sayAll([word]);
  center(written, word.ar);
  type(written.typed, word.ar, 260).then((done) => {
    if (!done) return;
    written.el.querySelector(".caret").remove(); // слово дописано
    if (step.highlight) marked(written.typed, word.ar, step.highlight);
  });
};

const showStep = (step) => () => {
  const big = board("giant still");
  const caption = step.caption ? mixed("p", "lesson-title", step.caption) : null;
  screen(make("h2", "", step.heading), big.el, caption, step.count ? make("p", "hint", step.count) : null, row(again(step.say)), foot(forward()));
  big.typed.textContent = step.ar;
  big.el.querySelector(".caret").remove();
  center(big, step.ar);
  sayAll(step.say);
};

// формы буквы или слоги: всё проигрывается по очереди, любую карточку можно нажать
const formsStep = (step) => () => {
  const shelf = make("div", "signs shapes");
  shelf.classList.add("n" + step.forms.length); // три слога в ряд, четыре формы по две
  shelf.dir = "rtl";
  const cards = step.forms.map((form) => {
    const card = action("", "", () => unfold(form.say.map((item) => [item, card]), cards, false));
    card.className = "sign" + hidden;
    const shape = make("div", "ar", form.ar);
    shape.lang = "ar";
    const label = make("b", "", form.label);
    label.dir = "ltr";
    card.append(shape, label);
    return card;
  });
  const story = () => unfold([
    ...(step.lead ? [[step.lead, null]] : []),
    ...step.forms.flatMap((form, i) => form.say.map((item) => [item, cards[i]])),
    ...(step.after ? [[step.after, null]] : []),
  ], cards);
  shelf.append(...cards);
  screen(
    make("h2", "", step.heading), arrow(true), shelf,
    step.note ? make("p", "", step.note) : null,
    row(action("🔊 Всё по очереди", "gold", story)),
    foot(forward()),
  );
  story();
};

// услышал — нашёл. Первый вариант в данных верный; ошибся — задание вернётся в конце урока
const findStep = (step, repeat) => () => {
  const options = make("div", "options" + (step.options[0].img !== undefined ? " pictures" : ""));
  let missed = false;
  const first = series !== step.heading, target = step.say.slice(-1); // последнее в списке — то, что искать
  for (const option of shuffled(step.options)) {
    const el = action(option.ar || "", option.ar ? "opt ar" : "opt picture", () => {
      if (option !== step.options[0]) {
        missed = true;
        el.classList.add("wrong");
        el.disabled = true;
        sayAll(target);
        return;
      }
      el.classList.add("right");
      for (const other of options.children) other.disabled = true;
      if (!missed && !repeat) stars++;
      if (missed && !repeat) slides.splice(slides.length - 1, 0, findStep(step, true));
      advance(say(step.done || target[0]));
    });
    if (option.ar) el.lang = "ar";
    else {
      const picture = pictureOf(option);
      el.append(...(picture ? [picture] : []), make("span", "picture-name", option.ru));
    }
    options.append(el);
  }
  screen(
    make("h2", "", step.heading),
    step.ask ? mixed("p", "target", step.ask) : null,
    row(again(target)),
    options,
    foot(),
  );
  series = step.heading;
  sayAll(first ? step.say : target);
};

const stepSlide = (step) => ({ directions, meet: meetStep, show: showStep, forms: formsStep, find: findStep }[step.type](step));

function finish() {
  const share = asked ? stars / asked : 1;
  const prize = share >= 0.8 ? "⭐⭐⭐" : share >= 0.5 ? "⭐⭐" : "⭐";
  const task = make("p", "task");
  const following = number + 1 === window.LESSONS.titles.length
    ? link("🎓 Итоговая проверка", "main big-button", "quiz.html?mode=final")
    : link("Урок " + (number + 1) + " ➜", "main big-button", "lesson.html?n=" + (number + 1));
  // дальше платный урок: предложить следующий бесплатный
  const free = window.LESSONS.free;
  const closed = Array.isArray(free) && !free.includes(number + 1) && !token && !inTelegram;
  const ahead = closed ? free.find((one) => one > number) : undefined;
  screen(
    make("div", "stars", prize),
    make("div", "lesson-word", "УРОК " + number),
    make("h2", "", "пройден!"),
    task,
    ahead ? row(link("▶ Бесплатный урок " + ahead, "main big-button", "lesson.html?n=" + ahead)) : null,
    row(following),
    row(link("🔁 Повторить слова", "small", "quiz.html?mode=repeat")),
    row(action("↻ Ещё раз", "small", () => { current = 0; stars = 0; slides[0](); }), link("Все уроки", "small", "lessons.html")),
  );
  tell(lesson.voice?.praise);
  remember(task);
}

async function remember(task) {
  try {
    const done = JSON.parse(localStorage.getItem("arwords-done") || "[]");
    if (!done.includes(number)) localStorage.setItem("arwords-done", JSON.stringify([...done, number]));
  } catch { /* отметка на этом устройстве не обязательна */ }
  if (!inTelegram && !token) return;
  try {
    const data = await call({ do: "done", n, right: stars });
    if (data.ok && data.mission) task.textContent = data.mission;
  } catch { /* без связи урок всё равно пройден на этом устройстве */ }
}

async function call(request) {
  const body = inTelegram ? { initData: tg.initData, lesson: request } : { web: "lesson", token, lesson: request };
  // сервер бота занят или не ответил: открытие урока повторяется само
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!result.busy || attempt >= 3) return result;
    } catch (error) {
      if (request.do !== "get" || attempt >= 3) throw error;
    }
    await new Promise((done) => setTimeout(done, 2500));
  }
}

function message(text, ...buttons) {
  screenNumber++;
  box.replaceChildren(make("p", "big center", text), row(...buttons, link("Все уроки", "", "lessons.html")));
}

function begin(data) {
  lesson = data;
  if (data.kind) {
    document.title = "Урок " + number + " — " + lesson.title;
    asked = data.steps.filter((step) => step.type === "find").length;
    slides = [cover, ...data.steps.map(stepSlide), finish];
    current = 0;
    return cover();
  }
  const all = [...lesson.words, ...lesson.phrases];
  document.title = "Урок " + number + " — " + lesson.title;
  // для заданий слова с одинаковым переводом считаются одним
  const unique = lesson.words.filter((item, i) => lesson.words.findIndex((other) => other.ru === item.ru) === i);
  const find = unique.length > 1 ? shuffled(unique).slice(0, 4) : [];
  const write = shuffled(unique.filter((item) => !item.ar.includes(" ") && clusters(item.ar).length >= 2 && clusters(item.ar).length <= 6)).slice(0, 2);
  asked = find.length;
  slides = [
    cover,
    ...lesson.letters.map(letterSlide),
    ...(lesson.text ? [rules] : []),
    ...lesson.words.map((item, i) => wordSlide(item, false, i === 0)),
    ...lesson.phrases.map((item, i) => wordSlide(item, true, i === 0 && !lesson.words.length)),
    ...find.map((item) => findSlide(item, all.length > 2 ? unique : all)),
    ...write.map(writeSlide),
    finish,
  ];
  current = 0;
  cover();
}

async function start() {
  const card = window.LESSONS.cards[n];
  if (number < 1 || number > window.LESSONS.titles.length) return message("Такого урока нет.");
  // последний урок — итоговая проверка, у неё своя страница
  if (number === window.LESSONS.titles.length) return location.replace("quiz.html?mode=final");
  if (card) return begin(card);
  const locked = () => message("🔒 Урок " + number + " входит в полный доступ.",
    inTelegram ? link("💳 Открыть все уроки", "main", "app.html?do=offer") : link("Войти", "main", "app.html#me"));
  if (!inTelegram && !token) return locked();
  box.replaceChildren(make("p", "big center", "⏳ Загружаю урок…"));
  let data;
  try {
    data = await call({ do: "get", n });
  }
  catch { return message("Нет связи. Проверьте интернет.", action("Попробовать ещё раз", "main", start)); }
  if (data.ok) return begin(data.lesson);
  if (data.error === "locked") return locked();
  message(data.error === "login" ? "Войдите ещё раз на вкладке «Я»." : data.error, link("Войти", "main", "app.html#me"));
}

tg?.ready?.();
tg?.expand?.();
start();
