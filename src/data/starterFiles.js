export const starterFiles = {
  "index.html": {
    language: "html",
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My CodeSync Project</title>
</head>
<body>
  <main class="card">
    <div class="badge">✦ YOUR FIRST PROJECT</div>
    <h1>Hello, <span>CodeSync!</span></h1>
    <p>Edit this HTML, CSS and JavaScript, then press Run.</p>
    <button id="helloButton">Click me</button>
    <p id="message" aria-live="polite"></p>
  </main>
  <script src="script.js"></script>
</body>
</html>`
  },
  "style.css": {
    language: "css",
    content: `* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: Inter, Arial, sans-serif;
  color: #172033;
  background: linear-gradient(135deg, #e9f1ff, #f7edff);
}

.card {
  width: min(90%, 560px);
  padding: 48px;
  border-radius: 24px;
  background: white;
  box-shadow: 0 24px 70px #24345b20;
}

.badge {
  color: #6655e8;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1.5px;
}

h1 {
  font-size: clamp(32px, 6vw, 52px);
  margin: 18px 0 12px;
}

h1 span {
  color: #715cf2;
}

p {
  line-height: 1.7;
  color: #68738a;
}

button {
  border: 0;
  border-radius: 12px;
  padding: 13px 20px;
  color: white;
  background: #715cf2;
  font-weight: 700;
  cursor: pointer;
}

button:hover {
  background: #5b47dc;
}`
  },
  "script.js": {
    language: "javascript",
    content: `const button = document.querySelector("#helloButton");
const message = document.querySelector("#message");

button.addEventListener("click", () => {
  message.textContent = "Great job — you just ran JavaScript! 🚀";
});`
  }
};