const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const say = (t) => ($("out").textContent = t);
let order = q.get("order"), tries = 0;

// поле промокода добавляется само, index.html менять не нужно
const promo = document.createElement("input");
promo.type = "text"; promo.id = "promo"; promo.maxLength = 15;
promo.placeholder = "Промокод (если есть)";
($("ok").closest("label") || $("pay")).before(promo);

// пришли по QR: заполняем поля и сокращаем инструкцию
if (q.get("n") && q.get("d")) {
  $("nick").value = q.get("n");
  $("device").value = q.get("d");
  $("short").hidden = false;
  $("full").open = false;
}

async function api(data) {
  // text/plain, чтобы Apps Script принял запрос с другого домена
  const res = await fetch(CONFIG.API_URL, { method: "POST", body: JSON.stringify(data) });
  const out = await res.json();
  if (out.error) throw new Error(out.error);
  return out;
}

async function check() {
  try {
    const r = await api({ action: "status", order });
    if (r.paid) say("Ваш код: " + r.code + "\nСделайте скриншот.");
    else if (r.failed) say("Платёж не прошёл или время вышло. Можно оплатить заново.");
    else if (++tries < 30) { say("Ждём подтверждения оплаты…\nЗаказ " + order); setTimeout(check, 6000); }
    else say("Оплата пока не подтверждена. Обновите страницу позже. Заказ " + order);
  } catch (e) { say(e.message); }
}

$("pay").onclick = async () => {
  if (!$("ok").checked) return say("Отметьте согласие.");
  $("pay").disabled = true;
  say("Подождите…");
  try {
    const r = await api({ action: "create", nick: $("nick").value, device: $("device").value, promo: promo.value });
    if (r.paid) say("Ваш код: " + r.code + "\nСделайте скриншот.");
    else location.href = r.url;
  } catch (e) { say(e.message === "Failed to fetch" ? "Нет связи с сервером. Попробуйте позже." : e.message); }
  $("pay").disabled = false;
};
if (order) check();

$("dl").href = CONFIG.DOWNLOAD;
document.querySelectorAll("[data-tg]").forEach((a) => (a.href = CONFIG.TELEGRAM || "contacts.html"));
if (CONFIG.VIDEO) {
  const v = document.createElement(CONFIG.VIDEO.endsWith(".mp4") ? "video" : "iframe");
  v.src = CONFIG.VIDEO; v.controls = true; v.allowFullscreen = true;
  $("video").append(v);
}
for (const src of CONFIG.PHOTOS) {
  const img = document.createElement("img");
  img.src = src; img.alt = "Скриншот мода"; img.loading = "lazy";
  $("photos").append(img);
}
$("media").hidden = !CONFIG.VIDEO && !CONFIG.PHOTOS.length;
if (CONFIG.REVIEWS.length) {
  $("reviews").textContent = "";
  for (const r of CONFIG.REVIEWS) {
    const p = document.createElement("p"), b = document.createElement("b");
    b.textContent = r.name + ": ";
    p.append(b, r.text);
    $("reviews").append(p);
  }
}

