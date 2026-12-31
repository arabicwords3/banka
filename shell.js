// Приложение из трёх вкладок: «Уроки», «Проверка», «Я».
// Правила: на экране одно главное действие, редкое спрятано внутрь, на «Проверке» сразу камера.
const $ = (selector) => document.querySelector(selector);
const KEY = "arwords-token";
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const L = window.LESSONS;
let token = localStorage.getItem(KEY), home = null, camera = null, email = "", broken = false;

// ---------- мелочи ----------
const make = (tag, className, ...kids) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); // строки становятся текстом, не разметкой
  return el;
};
const button = (text, className, work) => {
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
const row = (icon, text, work, extra) => {
  const el = make(typeof work === "string" ? "a" : "button", "item", make("span", "icon", icon), make("span", "grow", text), extra instanceof Node ? extra : make("span", "chev", extra ?? "›"));
  if (typeof work === "string") el.href = work; else { el.type = "button"; el.onclick = work; }
  return el;
};
let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = !text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};

// ---------- связь с ботом ----------
let pending = 0;
async function call(body) {
  pending++;
  document.body.classList.add("busy");
  try { return await ask(body); }
  finally { if (!--pending) document.body.classList.remove("busy"); }
}
// сервер бота отвечает не всегда: если он занят, запрос повторяется; чтение и вход повторяются и при обрыве
const REPEATABLE = new Set(["home", "miniapp"]);
async function ask(body) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!result.busy || attempt >= 3) return result;
    } catch {
      if (!REPEATABLE.has(body.web) || attempt >= 3) {
        toast("Нет связи. Проверьте интернет и попробуйте ещё раз.");
        return { ok: false, error: "" };
      }
    }
    await new Promise((done) => setTimeout(done, 2500));
  }
}
async function act(input) {
  const result = await call({ web: "act", token, ...input });
  if (result.error === "login") { signOut(); return null; }
  if (!result.ok) { if (result.error) toast(result.error); return null; }
  return result.messages;
}
const textOf = (messages) => (messages || []).map((m) => m.text).filter(Boolean).join("\n\n");
const buttonsOf = (messages) => (messages || []).flatMap((m) => (m.buttons || []).flat());

async function loadHome() {
  if (!token) { home = null; return badge(); }
  const result = await call({ web: "home", token });
  if (result.error === "login") return signOut();
  home = result.ok ? result : home;
  if (result.ok) localStorage.setItem(KEY + "-home", JSON.stringify({ ...result, news: [] }));
  if (result.news?.length) waiting = waiting.concat(result.news.filter((m) => m.text));
  badge();
}
function badge() {
  const count = home?.toCheck || 0, el = $(".badge");
  el.textContent = count > 99 ? "99+" : String(count);
  el.hidden = !count;
}
function signOut() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(KEY + "-home");
  token = null;
  home = null;
  badge();
  render();
}

// ---------- окна поверх экрана ----------
function sheet(title, ...kids) {
  $("#sheetBody").replaceChildren(make("h2", "", title), ...kids.filter(Boolean));
  if (!$("#sheet").open) $("#sheet").showModal();
}
$(".close-sheet").onclick = () => $("#sheet").close();
$("#sheet").onclick = (event) => { if (event.target === $("#sheet")) $("#sheet").close(); };

// сообщения, которые ждали человека: оплата прошла, доступ закрыт, прогресс вернули
let waiting = [];
function news() {
  return waiting.map((m, i) => make("div", "note", make("span", "pre", m.text || ""),
    button("Понятно", "small", () => { waiting.splice(i, 1); render(); })));
}

// ---------- ответы бота в окне: история, промокоды, приглашения ----------
const inside = (url) => {
  const to = new URL(url, location.href);
  return to.origin === location.origin && /\.html$/.test(to.pathname) ? to.pathname.split("/").pop() + to.search + to.hash : url;
};
function showReply(title, messages) {
  const shown = [];
  // главное меню бота здесь не нужно: у приложения оно своё
  const menu = (m) => (m.buttons || []).flat().some((b) => ["more", "register", "lessons"].includes(b.callback_data));
  const useful = messages.filter((m) => !menu(m));
  for (const m of useful.length ? useful : messages) {
    if (m.text) shown.push(make("p", "pre", m.text));
    for (const b of (m.buttons || []).flat()) {
      if (b.callback_data === "menu") continue;
      if (b.url && /^https?:/.test(b.url)) { const go = link(b.text, "big second", b.url); go.target = "_blank"; go.rel = "noopener"; shown.push(go); }
      else if (b.web_app) shown.push(link(b.text, "big second", inside(b.web_app.url)));
      else if (/^promo\b/.test(b.callback_data || "")) shown.push(button(b.text, "big second", () => promoSheet(b.callback_data)));
      else if (b.callback_data) shown.push(button(b.text, "big second", () => botSheet(title, b.callback_data)));
    }
  }
  sheet(title, ...shown);
}
async function botSheet(title, data) {
  const messages = await act({ data });
  if (!messages) return;
  if (data === "erase") { $("#sheet").close(); localStorage.removeItem("arwords-done"); signOut(); return toast("Данные удалены."); }
  showReply(title, messages);
  await loadHome();
  render();
}
// ссылка-приглашение родителя или промокод продавца, с которой человек пришёл
async function applyStart() {
  const arg = localStorage.getItem("arwords-start");
  if (!arg || !token) return;
  localStorage.removeItem("arwords-start");
  if (!/^[A-Za-z0-9А-ЯЁа-яё-]{3,30}$/.test(arg)) return;
  const messages = await act({ text: "/start " + arg });
  if (!messages) return;
  await loadHome();
  render();
  if (/^P-/.test(arg)) showReply("Приглашение родителя", messages);
  else if (/скидк|промокод/i.test(textOf(messages))) showReply("Промокод", messages);
}

// ---------- Уроки ----------
const locked = (number) => !home?.paid && !L.free.includes(number);
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY + "-home") || "null"); } catch { return null; } };
// связаться не вышло: не выдаём это за экран нового человека
function offline() {
  return [make("section", "empty", make("p", "emoji", "📡"), make("h2", "", "Не получилось связаться"),
    make("p", "", "Проверьте интернет и нажмите «Повторить»."), button("Повторить", "big primary", () => location.reload()),
    row("📚", "Бесплатные уроки", "#all"))];
}
function lessonsView() {
  if ((token && !home) || broken) return offline();
  if (!home?.registered) return guestLessons();
  const done = home.done.length, number = home.next + 1, finished = number > home.total;
  const card = make("section", "hero-card",
    make("p", "eyebrow", finished ? "Курс пройден" : done ? "Следующий урок" : "Начните с первого урока"),
    make("p", "number", finished ? "🎓" : String(number)),
    make("p", "name", finished ? "Все уроки позади" : L.titles[number - 1]));
  if (finished) card.append(link("Повторить слова", "big light", "quiz.html?mode=repeat"));
  else if (locked(number)) card.append(button("🔒 Открыть все уроки", "big light", paySheet), make("p", "hint", "Этот урок входит в полный доступ. Бесплатные есть в «Все уроки»."));
  else card.append(link("▶ Начать урок", "big light", "lesson.html?n=" + number));
  const progress = make("progress", "");
  progress.max = home.total;
  progress.value = done;
  return [
    ...news(),
    make("p", "hello", "Привет, " + home.name + "!"),
    make("div", "progress-line", progress, make("span", "", done + " из " + home.total)),
    home.needsParent ? make("p", "note", "Нужно разрешение родителя. ", button("Получить ссылку", "small", parentSheet)) : null,
    card,
    home.repeat ? link("🔁 Повторить " + home.repeat + " " + plural(home.repeat, "слово", "слова", "слов"), "big second", "quiz.html?mode=repeat") : null,
    make("div", "items", row("📚", "Все уроки", "#all")),
  ];
}
function choice(icon, title, about, href) {
  const el = make("a", "choice", make("span", "icon", icon), make("span", "grow", make("b", "", title), make("small", "", about)), make("span", "chev", "›"));
  el.href = href;
  return el;
}
function guestLessons() {
  return [
    make("p", "hello", "С чего начать?"),
    choice("👂", "Ещё не читает", "с урока 1: слушай и находи", "lesson.html?n=1"),
    choice("📖", "Уже читает", "с урока 21: буквы и слова", "lesson.html?n=21"),
    make("p", "hint center", "Первые уроки бесплатные, регистрация не нужна."),
    make("div", "items", row("📚", "Все уроки", "#all"), token ? row("✍️", "Закончить регистрацию", "#me") : row("👤", "Войти", "#me")),
  ];
}
function allView() {
  const doneHere = new Set(home?.registered ? home.done.map((n) => n + 1) : JSON.parse(localStorage.getItem("arwords-done") || "[]"));
  const current = home?.registered ? home.next + 1 : 1;
  return [
    link("‹ Назад", "back", "#lessons"),
    ...L.sections.map((name, s) => {
      const [from, to] = L.spans[s];
      const grid = make("div", "lesson-grid");
      for (let number = from + 1; number <= to; number++) {
        const shut = locked(number);
        const tile = make(shut ? "button" : "a", "lesson-tile" + (doneHere.has(number) ? " done" : "") + (L.free.includes(number) && !home?.paid ? " free" : "") +
          (shut ? " locked" : "") + (number === current ? " now" : ""), (shut ? "🔒" : "") + number);
        if (shut) { tile.type = "button"; tile.onclick = paySheet; } else tile.href = "lesson.html?n=" + number;
        tile.setAttribute("aria-label", "Урок " + number + ". " + L.titles[number - 1]);
        grid.append(tile);
      }
      const passed = Array.from({ length: to - from }, (_, i) => from + 1 + i).filter((n) => doneHere.has(n)).length;
      const part = make("details", "part", make("summary", "", make("b", "", name), make("small", "", "уроки " + (from + 1) + "–" + to + (passed ? " · пройдено " + passed : ""))), grid);
      part.open = current > from && current <= to;
      return part;
    }),
  ];
}

// ---------- Проверка: сразу камера ----------
function checkView() {
  if (!home?.registered) {
    return [make("section", "empty", make("p", "emoji", "📷"), make("h2", "", "Проверка слов из игры"),
      make("p", "", "Покажите QR из игры, и приложение проверит, какие слова запомнились."),
      link(token ? "Закончить регистрацию" : "Войти", "big primary", "#me"))];
  }
  if (!home.paid && !home.trial) {
    return [make("section", "empty", make("p", "emoji", "🔒"), make("h2", "", "Бесплатная проверка уже использована"),
      make("p", "", "Проверять слова из игры можно с полным доступом."), button("Открыть всё за " + home.amount + " ₽", "big primary", paySheet),
      home.repeat ? link("🔁 Повторить слова уроков", "big second", "quiz.html?mode=repeat") : null)];
  }
  if (inTelegram && tg.isVersionAtLeast?.("6.4") && ["android", "ios"].includes(tg.platform)) return nativeScan();
  const video = make("video", "");
  video.muted = true;
  video.playsInline = true;
  video.hidden = true;
  const note = make("p", "hint center", "Открываю камеру…");
  const retry = button("📷 Включить камеру", "big primary", () => camera.start());
  retry.hidden = true;
  const file = make("input", "");
  file.type = "file";
  file.accept = "image/*";
  file.onchange = async () => {
    const chosen = file.files[0];
    file.value = "";
    if (!chosen) return;
    camera.stop();
    note.textContent = "Читаю QR…";
    const text = await readQR(chosen).catch(() => null);
    if (!text) { note.textContent = "QR не найден. Нужен снимок, где код виден целиком."; retry.hidden = false; return; }
    scanned(text);
  };
  camera = cameraScanner(video, scanned, (text) => {
    note.textContent = text;
    retry.hidden = !/камер/i.test(text) || /^Наведите/.test(text);
  });
  setTimeout(() => camera.start());
  return [
    home.toCheck ? link("Проверить " + home.toCheck + " " + plural(home.toCheck, "слово", "слова", "слов") + " →", "big primary", "quiz.html") : null,
    make("div", "camera", video, make("span", "frame")),
    note,
    retry,
    make("label", "btn big second", "🖼 Загрузить снимок экрана", file),
    make("p", "steps", "В игре: книжка настроек → Прогресс → Показать QR"),
  ];
}
function openScanner() {
  tg.showScanQrPopup({ text: "Наведите на QR в игре" }, (text) => {
    if (!text.startsWith("AWQ")) return false;
    scanned(text);
    return true;
  });
}
function nativeScan() {
  camera = null;
  setTimeout(openScanner);
  return [
    home.toCheck ? link("Проверить " + home.toCheck + " " + plural(home.toCheck, "слово", "слова", "слов") + " →", "big primary", "quiz.html") : null,
    button("📷 Сканировать QR", "big primary", openScanner),
    make("p", "steps", "В игре: книжка настроек → Прогресс → Показать QR"),
  ];
}
async function scanned(text) {
  camera?.stop();
  if (inTelegram) tg.closeScanQrPopup?.();
  const messages = await act({ qr: text });
  if (!messages) return;
  await loadHome();
  // прогресс из другого мира: бот спрашивает, что с ним делать
  const questions = buttonsOf(messages).filter((b) => /^(keep|replace):/.test(b.callback_data || ""));
  if (questions.length) {
    return sheet("Что сделать с прогрессом?", make("p", "pre", textOf(messages)),
      ...questions.map((q) => button(q.text, "big second", async () => { await act({ data: q.callback_data }); $("#sheet").close(); await loadHome(); render(); })));
  }
  if (home?.toCheck) return location.assign("quiz.html"); // сразу к проверке, без лишних нажатий
  toast(textOf(messages).split("\n")[0] || "Прогресс принят.");
  render();
}

// ---------- Я ----------
function meView() {
  if (!token) return loginView();
  if (!home) return [make("p", "hint center", "Загружаю…")];
  const kids = (home.children || []).map((c) => make("div", "child", make("b", "", c.name),
    make("span", "", "уроков " + c.done + " · слов из игры " + c.learned),
    c.paid ? null : button("💳 Открыть полный доступ", "big primary", () => botSheet("Полный доступ", "offer:" + c.id)),
    make("div", "chips", button("Прогресс", "small", () => botSheet(c.name, "stats:" + c.id)),
      button("История", "small", () => botSheet("История: " + c.name, "history:" + c.id)),
      button("Отвязать", "small", () => sheet("Отвязать " + c.name + "?", make("p", "", "Вы перестанете видеть прогресс."),
        button("Да, отвязать", "big second danger", async () => { if (await act({ data: "unlink:" + c.id })) { $("#sheet").close(); await loadHome(); render(); } }))))));
  // родителю регистрация не обязательна: он уже видит ребёнка
  if (!home.registered) return kids.length ? [...kids, make("details", "other", make("summary", "", "Хочу учиться и сам"), registerForm())] : [registerForm()];
  return [
    make("div", "stats",
      make("div", "stat", make("b", "", String(home.done.length)), make("span", "", "уроков пройдено")),
      make("div", "stat", make("b", "", String(home.learned)), make("span", "", "слов из игры выучено"))),
    home.paid ? null : make("section", "offer-card", make("p", "name", "Все " + home.total + " уроков и проверка слов"),
      button("Открыть за " + home.amount + " ₽", "big primary", paySheet)),
    ...(kids.length ? [make("h3", "group", "Дети"), ...kids] : []),
    make("div", "items",
      row("🔑", "Код для игры", codeSheet),
      row("👨‍👩‍👧", "Родитель", parentSheet, home.parent ? "привязан" : "›"),
      home.paid ? null : row("🎟", "Промокод", promoSheet),
      row("📘", "Как установить мод", "guide.html"),
      row("⚙️", "Настройки и помощь", "#settings")),
  ];
}
function settingsView() {
  if (!home?.registered) { location.hash = "#me"; return []; }
  const bot = SITE.bot ? "https://t.me/" + SITE.bot + "?start=mail" : "";
  return [
    link("‹ Назад", "back", "#me"),
    make("h3", "group", "Напоминания и прогресс"),
    make("div", "items",
      home.telegram ? row("🔔", "Напоминать повторять слова", async () => {
        const reply = await act({ data: "remind" });
        if (!reply) return;
        await loadHome(); render(); toast(textOf(reply).split("\n")[0]);
      }, make("span", "switch" + (home.remind ? " on" : ""), home.remind ? "вкл" : "выкл")) : null,
      home.history ? row("🕘", "История прогресса и откат", () => botSheet("История прогресса", "history:" + home.id)) : null,
      row("🎁", "Мои подарочные промокоды", () => botSheet("Промокоды", "promos")),
      row("📤", "Рассказать родителю о проекте", () => botSheet("Перешлите родителю", "tell"))),
    make("h3", "group", "Аккаунт"),
    make("div", "items",
      home.email ? row("✉️", "Почта: " + home.email, () => toast("Эта почта привязана к аккаунту."), "✓") : row("✉️", "Привязать почту", emailSheet),
      !home.telegram && bot ? row("✈️", "Подключить Telegram: напоминания и вход", bot) : null,
      inTelegram ? null : row("🚪", "Выйти", async () => { await call({ web: "logout", token }); signOut(); })),
    make("h3", "group", "Помощь и документы"),
    make("div", "items",
      row("❓", "Как это работает", helpSheet),
      row("📘", "Как установить мод", "guide.html"),
      row("📄", "Оферта", "oferta.html"),
      row("🔒", "Данные и согласие", "privacy.html"),
      row("🖼", "Фотографии", "credits.html")),
    make("div", "items", row("🗑", "Удалить мои данные", () => sheet("Удалить все данные?",
      make("p", "", "Прогресс, историю и связь с родителем вернуть будет нельзя. Оплаченный доступ пропадёт."),
      button("Да, удалить всё", "big second danger", () => botSheet("Удаление", "erase"))))),
  ];
}
function emailSheet() {
  const mail = field("Ваша почта", "email", "link-mail", { autocomplete: "email" });
  sheet("Привязать почту", make("p", "hint", "С ней можно входить на сайт и без Telegram."), form(async () => {
    if (!(await act({ data: "email" }))) return;
    const sent = await act({ text: mail.value.trim() });
    if (!sent) return;
    if (!/6 цифр|Отправил/i.test(textOf(sent))) return toast(textOf(sent));
    const code = field("Код из письма", "text", "link-code", { inputMode: "numeric", maxLength: 6 });
    sheet("Привязать почту", make("p", "hint", "Код отправлен на " + mail.value.trim()), form(async () => {
      const reply = await act({ text: code.value.trim() });
      if (!reply) return;
      await loadHome(); render();
      if (home.email) { $("#sheet").close(); toast("Почта привязана."); } else toast(textOf(reply).split("\n")[0]);
    }, code, make("button", "btn big primary", "Подтвердить")));
  }, mail, make("button", "btn big primary", "Получить код")));
}
function field(label, type, id, extra) {
  const input = make("input", "");
  input.type = type;
  input.id = id;
  input.required = true;
  Object.assign(input, extra);
  input.setAttribute("aria-label", label);
  input.placeholder = label;
  return input;
}
function form(submit, ...kids) {
  const el = make("form", "fields", ...kids);
  el.onsubmit = (event) => { event.preventDefault(); submit(); };
  return el;
}
async function entered(result) {
  if (!result.ok) { if (result.error) toast(result.error); return; }
  token = result.token;
  localStorage.setItem(KEY, token);
  await loadHome();
  // новому — сразу регистрация, знакомому — сразу уроки
  location.hash = home?.registered ? "#lessons" : "#me";
  render();
  applyStart();
}
function loginView() {
  const mail = field("Ваша почта", "email", "email", { autocomplete: "email", value: email });
  const sendCode = form(async () => {
    email = mail.value.trim();
    const result = await call({ web: "code", email });
    if (!result.ok) return toast(result.error);
    const code = field("Код из письма", "text", "code", { inputMode: "numeric", maxLength: 6, autocomplete: "one-time-code" });
    const enter = form(async () => entered(await call({ web: "login", email, code: code.value.trim() })), code, make("button", "btn big primary", "Войти"));
    sendCode.replaceWith(make("p", "hint", "Отправили код на " + email), enter);
    code.focus();
  }, mail, make("button", "btn big primary", "Получить код"));
  const botCode = field("Код из бота", "text", "tgCode", { maxLength: 12, autocomplete: "off" });
  const bot = SITE.bot ? make("details", "other", make("summary", "", "Войти через Telegram"),
    link("Открыть бота", "big second", "https://t.me/" + SITE.bot + "?start=login"),
    form(async () => entered(await call({ web: "tg", code: botCode.value })), botCode, make("button", "btn big second", "Войти"))) : null;
  const invited = /^P-/.test(localStorage.getItem("arwords-start") || "");
  return [make("h2", "", "Вход"), invited ? make("p", "note", "Вы открыли приглашение родителя. Войдите, чтобы ответить на него.") : null,
    make("p", "hint", "Пароль не нужен: пришлём код на почту."), sendCode, bot,
    make("p", "hint small-print", "Входя, вы соглашаетесь на обработку данных для входа. ", page("Согласие", "consent.html"), " · ", page("Политика", "privacy.html"))];
}
function page(text, href) {
  const el = make("a", "", text);
  el.href = href;
  return el;
}
function registerForm() {
  const name = field("Имя или прозвище", "text", "name", { maxLength: 30 });
  let age = 0;
  const ages = make("div", "chips");
  for (const [label, value] of [["5", 5], ["6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10], ["11", 11], ["12", 12], ["13", 13], ["14–17", 15], ["Взрослый", 30]]) {
    const chip = button(label, "chip", () => {
      age = value;
      for (const other of ages.children) other.setAttribute("aria-pressed", other === chip);
    });
    ages.append(chip);
  }
  const agree = field("", "checkbox", "agree", {});
  const consent = page("согласие", "consent.html");
  return make("section", "", make("h2", "", "Осталось два шага"),
    form(async () => {
      if (!age) return toast("Выберите возраст.");
      for (const input of [{ data: "register" }, { data: "agree" }, { text: name.value.trim() }]) if (!(await act(input))) return;
      const messages = await act({ data: "age:" + age });
      if (!messages) return;
      await loadHome();
      location.hash = "#lessons";
      render();
      if (home?.needsParent) parentSheet();
    }, name, make("p", "label", "Сколько лет?"), ages,
      make("label", "agree", agree, make("span", "", "Даю ", consent, " на обработку данных")),
      make("button", "btn big primary", "Готово")));
}

// ---------- редкое: всё в окнах ----------
async function paySheet() {
  if (!token) { location.hash = "#me"; return toast("Сначала войдите, это нужно, чтобы доступ не потерялся."); }
  if (!home?.registered) { location.hash = "#me"; return toast("Сначала закончите регистрацию."); }
  const offer = await act({ data: "offer" });
  if (!offer) return;
  const pay = buttonsOf(offer).find((b) => /^pay:/.test(b.callback_data || ""));
  if (!pay) return sheet("Полный доступ", make("p", "pre", textOf(offer)));
  const box = make("div", "");
  box.append(button("Оплатить " + home.amount + " ₽", "big primary", async () => {
    const bill = await act({ data: pay.callback_data });
    if (!bill) return;
    const url = buttonsOf(bill).find((b) => /^https?:/.test(b.url || ""));
    const check = buttonsOf(bill).find((b) => /^check:/.test(b.callback_data || ""));
    if (!url) return box.replaceChildren(make("p", "pre", textOf(bill)));
    const go = link("Перейти к оплате", "big primary", url.url);
    go.target = "_blank";
    go.rel = "noopener";
    box.replaceChildren(go, check ? button("Я оплатил, проверить", "big second", async () => {
      const answer = await act({ data: check.callback_data });
      if (!answer) return;
      await loadHome();
      if (home.paid) { $("#sheet").close(); toast("Доступ открыт 🎉"); render(); } else toast("Оплата пока не поступила. Подождите минуту.");
    }) : null);
  }));
  sheet("Полный доступ", make("ul", "benefits",
    make("li", "", "все " + home.total + " уроков"), make("li", "", "проверка слов из игры без ограничений"), make("li", "", "повторение и прогресс для родителя")),
    make("p", "price", home.amount + " ₽", make("small", "", " один раз")), box,
    button("У меня есть промокод", "link", promoSheet), make("p", "hint small-print", "Оплачивая, вы принимаете оферту."));
}
function promoSheet(data = "promo") {
  const code = field("Промокод", "text", "promo", { maxLength: 30, autocomplete: "off" });
  const answer = make("p", "pre");
  sheet("Промокод", form(async () => {
    if (!(await act({ data: typeof data === "string" ? data : "promo" }))) return;
    const reply = await act({ text: code.value.trim() });
    if (!reply) return;
    answer.textContent = textOf(reply).split("\n\n")[0];
    await loadHome();
    render();
  }, code, make("button", "btn big primary", "Применить")), answer);
}
async function codeSheet() {
  const messages = await act({ data: "code" });
  if (!messages) return;
  const found = messages.find((m) => m.code);
  if (!found) return sheet("Код для игры", make("p", "pre", textOf(messages)));
  const copy = button("📋 Скопировать код", "big primary", () => navigator.clipboard.writeText(found.code).then(() => { copy.textContent = "Скопировано ✓"; }));
  sheet("Код для игры", make("pre", "code", found.code), copy, make("p", "steps", "В игре: книжка настроек → Прогресс → Ввести код"));
}
async function parentSheet() {
  const messages = await act({ data: "parent" });
  if (!messages) return;
  const text = textOf(messages), url = (text.match(/https?:\/\/\S+\?start=P-\w+/g) || []).at(-1);
  const copy = url ? button("📋 Скопировать ссылку для родителя", "big primary", () => navigator.clipboard.writeText(url).then(() => { copy.textContent = "Скопировано ✓"; })) : null;
  sheet("Родитель", make("p", "pre", url ? "Отправьте родителю ссылку. Он будет видеть прогресс." : text), url ? make("p", "url", url) : null, copy);
}
function helpSheet() {
  sheet("Помощь", make("ol", "benefits",
    make("li", "", "Урок: 5 минут в день."), make("li", "", "Играйте с модом."), make("li", "", "Покажите QR на вкладке «Проверка».")),
    link("Как установить мод", "big second", "guide.html"), home?.support ? make("p", "hint", "Поддержка: " + home.support) : null);
}

// ---------- переключение экранов ----------
const VIEWS = { lessons: ["Уроки", lessonsView], all: ["Все уроки", allView], check: ["Проверка слов", checkView], me: ["Я", meView], settings: ["Настройки", settingsView] };
function render() {
  camera?.stop();
  camera = null;
  const name = (location.hash.slice(1) || "lessons").split("?")[0];
  const [title, view] = VIEWS[name] || VIEWS.lessons;
  $("#title").textContent = title;
  $("#view").replaceChildren(...view().filter(Boolean));
  for (const tab of document.querySelectorAll(".tabs a")) {
    if (tab.dataset.tab === ({ all: "lessons", settings: "me" }[name] || name)) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);

async function start() {
  const params = new URLSearchParams(location.search);
  const wanted = params.get("do"), arg = params.get("start"), tab = params.get("tab");
  const tgCode = (/^#tg=([A-Z0-9]{8})$/.exec(location.hash) || [])[1];
  if (arg) localStorage.setItem("arwords-start", arg.slice(0, 40));
  if (wanted || arg || tgCode || tab) history.replaceState(null, "", location.pathname + (tgCode ? "" : location.hash));
  if (wanted === "review") return location.replace("quiz.html?mode=repeat");
  if (wanted === "lessons") location.hash = "#all";
  if (tab === "check" || tab === "all") history.replaceState(null, "", location.pathname + "#" + tab);
  if (tgCode && !token) return entered(await call({ web: "tg", code: tgCode }));
  if (arg && !token) location.hash = "#me";
  if (inTelegram) {
    tg.ready?.();
    tg.expand?.();
    const user = String(tg.initDataUnsafe?.user?.id ?? "");
    if (!token || localStorage.getItem(KEY + "-tg") !== user) {
      const result = await call({ web: "miniapp", initData: tg.initData });
      if (result.ok) { token = result.token; localStorage.removeItem(KEY + "-home"); localStorage.setItem(KEY, token); localStorage.setItem(KEY + "-tg", user); }
      else { token = null; broken = true; if (result.error) toast(result.error); }
    }
  }
  if (token && (home = saved())) {
    badge();
    render();
    const before = JSON.stringify(home);
    await loadHome();
    // камеру не перезапускаем; остальные экраны обновляются, если что-то изменилось
    if (location.hash !== "#check" && (waiting.length || JSON.stringify(home) !== before)) render();
  } else {
    await loadHome();
    render();
  }
  if (wanted === "offer") paySheet();
  applyStart();
}
start();
