// Подставляет значения из config.js в страницу.
const botUrl = SITE.bot ? "https://t.me/" + SITE.bot : "";
for (const el of document.querySelectorAll("[data-site]")) el.textContent = SITE[el.dataset.site];
// цена одна, в таблице бота; число из config.js показывается, только если бот не ответил
const priceSpots = document.querySelectorAll('[data-site="price"]');
if (priceSpots.length && SITE.api) {
  const show = (value) => priceSpots.forEach((el) => { el.textContent = value; });
  const known = localStorage.getItem("arwords-price");
  show(known || "…");
  fetch(SITE.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ web: "price" }) })
    .then((response) => response.json())
    .then((data) => { if (!(data.price > 0)) throw new Error("нет цены"); localStorage.setItem("arwords-price", data.price); show(data.price); })
    .catch(() => show(known || SITE.price));
}
for (const el of document.querySelectorAll("[data-if]")) el.hidden = !SITE[el.dataset.if];
for (const el of document.querySelectorAll("[data-bot]")) { if (botUrl) el.href = botUrl + (el.dataset.bot ? "?start=" + el.dataset.bot : ""); else el.hidden = true; }
for (const el of document.querySelectorAll("[data-mod]")) el.href = SITE.mod;
