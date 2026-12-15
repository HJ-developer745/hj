/**
 * Eklavya Public School, Junagadh - Visitor Review Site Logic
 * Strictly visitor-only: no admin controls, no reading other visitors' feedback.
 */
(function () {
  const {
    TOTAL_STALLS,
    escapeHTML,
    setFirebaseUrl,
    getStalls,
    getQuestions,
    submitReview,
    flushOfflineQueue,
    pullPublicConfig
  } = window.BalmelaSync;

  let currentStallId = 1;
  let questions = [];
  let stalls = {};
  let answers = {};

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => el.classList.remove("show"), 3500);
  }

  function parseParams() {
    const params = new URLSearchParams(window.location.search);
    const fb = params.get("fb");
    if (fb) setFirebaseUrl(fb);

    const rawStall = parseInt(params.get("stall"), 10);
    if (!isNaN(rawStall) && rawStall >= 1 && rawStall <= TOTAL_STALLS) {
      currentStallId = rawStall;
    } else {
      currentStallId = 1;
    }
  }

  function renderStallHeader() {
    const stall = stalls[String(currentStallId)] || {
      id: currentStallId,
      name: "Stall " + String(currentStallId).padStart(2, "0"),
      category: "Balmela Exhibition"
    };
    const badge = document.getElementById("stallBadge");
    const title = document.getElementById("stallTitle");
    const cat = document.getElementById("stallCategory");
    const selector = document.getElementById("stallQuickSelect");

    if (badge) badge.textContent = `Stall #${String(stall.id).padStart(2, "0")} of ${TOTAL_STALLS}`;
    if (title) title.textContent = stall.name;
    if (cat) cat.textContent = stall.category || "Balmela Exhibition";
    if (selector) selector.value = String(currentStallId);
  }

  function populateStallSelector() {
    const selector = document.getElementById("stallQuickSelect");
    if (!selector) return;
    let html = "";
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const s = stalls[String(i)] || { id: i, name: "Stall " + String(i).padStart(2, "0") };
      html += `<option value="${i}">#${String(i).padStart(2, "0")} — ${escapeHTML(s.name)}</option>`;
    }
    selector.innerHTML = html;
    selector.value = String(currentStallId);
    selector.addEventListener("change", (e) => {
      currentStallId = Number(e.target.value) || 1;
      renderStallHeader();
    });
  }

  function renderQuestions() {
    const container = document.getElementById("questionsContainer");
    if (!container) return;
    if (!questions.length) {
      container.innerHTML = `<p style="color:var(--muted);">No review questions configured.</p>`;
      return;
    }

    container.innerHTML = questions
      .map((q, idx) => {
        const reqMark = q.required ? `<span class="req-star">*</span>` : "";
        let control = "";

        if (q.type === "rating") {
          const val = Number(answers[q.id] || 0);
          const stars = [1, 2, 3, 4, 5]
            .map(
              (n) =>
                `<button type="button" class="star-btn ${val >= n ? "active" : ""}" data-qid="${escapeHTML(q.id)}" data-val="${n}" aria-label="${n} stars">★</button>`
            )
            .join("");
          control = `<div class="star-group">${stars}</div>`;
        } else if (q.type === "choice" || q.type === "yesno") {
          const opts = q.type === "yesno" ? ["Yes", "No"] : q.options || [];
          const val = answers[q.id] || "";
          control = `<div class="choice-group">${opts
            .map(
              (opt) =>
                `<button type="button" class="choice-pill ${val === opt ? "active" : ""}" data-qid="${escapeHTML(q.id)}" data-val="${escapeHTML(opt)}">${escapeHTML(opt)}</button>`
            )
            .join("")}</div>`;
        } else {
          const val = answers[q.id] || "";
          control = `<textarea class="textarea" rows="3" data-qid="${escapeHTML(q.id)}" placeholder="Write your feedback here...">${escapeHTML(val)}</textarea>`;
        }

        return `
          <div style="margin-bottom: 20px;">
            <label class="form-label">${idx + 1}. ${escapeHTML(q.text)}${reqMark}</label>
            ${control}
          </div>
        `;
      })
      .join("");

    // Bind events
    container.querySelectorAll(".star-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.getAttribute("data-qid");
        const val = Number(btn.getAttribute("data-val"));
        answers[qid] = val;
        renderQuestions();
      });
    });

    container.querySelectorAll(".choice-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.getAttribute("data-qid");
        const val = btn.getAttribute("data-val");
        answers[qid] = val;
        renderQuestions();
      });
    });

    container.querySelectorAll("textarea[data-qid]").forEach((ta) => {
      ta.addEventListener("input", () => {
        answers[ta.getAttribute("data-qid")] = ta.value;
      });
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const submitBtn = document.getElementById("submitReviewBtn");
    const visitorName = (document.getElementById("visitorName")?.value || "").trim() || "Anonymous Visitor";
    const visitorRole = document.getElementById("visitorRole")?.value || "Parent / Guest";

    // Validate required questions
    for (const q of questions) {
      if (q.required) {
        const val = answers[q.id];
        if (val === undefined || val === null || String(val).trim() === "" || val === 0) {
          showToast(`Please answer: "${q.text}"`);
          return;
        }
      }
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Submitting...";
    }

    // Compute overall star average for quick metrics
    const ratingQs = questions.filter((q) => q.type === "rating");
    let ratingSum = 0;
    let ratingCount = 0;
    ratingQs.forEach((q) => {
      const v = Number(answers[q.id]);
      if (v >= 1 && v <= 5) {
        ratingSum += v;
        ratingCount++;
      }
    });
    const avgRating = ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : 5;

    const formattedAnswers = {};
    questions.forEach((q) => {
      formattedAnswers[q.text] = answers[q.id] !== undefined ? answers[q.id] : "";
    });

    const stall = stalls[String(currentStallId)] || { name: `Stall ${currentStallId}` };

    const result = await submitReview(currentStallId, {
      stallName: stall.name,
      visitorName,
      visitorRole,
      avgRating,
      answers: formattedAnswers
    });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Feedback";
    }

    document.getElementById("reviewFormCard").style.display = "none";
    document.getElementById("thankYouCard").style.display = "block";
    const syncNote = document.getElementById("thankYouSyncNote");
    if (syncNote) {
      syncNote.textContent = result.synced
        ? "Your feedback has been safely synced to Eklavya Public School's Balmela server."
        : "Saved safely on your device and queued for automatic sync.";
    }
  }

  function resetForm() {
    answers = {};
    const nameInput = document.getElementById("visitorName");
    if (nameInput) nameInput.value = "";
    document.getElementById("thankYouCard").style.display = "none";
    document.getElementById("reviewFormCard").style.display = "block";
    renderQuestions();
  }

  async function init() {
    parseParams();
    stalls = getStalls();
    questions = getQuestions();
    populateStallSelector();
    renderStallHeader();
    renderQuestions();

    const form = document.getElementById("visitorReviewForm");
    if (form) form.addEventListener("submit", handleSubmit);

    const anotherBtn = document.getElementById("submitAnotherBtn");
    if (anotherBtn) anotherBtn.addEventListener("click", resetForm);

    // Sync latest questions/stalls from Firebase in background without blocking UI
    try {
      await flushOfflineQueue();
      const res = await pullPublicConfig();
      if (res.stallsSynced || res.questionsSynced) {
        stalls = getStalls();
        questions = getQuestions();
        populateStallSelector();
        renderStallHeader();
        renderQuestions();
      }
    } catch (_) {
      // Safe fallback to local defaults
    }
  }

  window.addEventListener("DOMContentLoaded", init);
})();
