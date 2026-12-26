// Имя берётся из части адреса после #: она не отправляется на сервер.
let name = "";
try { name = decodeURIComponent(location.hash.slice(1)); } catch { /* испорченная ссылка */ }
document.getElementById("name").textContent = name.slice(0, 30) || "Ученик";
document.getElementById("date").textContent = new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
document.getElementById("print").onclick = () => print();
