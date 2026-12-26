const tg = window.Telegram && window.Telegram.WebApp;
const status = (text) => { document.getElementById("status").textContent = text; };
let busy = false;

async function send(text) {
  if (busy) return;
  busy = true;
  status("Отправляю…");
  try {
    // text/plain: Apps Script принимает такой запрос без предварительной проверки CORS
    const response = await fetch(SITE.api, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ initData: tg.initData, qr: text }),
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error);
    status("Готово. Ответ придёт в чат.");
    setTimeout(() => tg.close(), 1200);
  } catch (error) {
    status(error.message || "Не получилось отправить. Попробуйте ещё раз.");
    busy = false;
  }
}

for (const input of document.querySelectorAll("input[type=file]")) {
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    status("Читаю QR…");
    const text = await readQR(file).catch(() => null);
    if (text) send(text);
    else status("QR не найден. Сделайте снимок, где код виден целиком.");
  });
}

document.getElementById("camera").addEventListener("click", () => {
  if (!tg || !tg.isVersionAtLeast("6.4")) return status("Камера здесь недоступна: выберите снимок экрана.");
  tg.showScanQrPopup({ text: "Наведите на QR в игре" }, (text) => {
    if (!text.startsWith("AWQ")) return false;
    send(text);
    return true;
  });
});

if (tg) tg.ready();
if (!tg || !tg.initData) status("Эту страницу нужно открывать кнопкой из бота.");
