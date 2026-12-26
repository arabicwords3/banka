const tg = window.Telegram && window.Telegram.WebApp;
const status = (text) => { document.getElementById("status").textContent = text; };
let busy = false;

async function send(text) {
  if (busy) return;
  busy = true;
  status("");
  document.body.classList.add("busy");
  try {
    // text/plain: Apps Script принимает такой запрос без предварительной проверки CORS
    const response = await fetch(SITE.api, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ initData: tg.initData, qr: text }),
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error);
    // есть что проверить — сразу открываем проверку; вход из Telegram передаётся дальше в адресе
    if (result.check) return location.replace("quiz.html" + location.hash);
    status("Готово. Ответ придёт в чат.");
    setTimeout(() => tg.close(), 1200);
  } catch (error) {
    status(error.message || "Не получилось отправить. Попробуйте ещё раз.");
    busy = false;
  } finally {
    document.body.classList.remove("busy");
  }
}

for (const input of document.querySelectorAll("input[type=file]")) {
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    camera.stop();
    status("Читаю QR…");
    const text = await readQR(file).catch(() => null);
    if (text) send(text);
    else status("QR не найден. Сделайте снимок, где код виден целиком.");
  });
}

const camera = cameraScanner(document.getElementById("video"), send, status);

document.getElementById("camera").addEventListener("click", () => {
  if (!tg || !tg.initData) return status("Эту страницу нужно открывать кнопкой из бота. На сайте сканер есть в кабинете.");
  // на телефоне у Telegram свой сканер, на компьютере камера включается прямо на странице
  if (!tg || !tg.isVersionAtLeast("6.4") || !["android", "ios"].includes(tg.platform)) return camera.start();
  tg.showScanQrPopup({ text: "Наведите на QR в игре" }, (text) => {
    if (!text.startsWith("AWQ")) return false;
    send(text);
    return true;
  });
});

if (tg) tg.ready();
if (!tg || !tg.initData) status("Эту страницу нужно открывать кнопкой из бота.");
