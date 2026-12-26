// Карта курса: крупные номера уроков по разделам. Пройденные на этом устройстве отмечены.
const box = document.getElementById("lessons");
let done = [];
try { done = JSON.parse(localStorage.getItem("arwords-done") || "[]"); } catch { /* отметки не обязательны */ }
const signed = Boolean(localStorage.getItem("arwords-token"));
const { free, trial = free, spans } = window.LESSONS;

// с какого урока начинать
const start = document.createElement("div");
start.className = "row center-row";
for (const [text, number] of [["👂 Ещё не читает — с урока 1", 1], ["📖 Уже читает — с урока 21", 21]]) {
  const button = document.createElement("a");
  button.className = "btn main wide";
  button.href = "lesson.html?n=" + number;
  button.textContent = text;
  start.append(button);
}
const legend = document.createElement("p");
legend.textContent = "Зелёная рамка — бесплатный урок: по несколько в каждой теме.";
box.append(start, legend);

const repeat = document.createElement("a");
repeat.className = "btn gold";
repeat.href = "quiz.html?mode=repeat";
repeat.textContent = "🔁 Повторить слова";
box.append(repeat);

window.LESSONS.sections.forEach((name, s) => {
  const title = document.createElement("h2");
  title.textContent = name + " · " + (spans[s][0] + 1) + "–" + spans[s][1];
  const grid = document.createElement("div");
  grid.className = "lesson-grid";
  window.LESSONS.titles.slice(...spans[s]).forEach((lesson, i) => {
    const number = spans[s][0] + i + 1;
    const tile = document.createElement("a");
    const locked = !free.includes(number) && !signed;
    tile.className = "lesson-tile" + (done.includes(number) ? " done" : "") + (trial.includes(number) ? " free" : "") + (locked ? " locked" : "");
    tile.href = "lesson.html?n=" + number;
    tile.textContent = (locked ? "🔒" : "") + number;
    tile.title = lesson;
    tile.setAttribute("aria-label", "Урок " + number + ". " + lesson);
    grid.append(tile);
  });
  box.append(title, grid);
});
