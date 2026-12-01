const form = document.getElementById("search-form");
const input = document.getElementById("nickname");
const button = document.getElementById("search-button");
const result = document.getElementById("result");
const serverInfo = document.getElementById("server-info");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const nickname = input.value.trim();
  if (!nickname) return;

  button.disabled = true;
  button.querySelector("span").textContent = "Checking...";
  result.classList.remove("hidden");
  result.innerHTML = '<div class="error">Checking the server player list…</div>';

  try {
    const response = await fetch(`/api/status?nickname=${encodeURIComponent(nickname)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Something went wrong.");

    const match = data.matches[0];
    result.innerHTML = `
      <div class="result-top">
        <div class="result-name">${escapeHtml(nickname)}</div>
        <span class="status ${data.found ? "online" : "offline"}"><i></i>${data.found ? "ONLINE" : "NOT FOUND"}</span>
      </div>
      <div class="result-meta">
        ${data.found ? `
          <span>Player ID <strong>#${match.id}</strong></span>
          <span>Score <strong>${match.score}</strong></span>
          <span>Ping <strong>${match.ping} ms</strong></span>
        ` : `<span>No exact nickname match was found in the server's returned player list.</span>`}
      </div>`;
    renderServer(data.server);
  } catch (error) {
    result.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Search player";
  }
});

function renderServer(server) {
  serverInfo.innerHTML = `
    <div class="server-grid">
      <div class="server-stat"><span>SERVER</span><strong>${escapeHtml(server.hostname || "Unknown")}</strong></div>
      <div class="server-stat"><span>PLAYERS ONLINE</span><strong>${server.players} / ${server.maxPlayers}</strong></div>
      <div class="server-stat"><span>GAMEMODE</span><strong>${escapeHtml(server.gamemode || "Unknown")}</strong></div>
    </div>
    <div class="server-host">${escapeHtml(server.host)}:${server.port}</div>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
