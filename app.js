// Кабинет на сайте: те же сообщения и кнопки, что и в боте.
const $ = (id) => document.getElementById(id);
const KEY = "arwords-token";
// кабинет открыт кнопкой бота: вход по подписи Telegram, ?do= ведёт сразу в нужное место
const tg = window.Telegram && window.Telegram.WebApp;
const inTelegram = Boolean(tg && tg.initData);
const tgUser = inTelegram ? String(tg.initDataUnsafe?.user?.id ?? "") : "";
let wanted = (/^(review|offer|lessons|menu)$/.exec(new URLSearchParams(location.search).get("do") || "") || [])[1];
// промокод или ссылка родителя переживает вход, даже если он открылся в новой вкладке
const fromUrl = new URLSearchParams(location.search).get("start");
if (fromUrl) localStorage.setItem("arwords-start", fromUrl.slice(0, 40));
const tgCode = (/^#tg=([A-Z0-9]{8})$/.exec(location.hash) || [])[1]; // ссылка из бота
if (location.hash) history.replaceState(null, "", location.pathname + location.search);
const player = new Audio();
let token = localStorage.getItem(KEY), email = "", busy = false, retried = false;

const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text; // только текст: чужие имена не станут разметкой
  return el;
};
const status = (text) => { $("status").textContent = text || ""; };
const show = (view) => {
  for (const id of ["login", "codeForm", "chat"]) $(id).hidden = id !== view;
  $("logout").hidden = view !== "chat" || inTelegram;
};

async function call(body) {
  const response = await fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  return response.json();
}

async function run(work) {
  if (busy) return;
  busy = true;
  document.body.classList.add("busy");
  status("");
  try { await work(); }
  catch { status("Нет связи. Проверьте интернет и попробуйте ещё раз."); }
  finally { busy = false; document.body.classList.remove("busy"); }
}

const act = (input) => run(async () => {
  const result = await call({ web: "act", token, ...input });
  if (result.error === "login") return signOut();
  if (!result.ok) return status(result.error);
  add(result.messages);
});

function signOut() {
  localStorage.removeItem(KEY);
  token = null;
  $("feed").replaceChildren();
  // вход устарел: в Telegram входим заново сами, но только один раз
  if (inTelegram && !retried) { retried = true; return setTimeout(enterTelegram); }
  show("login");
}

function play(parts) {
  let next = 0;
  player.onended = () => {
    if (next >= parts.length) return;
    const part = parts[next++];
    // u… — озвучка курса (tools/voice.py), остальное — звуки из мода
    player.src = "sounds/" + encodeURIComponent(part) + (part.startsWith("u") ? ".mp3" : ".ogg");
    player.play().catch(() => status("Не получилось проиграть звук. Попробуйте другой браузер."));
  };
  player.onended();
}

const arabicVoice = () => window.speechSynthesis?.getVoices().find((voice) => voice.lang.startsWith("ar"));
arabicVoice(); // список голосов загружается не сразу

function lines(box, text) {
  for (const line of String(text).split("\n")) {
    const arabic = /[؀-ۿ]/.test(line) && !/[а-яё]/i.test(line);
    // одинокий значок («что это по-арабски?») показывается крупно
    const picture = /^(\p{Extended_Pictographic}|[0-9]\uFE0F?\u20E3|\u200D|\uFE0F)+$/u.test(line);
    const el = make("div", arabic ? "ar" : picture ? "emoji" : "", line || " ");
    el.dir = arabic ? "rtl" : "ltr";
    if (arabic && arabicVoice()) {
      const speak = make("button", "say", "🔊");
      speak.type = "button";
      speak.setAttribute("aria-label", "Произнести голосом устройства");
      speak.onclick = () => {
        const utterance = new SpeechSynthesisUtterance(line);
        utterance.voice = arabicVoice();
        utterance.lang = utterance.voice.lang;
        utterance.rate = 0.8;
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
      };
      el.append(speak);
    }
    box.append(el);
  }
}

const me = (text) => { $("feed").append(make("div", "msg me", text)); };

function buttonFor(data) {
  if (data.url && /^https:/.test(data.url)) {
    const link = make("a", "btn gold", data.text);
    link.href = data.url;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }
  const el = make("button", /[؀-ۿ]/.test(data.text) && !/[а-яё]/i.test(data.text) ? "btn word" : "btn", data.text);
  el.type = "button";
  const quizPage = data.web_app && /(quiz|start|lesson)\.html.*$/.exec(data.web_app.url); // проверка и уроки — отдельные страницы
  const inside = data.web_app && /app\.html\?do=(\w+)$/.exec(data.web_app.url); // кнопка для Telegram, дошедшая до сайта
  const lessonNumber = /^(?:lesson|go):(\d+)$/.exec(data.callback_data || ""); // уроки — отдельная страница
  if (quizPage) el.onclick = () => location.assign(quizPage[0]);
  else if (inside) el.onclick = () => { if (!busy) act({ data: inside[1] }); };
  else if (lessonNumber && Number(lessonNumber[1]) < 119) el.onclick = () => location.assign("lesson.html?n=" + (Number(lessonNumber[1]) + 1));
  else if (data.web_app) el.onclick = () => { $("scanner").hidden = false; $("scanner").scrollIntoView(); };
  else if (data.copy_text) el.onclick = () => navigator.clipboard.writeText(data.copy_text.text).then(() => { el.textContent = "Скопировано ✓"; });
  else {
    el.classList.add("choice");
    // буквы при сборке слова не повторяются в переписке
    const quiet = /^(b|bx):/.test(data.callback_data);
    el.onclick = () => { if (busy) return; if (!quiet) me(data.text); act({ data: data.callback_data }); };
  }
  return el;
}

function add(messages) {
  // кнопки прошлых сообщений гаснут, чтобы не нажать устаревшее
  if (messages.some((m) => !m.edit && m.buttons && m.buttons.length)) for (const el of document.querySelectorAll("#feed .choice")) el.disabled = true;
  let first, options;
  for (const m of messages) {
    // обновление уже показанного сообщения: сборка слова из букв
    if (m.edit) {
      const old = document.querySelector('#feed [data-id="' + Number(m.edit) + '"]');
      if (old) {
        old.replaceChildren();
        fill(old, m);
      }
      continue;
    }
    // варианты ответа с номерами собираются в один блок
    if (m.voice && /^[1-4]$/.test(m.text || "")) {
      if (!options) {
        options = make("div", "msg options");
        $("feed").append(options);
      }
      const option = make("button", "btn main", "▶ " + m.text);
      option.type = "button";
      option.onclick = () => play(m.voice);
      options.append(option);
      continue;
    }
    options = null;
    const box = make("div", "msg");
    if (m.id) box.dataset.id = m.id;
    fill(box, m);
    $("feed").append(box);
    first = first || box;
  }
  if (first) first.scrollIntoView({ behavior: "smooth", block: "start" });
}

function fill(box, m) {
    if (m.album) {
      const grid = make("div", "album");
      for (const item of m.album) {
        const figure = make("figure");
        const img = make("img");
        img.src = "pictures/" + encodeURIComponent(item.photo) + ".png";
        img.alt = "";
        figure.append(img);
        lines(figure, item.text.split(" — ").join("\n"));
        grid.append(figure);
      }
      box.append(grid);
    }
    if (m.photo) {
      const img = make("img");
      img.src = "pictures/" + encodeURIComponent(m.photo) + ".png";
      img.alt = m.alt || "";
      img.onerror = () => img.replaceWith(make("div", "nopic", m.alt || ""));
      box.append(img);
    }
    if (m.voice) {
      const button = make("button", "btn main", "▶ Слушать");
      button.type = "button";
      button.onclick = () => play(m.voice);
      box.append(button);
    }
    if (m.text) lines(box, m.text);
    if (m.code) {
      const copy = make("button", "btn main", "📋 Скопировать код");
      copy.type = "button";
      copy.onclick = () => navigator.clipboard.writeText(m.code).then(() => { copy.textContent = "Скопировано ✓"; });
      box.append(make("pre", "code", m.code), copy);
    }
    for (const row of m.buttons || []) {
      // «Скопировать» уже есть у самого кода
      const visible = row.filter((b) => !(m.code && b.copy_text));
      if (!visible.length) continue;
      const line = make("div", "row");
      line.append(...visible.map(buttonFor));
      box.append(line);
    }
}

const begin = () => {
  show("chat");
  const startArg = localStorage.getItem("arwords-start") || "";
  localStorage.removeItem("arwords-start");
  if (wanted && !startArg) { const data = wanted; wanted = ""; return act({ data }); }
  act({ text: /^[A-Za-z0-9А-ЯЁа-яё-]{3,30}$/.test(startArg) ? "/start " + startArg : "/start" });
};

const enter = (body) => run(async () => {
  const result = await call(body);
  if (!result.ok) return status(result.error);
  token = result.token;
  localStorage.setItem(KEY, token);
  setTimeout(begin);
});
$("tgForm").addEventListener("submit", (event) => {
  event.preventDefault();
  enter({ web: "tg", code: $("tgCode").value });
  $("tgCode").value = "";
});
$("emailForm").addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    email = $("email").value.trim();
    const result = await call({ web: "code", email });
    if (!result.ok) return status(result.error);
    show("codeForm");
  });
});
$("codeForm").addEventListener("submit", (event) => {
  event.preventDefault();
  enter({ web: "login", email, code: $("code").value.trim() });
});
$("back").onclick = () => { status(""); show("login"); };
$("say").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("text").value.trim();
  if (!text || busy) return;
  $("text").value = "";
  me(text);
  act({ text });
});
$("menu").onclick = () => act({ data: "menu" });
$("logout").onclick = () => run(async () => { await call({ web: "logout", token }); signOut(); });
// сообщения сканера пишутся рядом с кнопками: общая строка наверху в длинной переписке не видна
const scanStatus = (text) => { $("scanStatus").textContent = text; };
const scanned = (text) => { scanStatus(""); $("scanner").hidden = true; act({ qr: text }); };
const camera = cameraScanner($("video"), scanned, scanStatus);
$("camera").onclick = () => camera.start();
$("closeScanner").onclick = () => { camera.stop(); scanStatus(""); $("scanner").hidden = true; };
for (const input of document.querySelectorAll("#scanner input")) {
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    camera.stop();
    scanStatus("Читаю QR…");
    const text = await readQR(file).catch(() => null);
    if (!text) return scanStatus("QR не найден. Сделайте снимок, где код виден целиком.");
    scanned(text);
  });
}

// в Telegram сохранённый вход годится только для того же человека
function enterTelegram() {
  run(async () => {
    const result = await call({ web: "miniapp", initData: tg.initData });
    if (!result.ok) return status(result.error);
    token = result.token;
    localStorage.setItem(KEY, token);
    localStorage.setItem(KEY + "-tg", tgUser);
    setTimeout(begin);
  });
}

if (inTelegram) {
  tg.ready?.();
  tg.expand?.();
  if (token && localStorage.getItem(KEY + "-tg") === tgUser) begin();
  else { token = null; show("chat"); enterTelegram(); }
} else if (token) {
  begin();
  if (tgCode) status("Вы уже вошли. Чтобы сменить аккаунт, нажмите «Выйти» и откройте ссылку из бота ещё раз.");
} else {
  show("login");
  if (tgCode) enter({ web: "tg", code: tgCode });
}
