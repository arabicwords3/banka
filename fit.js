// Экран урока и проверки помещается в окно без прокрутки: сначала плотная раскладка (new.css),
// а что всё равно не влезло, равномерно уменьшается.
window.FIT = (() => {
  const app = window.Telegram && window.Telegram.WebApp;
  // в Telegram видимая высота меньше, чем у окна
  const view = () => Math.min(window.innerHeight, app?.viewportStableHeight || window.innerHeight);
  let card = null, scale = 1, waiting = 0;

  function apply() {
    waiting = 0;
    if (!card?.isConnected) return;
    card.style.zoom = "";
    scale = 1;
    const frame = card.parentElement;
    // после уменьшения строки переносятся иначе, поэтому меряется несколько раз
    for (let step = 0; step < 5; step++) {
      const size = frame.getBoundingClientRect();
      const room = view() - (size.top + window.scrollY) - 6;
      if (size.height <= room + 1) break;
      scale = Math.max(0.45, scale * (room / size.height));
      card.style.zoom = scale;
    }
  }
  const later = () => { if (!waiting) waiting = requestAnimationFrame(apply); };
  const changes = new MutationObserver(later);

  window.addEventListener("resize", later);
  app?.onEvent?.("viewportChanged", later);
  document.addEventListener("load", later, true); // догрузилась картинка
  document.fonts?.ready.then(later);

  return {
    watch(element) {
      card = element;
      changes.disconnect();
      changes.observe(card, { childList: true, subtree: true, characterData: true });
      apply();
    },
    scale: () => scale,
  };
})();
