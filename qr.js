// Чтение QR с фото или снимка экрана: несколько размеров и зеркальная картинка.
function decodeImage(image) {
  for (const [side, mirror] of [[1600, false], [1000, false], [2400, false], [700, false], [1600, true]]) {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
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
