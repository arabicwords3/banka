// Чтение QR: из снимка (несколько размеров и зеркальная картинка) и прямо с камеры.
const SNAPSHOT_TRIES = [[1600, false], [1000, false], [2400, false], [700, false], [1600, true]];
function decodeImage(image, tries = SNAPSHOT_TRIES) {
  if (typeof jsQR !== "function") return null; // сканер ещё загружается
  const width = image.videoWidth || image.width;
  const height = image.videoHeight || image.height;
  for (const [side, mirror] of tries) {
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (mirror) { context.translate(canvas.width, 0); context.scale(-1, 1); }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(pixels.data, pixels.width, pixels.height);
    if (found && found.data.startsWith("AWQ")) return found.data;
  }
  return null;
}
const readQR = async (file) => decodeImage(await createImageBitmap(file));

// Камера на самой странице. Возвращает функцию, которая её выключает.
async function watchCamera(video, onText) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Этот браузер не открывает камеру. Загрузите снимок экрана.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
  } catch (error) {
    throw new Error(error.name === "NotAllowedError"
      ? "Камера не разрешена. Разрешите её в настройках браузера или загрузите снимок экрана."
      : "Камера не найдена или занята. Загрузите снимок экрана.");
  }
  let timer, frame = 0, live = true;
  const stop = () => {
    live = false;
    clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    if (video.srcObject === stream) { video.srcObject = null; video.hidden = true; }
  };
  video.srcObject = stream;
  video.hidden = false;
  video.play().catch(() => {});
  const look = () => {
    if (!live) return;
    // каждый четвёртый кадр проверяется как зеркальный
    const text = video.videoWidth ? decodeImage(video, [[1600, frame++ % 4 === 3]]) : null;
    if (text) { stop(); onText(text); } else timer = setTimeout(look, 150);
  };
  look();
  return stop;
}

// Включить и выключить камеру: нажатие «Закрыть», пока браузер спрашивает разрешение, тоже её выключает.
function cameraScanner(video, onText, say) {
  let current = null, turn = 0;
  const stop = () => { turn++; current?.(); current = null; };
  const start = async () => {
    stop();
    const mine = turn;
    say("Наведите камеру на QR в игре, чтобы он был виден целиком.");
    try {
      const off = await watchCamera(video, onText);
      if (mine === turn) current = off; else off();
    } catch (error) {
      if (mine === turn) say(error.message);
    }
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  return { start, stop };
}
