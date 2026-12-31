// кто уже вошёл, попадает сразу в уроки: лишний экран ему не нужен
if (localStorage.getItem("arwords-token") && !location.search.includes("stay")) location.replace("app.html");
