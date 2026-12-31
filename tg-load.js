// Скрипт Telegram подключается только внутри Telegram: на обычном сайте медленный или закрытый
// telegram.org не должен задерживать страницу. Telegram сам передаёт данные в адресе при открытии,
// а дальше они лежат в памяти вкладки (так их ищет и сам скрипт).
(() => {
  let inside = /tgWebApp/.test(location.hash);
  try { inside = inside || Boolean(sessionStorage.getItem("__telegram__initParams")); } catch { /* память вкладки закрыта */ }
  if (inside) document.write('<script src="https://telegram.org/js/telegram-web-app.js"><\/script>');
})();
