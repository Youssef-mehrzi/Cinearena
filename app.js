```javascript
const dateInput = document.getElementById("matchDate");
const filterInput = document.getElementById("matchFilter");
const container = document.getElementById("matchesContainer");
const message = document.getElementById("message");
const count = document.getElementById("matchCount");
const refreshButton = document.getElementById("refreshButton");

const today = new Date();

dateInput.value = new Date(
    today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

const liveStatuses = [
    "1H", "HT", "2H", "ET", "P", "LIVE", "INT"
];

const finishedStatuses = [
    "FT", "AET", "PEN"
];

function getGroup(status) {
    if (liveStatuses.includes(status)) return "live";
    if (finishedStatuses.includes(status)) return "finished";
    return "upcoming";
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function renderMatch(match) {
    const group = getGroup(match.status);

    let statusText = group === "live"
        ? "● EN DIRECT"
        : group === "finished"
        ? "TERMINÉ"
        : escapeHTML(match.time || "À VENIR");

    const homeGoals = match.homeGoals ?? "-";
    const awayGoals = match.awayGoals ?? "-";

    return `
        <article class="match-card">

            <div class="league">
                ${match.leagueLogo
                    ? `<img src="${escapeHTML(match.leagueLogo)}" alt="">`
                    : ""}
                <span>
                    ${escapeHTML(match.league)}
                    · ${escapeHTML(match.country)}
                </span>
            </div>

            <div class="teams">

                <div class="team">
                    ${match.homeLogo
                        ? `<img src="${escapeHTML(match.homeLogo)}" alt="">`
                        : ""}
                    ${escapeHTML(match.home)}
                </div>

                <div>
                    <div class="score">
                        ${homeGoals} : ${awayGoals}
                    </div>
                    <div class="status ${group}">
                        ${statusText}
                    </div>
                </div>

                <div class="team">
                    ${match.awayLogo
                        ? `<img src="${escapeHTML(match.awayLogo)}" alt="">`
                        : ""}
                    ${escapeHTML(match.away)}
                </div>

            </div>

            <div class="card-footer">
                <span>${escapeHTML(match.round || "Match")}</span>
                <span>${escapeHTML(match.statusText || "")}</span>
            </div>

        </article>
    `;
}

async function loadMatches() {
    refreshButton.disabled = true;
    container.innerHTML = "";
    message.textContent = "Chargement des matchs...";
    count.textContent = "...";

    try {
        if (!window.ARENA_API_URL ||
            window.ARENA_API_URL.includes("TON-WORKER")) {
            throw new Error("Configure le lien Cloudflare Worker dans config.js.");
        }

        const url = new URL(window.ARENA_API_URL);

        url.searchParams.set("date", dateInput.value);

        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Erreur API");
        }

        let matches = data.matches || [];

        const filter = filterInput.value;

        if (filter !== "all") {
            matches = matches.filter(match =>
                getGroup(match.status) === filter
            );
        }

        count.textContent = matches.length + " MATCH(S)";

        if (matches.length === 0) {
            message.textContent = "Aucun match trouvé.";
            return;
        }

        message.textContent = "";

        container.innerHTML = matches
            .map(renderMatch)
            .join("");

    } catch (error) {
        message.textContent = error.message;
        count.textContent = "Erreur";
    } finally {
        refreshButton.disabled = false;
    }
}

refreshButton.addEventListener("click", loadMatches);
dateInput.addEventListener("change", loadMatches);
filterInput.addEventListener("change", loadMatches);

loadMatches();
```