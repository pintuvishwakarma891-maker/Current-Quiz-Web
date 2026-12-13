const fallbackDigest = {
  date: "2026-12-13",
  isSample: true,
  items: [],
  quiz: [],
  oneLiners: []
};

const storageKeys = {
  read: "fiveMin.read.v1",
  mastered: "fiveMin.mastered.v1",
  stats: "fiveMin.stats.v1",
  theme: "fiveMin.theme.v1",
  sprint: "fiveMin.sprint.v1"
};
const topicClasses = {
  "Polity": "topic-polity",
  "Economy": "topic-economy",
  "Science & Tech": "topic-science",
  "Environment": "topic-environment",
  "International": "topic-international",
  "Schemes & Awards": "topic-schemes",
  "Sports": "topic-sports"
};
let digest = fallbackDigest;
let currentQuestion = 0;
let answered = false;
let secondsRemaining = 300;
let timerInterval = null;
let sessionCorrect = 0;
let sessionAnswered = 0;

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.warn(`Could not read saved ${key} data.`, error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Could not save ${key} data.`, error);
  }
}

function dailyStorageKey(key) {
  const date = !digest.isSample && /^\d{4}-\d{2}-\d{2}$/.test(digest.date || "") ? digest.date : istDateKey();
  return `${key}.${date}`;
}

function istDateKey(timestamp = Date.now()) {
  return new Date(timestamp + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function updateDate() {
  const date = new Date();
  const formatted = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(date);
  document.getElementById("today-date").textContent = formatted;
  document.getElementById("digest-date").textContent = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(date).toUpperCase();
}

function renderCards() {
  const grid = document.getElementById("digest-grid");
  const filter = document.getElementById("exam-filter").value;
  const readIds = readStorage(dailyStorageKey(storageKeys.read), []);
  const items = digest.items.filter(item => filter === "all" || item.exam === filter || item.exam === "Both");
  document.getElementById("total-count").textContent = digest.items.length;
  if (!items.length) {
    grid.innerHTML = '<div class="empty-state">No stories match this filter just yet.</div>';
  } else {
    grid.innerHTML = items.map(item => {
      const read = readIds.includes(item.id);
      const bullets = item.bullets.map(bullet => `<li>${escapeHtml(bullet)}</li>`).join("");
      const sourceLink = safeExternalLink(item.source_link);
      const source = sourceLink
        ? `<a class="source-link" href="${escapeHtml(sourceLink)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.source || "Source")} <span aria-hidden="true">↗</span></a>`
        : "";
      return `<article class="digest-card${read ? " is-read" : ""}">
        <div class="card-meta"><span class="topic-chip ${topicClasses[item.category] || ""}"><i></i>${escapeHtml(item.category)}</span><span class="exam-label">${escapeHtml(item.exam === "Both" ? "UPSC · SSC" : item.exam)} FOCUS</span></div>
        <h3>${escapeHtml(item.title)}</h3>
        ${source}
        <ul>${bullets}</ul>
        <div class="takeaway"><strong>EXAM EDGE</strong>${escapeHtml(item.takeaway)}</div>
        <button class="mark-read" type="button" data-read-id="${escapeHtml(item.id)}" aria-pressed="${read}"><span class="check" aria-hidden="true">${read ? "✓" : ""}</span>${read ? "Read & retained" : "Mark as read"}</button>
      </article>`;
    }).join("");
  }
  grid.querySelectorAll("[data-read-id]").forEach(button => button.addEventListener("click", toggleRead));
  updateReadProgress();
}

function safeExternalLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function toggleRead(event) {
  const id = event.currentTarget.dataset.readId;
  const readIds = readStorage(dailyStorageKey(storageKeys.read), []);
  const updated = readIds.includes(id) ? readIds.filter(item => item !== id) : [...readIds, id];
  writeStorage(dailyStorageKey(storageKeys.read), updated);
  renderCards();
}

function updateReadProgress() {
  const readIds = readStorage(dailyStorageKey(storageKeys.read), []);
  const count = digest.items.filter(item => readIds.includes(item.id)).length;
  const total = digest.items.length;
  const percent = total ? (count / total) * 100 : 0;
  document.getElementById("read-count").textContent = count;
  document.getElementById("progress-fill").style.width = `${percent}%`;
  document.getElementById("progress-copy").textContent = count === total && total ? "Digest complete. You're on a roll!" : count ? "Nice momentum. Keep it going!" : "Let's make today count.";
}

function renderOneLiners() {
  const masteredIds = readStorage(dailyStorageKey(storageKeys.mastered), []);
  const list = document.getElementById("one-liner-list");
  list.innerHTML = digest.oneLiners.map(item => {
    const mastered = masteredIds.includes(item.id);
    return `<button type="button" class="one-liner-item${mastered ? " mastered" : ""}" data-one-liner-id="${escapeHtml(item.id)}" aria-pressed="${mastered}"><i aria-hidden="true">${mastered ? "✓" : ""}</i><span>${escapeHtml(item.text)}</span></button>`;
  }).join("");
  list.querySelectorAll("[data-one-liner-id]").forEach(button => button.addEventListener("click", toggleOneLiner));
  document.getElementById("one-liner-total").textContent = digest.oneLiners.length;
  updateMasteredCount();
}

function toggleOneLiner(event) {
  const id = event.currentTarget.dataset.oneLinerId;
  const ids = readStorage(dailyStorageKey(storageKeys.mastered), []);
  writeStorage(dailyStorageKey(storageKeys.mastered), ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  renderOneLiners();
}

function updateMasteredCount() {
  const ids = readStorage(dailyStorageKey(storageKeys.mastered), []);
  const count = digest.oneLiners.filter(item => ids.includes(item.id)).length;
  document.getElementById("mastered-count").textContent = count;
}

function renderQuestion() {
  const question = digest.quiz[currentQuestion];
  if (!question) return renderQuizComplete();
  answered = false;
  document.getElementById("quiz-count").textContent = `${digest.quiz.length} QUESTIONS`;
  document.getElementById("question-number").textContent = `QUESTION ${currentQuestion + 1} / ${digest.quiz.length}`;
  document.getElementById("quiz-progress-text").textContent = `${sessionAnswered} answered`;
  document.getElementById("quiz-progress-fill").style.width = `${(currentQuestion / digest.quiz.length) * 100}%`;
  document.getElementById("question-content").innerHTML = `<h3>${escapeHtml(question.question)}</h3><div class="options-list">${question.options.map((option, index) => `<button type="button" class="answer-option" data-answer="${index}"><span class="option-key">${index + 1}</span><span>${escapeHtml(option)}</span></button>`).join("")}</div>`;
  document.querySelectorAll("[data-answer]").forEach(button => button.addEventListener("click", () => submitAnswer(Number(button.dataset.answer))));
  const feedback = document.getElementById("feedback");
  feedback.hidden = true;
  feedback.className = "feedback";
  document.getElementById("next-question").disabled = true;
  document.getElementById("next-question").innerHTML = currentQuestion === digest.quiz.length - 1 ? "See my score <span aria-hidden=\"true\">→</span>" : "Next question <span aria-hidden=\"true\">→</span>";
}

function submitAnswer(selected) {
  if (answered) return;
  const question = digest.quiz[currentQuestion];
  answered = true;
  sessionAnswered++;
  const correct = selected === question.answer;
  if (correct) sessionCorrect++;
  const stats = readStorage(storageKeys.stats, { correct: 0, answered: 0, streak: 0, lastQuizDate: "" });
  stats.answered++;
  if (correct) stats.correct++;
  writeStorage(storageKeys.stats, stats);
  document.querySelectorAll("[data-answer]").forEach((button, index) => {
    button.disabled = true;
    if (index === question.answer) button.classList.add("correct");
    else if (index === selected) button.classList.add("incorrect");
  });
  const feedback = document.getElementById("feedback");
  feedback.hidden = false;
  feedback.classList.toggle("wrong", !correct);
  feedback.innerHTML = `<strong>${correct ? "That's it! ✦" : "Not quite — here's the key."}</strong> ${escapeHtml(question.explanation)}`;
  document.getElementById("next-question").disabled = false;
  document.getElementById("quiz-progress-text").textContent = `${sessionAnswered} answered`;
  updateQuizStats();
}

function renderQuizComplete() {
  const stats = readStorage(storageKeys.stats, { correct: 0, answered: 0, streak: 0, lastQuizDate: "" });
  const percent = sessionAnswered ? Math.round((sessionCorrect / sessionAnswered) * 100) : 0;
  document.getElementById("question-number").textContent = "SPRINT COMPLETE";
  document.getElementById("quiz-progress-text").textContent = `${sessionAnswered} answered`;
  document.getElementById("quiz-progress-fill").style.width = "100%";
  document.getElementById("question-content").innerHTML = `<div class="quiz-result"><div class="result-burst">✳</div><h3>You showed up. That's the win.</h3><p>You got <strong>${sessionCorrect} / ${sessionAnswered}</strong> right (${percent}%).${percent === 100 ? " Clean sweep — iconic." : " Every answer is a step forward."}</p><button class="button button-violet" id="restart-quiz" type="button">Run it back <span aria-hidden="true">↻</span></button></div>`;
  document.getElementById("restart-quiz").addEventListener("click", restartQuiz);
  document.getElementById("feedback").hidden = true;
  document.getElementById("next-question").disabled = true;
  document.getElementById("next-question").innerHTML = "Sprint complete ✓";
  if (digest.quiz.length && sessionAnswered === digest.quiz.length) recordQuizStreak(stats);
  updateQuizStats();
}

function recordQuizStreak(stats) {
  const today = istDateKey();
  if (stats.lastQuizDate !== today) {
    const previous = istDateKey(Date.now() - 86400000);
    stats.streak = stats.lastQuizDate === previous ? stats.streak + 1 : 1;
    stats.lastQuizDate = today;
    writeStorage(storageKeys.stats, stats);
  }
}

function restartQuiz() {
  currentQuestion = 0;
  sessionCorrect = 0;
  sessionAnswered = 0;
  renderQuestion();
}

function updateQuizStats() {
  const stats = readStorage(storageKeys.stats, { correct: 0, answered: 0, streak: 0, lastQuizDate: "" });
  const accuracy = stats.answered ? `${Math.round((stats.correct / stats.answered) * 100)}%` : "—";
  document.getElementById("accuracy-stat").textContent = accuracy;
  document.getElementById("quiz-streak-stat").innerHTML = `${stats.streak} <span>✦</span>`;
  document.getElementById("streak-count").textContent = stats.streak;
}

function setTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark");
  document.getElementById("theme-toggle").setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
}

function startTimer() {
  const button = document.getElementById("timer-toggle");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    button.textContent = "Resume";
    button.setAttribute("aria-label", "Resume five-minute sprint");
    return;
  }
  button.textContent = "Pause";
  button.setAttribute("aria-label", "Pause five-minute sprint");
  timerInterval = setInterval(() => {
    secondsRemaining--;
    const minutes = String(Math.floor(secondsRemaining / 60)).padStart(2, "0");
    const seconds = String(secondsRemaining % 60).padStart(2, "0");
    document.getElementById("timer-display").textContent = `${minutes}:${seconds}`;
    if (secondsRemaining <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      button.textContent = "Again";
      button.setAttribute("aria-label", "Restart five-minute sprint");
    }
    writeStorage(storageKeys.sprint, secondsRemaining);
  }, 1000);
}

async function loadDigest() {
  try {
    const response = await fetch("news.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Digest request failed with status ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items) || !data.items.length || !Array.isArray(data.quiz) || !data.quiz.length || !Array.isArray(data.oneLiners)) throw new Error("Digest JSON is missing a required list.");
    digest = data;
  } catch (error) {
    console.warn("Using the built-in sample digest because news.json could not be loaded.", error);
    digest = { ...fallbackDigest, ...sampleDigest };
  }
  document.getElementById("source-note").textContent = digest.isSample ? "Sample study material · Always verify latest facts from official sources." : `Updated ${digest.date || "today"} · Always verify latest facts from official sources.`;
  renderCards();
  renderQuestion();
  renderOneLiners();
}

const sampleDigest = {
  date: "2026-12-13",
  isSample: true,
  items: [
    { id: "polity-fallback", category: "Polity", exam: "UPSC", title: "Fiscal federalism: who does what?", bullets: ["The Constitution distributes legislative and financial powers between the Union and states.", "The Finance Commission recommends how divisible tax proceeds are shared.", "Local bodies receive support through state finance commissions and grants."], takeaway: "Revise Articles 280 and 243I, plus the role of the Finance Commission." },
    { id: "economy-fallback", category: "Economy", exam: "Both", title: "Inflation, in the policy toolkit", bullets: ["The RBI uses the policy repo rate under India's flexible inflation-targeting framework.", "The Monetary Policy Committee has six members.", "Headline CPI includes food and fuel; core measures commonly exclude them."], takeaway: "Know the MPC's composition, mandate and the difference between CPI and WPI." },
    { id: "science-fallback", category: "Science & Tech", exam: "Both", title: "How a satellite stays in orbit", bullets: ["A satellite remains in orbit when its forward velocity and Earth's gravity balance in free fall.", "Low Earth orbit generally extends to about 2,000 km.", "Geostationary satellites orbit above the equator and match Earth's rotation."], takeaway: "Compare LEO, polar and geostationary orbits by altitude, period and use." },
    { id: "environment-fallback", category: "Environment", exam: "UPSC", title: "Wetlands: nature's water filters", bullets: ["Wetlands store water, moderate floods and provide habitat.", "The Ramsar Convention is an intergovernmental treaty for wetland conservation.", "India's Wetlands Rules were notified in 2017."], takeaway: "Remember the Ramsar Convention (1971) and the wise-use principle." },
    { id: "international-fallback", category: "International", exam: "Both", title: "The UN and its principal organs", bullets: ["The United Nations was founded in 1945 and has six principal organs.", "The Security Council has 15 members.", "The ICJ is the UN's principal judicial organ, based in The Hague."], takeaway: "Memorise the six organs and distinguish the ICJ from the ICC." },
    { id: "schemes-fallback", category: "Schemes & Awards", exam: "SSC", title: "Direct Benefit Transfer basics", bullets: ["DBT transfers eligible benefits directly to beneficiaries' bank accounts.", "The approach aims to reduce intermediaries and improve transparency.", "Aadhaar may be used for verification where programme rules allow."], takeaway: "For exams, connect DBT with JAM: Jan Dhan, Aadhaar and Mobile." }
  ],
  quiz: [
    { id: "fq1", question: "Which Article provides for the constitution of the Finance Commission?", options: ["Article 263", "Article 280", "Article 324", "Article 356"], answer: 1, explanation: "Article 280 provides for a Finance Commission, normally constituted by the President every five years or earlier." },
    { id: "fq2", question: "How many members are there in India's Monetary Policy Committee?", options: ["Four", "Five", "Six", "Eight"], answer: 2, explanation: "The MPC has six members: three from the RBI and three appointed by the Central Government." },
    { id: "fq3", question: "The Ramsar Convention is primarily concerned with the conservation of…", options: ["Deserts", "Wetlands", "Mountain glaciers", "Coral reefs"], answer: 1, explanation: "The Ramsar Convention is an international treaty for the conservation and wise use of wetlands." },
    { id: "fq4", question: "Where is the International Court of Justice headquartered?", options: ["Geneva", "New York", "Vienna", "The Hague"], answer: 3, explanation: "The ICJ is based at the Peace Palace in The Hague, Netherlands." },
    { id: "fq5", question: "In the JAM trinity, what does the letter 'M' stand for?", options: ["Microfinance", "Mobile", "Monetary policy", "Market access"], answer: 1, explanation: "JAM stands for Jan Dhan, Aadhaar and Mobile." }
  ],
  oneLiners: [
    { id: "fol1", text: "Finance Commission — Article 280 of the Constitution." },
    { id: "fol2", text: "Ramsar Convention — adopted in 1971; wetlands conservation." },
    { id: "fol3", text: "ICJ — principal judicial organ of the UN; seat at The Hague." },
    { id: "fol4", text: "India's MPC — six members under the RBI Act, 1934." }
  ]
};

document.getElementById("exam-filter").addEventListener("change", renderCards);
document.getElementById("next-question").addEventListener("click", () => {
  if (!answered) return;
  currentQuestion++;
  renderQuestion();
});
document.getElementById("theme-toggle").addEventListener("click", () => {
  const theme = document.body.classList.contains("dark") ? "light" : "dark";
  setTheme(theme);
  writeStorage(storageKeys.theme, theme);
});
document.getElementById("timer-toggle").addEventListener("click", () => {
  if (secondsRemaining === 0) {
    secondsRemaining = 300;
    document.getElementById("timer-display").textContent = "05:00";
  }
  startTimer();
});
document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,textarea,select,button")) return;
  if (/^[1-4]$/.test(event.key) && !answered && digest.quiz[currentQuestion]) submitAnswer(Number(event.key) - 1);
});

updateDate();
setTheme(readStorage(storageKeys.theme, "light"));
const savedSeconds = readStorage(storageKeys.sprint, 300);
if (Number.isInteger(savedSeconds) && savedSeconds >= 0 && savedSeconds <= 300) {
  secondsRemaining = savedSeconds;
  document.getElementById("timer-display").textContent = `${String(Math.floor(secondsRemaining / 60)).padStart(2, "0")}:${String(secondsRemaining % 60).padStart(2, "0")}`;
}
updateQuizStats();
loadDigest();
