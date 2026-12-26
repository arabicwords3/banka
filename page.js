// Подставляет значения из config.js в страницу.
const botUrl = SITE.bot ? "https://t.me/" + SITE.bot : "";
for (const el of document.querySelectorAll("[data-site]")) el.textContent = SITE[el.dataset.site];
for (const el of document.querySelectorAll("[data-if]")) el.hidden = !SITE[el.dataset.if];
for (const el of document.querySelectorAll("[data-bot]")) { if (botUrl) el.href = botUrl + (el.dataset.bot ? "?start=" + el.dataset.bot : ""); else el.hidden = true; }
for (const el of document.querySelectorAll("[data-mod]")) el.href = SITE.mod;
