// Проверочный режим: включается только ссылкой с ?check=ключ. Без неё этот файл ничего не делает.
// Открывает все уроки, добавляет поле замечаний и помечает временный голос.
// Ключ проверяет сервер: если в настройках его убрали, режим выключается сам.
(() => {
  const KEY = "arwords-check", NEW = "arwords-check-new", NAME = "arwords-check-name";
  const params = new URLSearchParams(location.search);
  let store;
  try { store = window.localStorage; store.getItem(KEY); } catch { return; }
  const given = params.get("check");
  if (given === "off") {
    store.removeItem(KEY);
    store.removeItem(NEW);
  } else if (given) {
    store.setItem(KEY, given.slice(0, 40));
    if (params.get("new")) store.setItem(NEW, "1");
    else store.removeItem(NEW);
  }
  const key = store.getItem(KEY);
  if (!key) return;

  let full = !store.getItem(NEW);
  const CHECK = window.CHECK = { key, get full() { return full; } };
  const tg = window.Telegram && window.Telegram.WebApp;
  const inTelegram = Boolean(tg && tg.initData);

  // в полном режиме уроки на картах и в конце урока не закрыты
  if (full && window.LESSONS) window.LESSONS.free = window.LESSONS.titles.map((_, n) => n + 1);

  // временные записи нужны странице ещё до первого звука, поэтому файл подключается сразу
  if (document.readyState === "loading") document.write('<script src="temp-voice/index.js"><\/script>');

  const setFull = (value) => {
    if (value === full) return;
    full = value;
    if (value) store.removeItem(NEW);
    else store.setItem(NEW, "1");
    draw();
  };
  // тот же адрес без ключа: номер урока и режим повторения остаются
  const clean = () => {
    const rest = new URLSearchParams(location.search);
    rest.delete("check");
    rest.delete("new");
    return location.pathname + (String(rest) ? "?" + rest : "") + location.hash;
  };
  const off = () => {
    store.removeItem(KEY);
    store.removeItem(NEW);
    location.replace(clean());
  };

  // запросы сайта к серверу получают ключ: так аккаунт проверяющего не упирается в оплату
  const plain = window.fetch.bind(window);
  window.fetch = async (url, options) => {
    if (!window.SITE || url !== SITE.api || typeof options?.body !== "string") return plain(url, options);
    const body = JSON.parse(options.body);
    const mine = ["peek", "note", "mode"].includes(body.web);
    if (body.web && !mine) options = { ...options, body: JSON.stringify({ ...body, check: key, full }) };
    const response = await plain(url, options);
    if (body.web && !mine) response.clone().json().then((data) => data.check && setFull(data.check.full)).catch(() => {});
    return response;
  };
  const server = async (body) => (await plain(SITE.api, {
    method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, check: key }),
  })).json();

  // ---------- временный голос ----------
  let badge, spoken = 0;
  const temporary = () => {
    spoken = Date.now();
    badge?.classList.remove("off");
  };
  const recorded = () => badge?.classList.add("off");
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    const source = this.getAttribute("src") || "";
    if (source.includes("temp-voice/")) temporary();
    else if (source.includes("sounds/")) recorded();
    return play.apply(this, args);
  };
  if (window.speechSynthesis) {
    const say = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (utterance) => { temporary(); say(utterance); };
  }

  // ---------- полоса сверху и поле замечаний ----------
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const button = (text, work, className = "") => {
    const el = make("button", "btn small " + className, text);
    el.type = "button";
    el.onclick = work;
    return el;
  };
  const squeeze = (text) => String(text || "").replace(/\s+/g, " ").trim();
  const page = location.pathname.split("/").pop() || "index.html";
  const names = { "index.html": "Главная", "check.html": "Страница проверки", "app.html": "Кабинет", "lesson.html": "Урок", "lessons.html": "Все уроки",
    "quiz.html": "Проверка слов", "scan.html": "Сканер", "start.html": "Слушай и находи", "guide.html": "Установка мода",
    "oferta.html": "Оферта", "privacy.html": "Политика данных", "consent.html": "Согласие", "certificate.html": "Сертификат" };

  // что сейчас на экране: чтобы по замечанию было понятно, о чём оно
  function where() {
    const number = page === "lesson.html" ? Math.floor(Number(params.get("n")) || 1) : 0;
    const main = document.querySelector(".lesson-screen") || document.getElementById("quiz") || document.getElementById("feed")
      || document.querySelector("main") || document.querySelector(".wrap");
    const shown = typeof slides !== "undefined" && slides.length ? current + 1 : ""; // есть только на странице урока
    const picture = document.querySelector(".quiz-picture")?.getAttribute("src")?.replace(/^pictures\/|\.png$/g, "") || "";
    const text = squeeze(main?.innerText);
    return {
      place: number ? "lesson:" + number : page === "quiz.html" && picture ? "quiz:" + decodeURIComponent(picture) : "page:" + page,
      title: number ? "Урок " + number : names[page] || page,
      screen: shown,
      // в кабинете нужен конец переписки, на остальных страницах — начало экрана
      context: (page === "app.html" ? text.slice(-300) : text.slice(0, 300)),
    };
  }

  const bar = make("div", "check-bar");
  const panel = make("section", "check-panel");
  panel.hidden = true;
  const info = make("p", "check-where"), area = make("textarea"), who = make("input"), status = make("p", "check-status");
  area.placeholder = "Что здесь не так? Например: непонятное задание, не та картинка, мелкая надпись…";
  area.setAttribute("aria-label", "Замечание");
  who.type = "text";
  who.maxLength = 30;
  who.placeholder = "Ваше имя (можно не писать)";
  who.setAttribute("aria-label", "Ваше имя");
  who.value = store.getItem(NAME) || "";
  let spot;
  const open = () => {
    panel.hidden = !panel.hidden;
    if (panel.hidden) return;
    spot = where();
    info.textContent = "Замечание к: " + spot.title + (spot.screen ? " · экран " + spot.screen : "");
    status.textContent = "";
    area.focus();
  };
  const send = button("Отправить", async () => {
    const text = area.value.trim();
    if (!text) return area.focus();
    send.disabled = true;
    status.className = "check-status";
    status.textContent = "⏳ Отправляю…";
    store.setItem(NAME, who.value.trim());
    try {
      const answer = await server({ web: "note", note: { ...spot, text, by: who.value.trim() } });
      if (answer.error === "check_off") return off();
      if (!answer.ok) throw new Error(answer.error);
      area.value = "";
      status.textContent = "✅ Записано. Спасибо!";
    } catch (error) {
      status.className = "check-status bad";
      status.textContent = "Не отправилось, текст сохранён. " + (error.message || "");
    } finally {
      send.disabled = false;
    }
  }, "main");
  const buttons = make("div", "row");
  buttons.append(send, button("Закрыть", () => { panel.hidden = true; }));
  panel.append(info, area, who, buttons, status);

  async function toggle() {
    const next = !full;
    document.body.classList.add("busy");
    try {
      const token = store.getItem("arwords-token");
      const answer = await server({ web: "mode", full: next, ...(inTelegram ? { initData: tg.initData } : { token }) });
      if (answer.error === "check_off") return off();
    } catch { /* без связи режим поменяется только на этой странице */ }
    document.body.classList.remove("busy");
    if (next) store.removeItem(NEW);
    else store.setItem(NEW, "1");
    location.replace(clean());
  }

  // забыть всё на этом устройстве: вход, пройденные уроки; проверочный режим остаётся
  function restart() {
    if (!window.confirm("Начать заново? Вход и пройденные уроки на этом устройстве забудутся.")) return;
    for (const item of ["arwords-token", "arwords-token-tg", "arwords-done", "arwords-starter", "arwords-start"]) store.removeItem(item);
    location.assign("check.html");
  }

  function draw() {
    const mode = make("b", "", full ? "🧪 Проверка: всё открыто" : "🧪 Проверка: как новый ученик");
    const row = make("div", "check-row");
    const home = make("a", "btn small", "Что проверять");
    home.href = "check.html";
    row.append(button("✏️ Замечание", open, "gold"), button(full ? "👤 Как новый ученик" : "🔓 Открыть всё", toggle), button("↺ Заново", restart), home);
    bar.replaceChildren(mode, row);
  }

  const start = () => {
    draw();
    // место под пометку отведено заранее, чтобы кнопки не прыгали; в кабинете она висит над строкой ввода
    badge = make("div", "check-voice off", "🎙 Временный голос — уже в очереди на переозвучку");
    if (document.querySelector(".dock")) badge.classList.add("above");
    document.body.prepend(bar, badge);
    document.body.append(panel);
    // новый экран без звука не должен показывать пометку прошлого
    const main = document.getElementById("lesson") || document.getElementById("quiz");
    if (main) new MutationObserver(() => { if (Date.now() - spoken > 400) recorded(); }).observe(main, { childList: true });
    // сервер говорит, действует ли ещё ключ
    server({ web: "peek", n: 0 }).then((answer) => { if (answer.error === "check_off") off(); }).catch(() => {});
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
