// Страница проверяющего: ссылка на бота получает ключ из проверочной ссылки.
(() => {
  const check = window.CHECK;
  document.getElementById(check ? "open" : "closed").hidden = false;
  if (check) document.getElementById("bot").href = "https://t.me/" + SITE.bot + "?start=check_" + check.key;
})();
