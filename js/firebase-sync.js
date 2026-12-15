/**
 * Eklavya Public School, Junagadh - Balmela Data & Firebase Sync Layer
 * Crash-proof offline-first sync using Firebase Realtime Database REST API.
 * Note: Login authentication is strictly local (no Firebase Auth).
 */
(function (global) {
  const TOTAL_STALLS = 74;
  // Optional: Paste your Firebase Realtime Database URL here before deploying
  // e.g. "https://your-project-id-default-rtdb.firebaseio.com"
  const HARDCODED_FIREBASE_URL = "";

  const KEYS = {
    DB_URL: "eps_balmela_firebase_url",
    STALLS: "eps_balmela_stalls_v1",
    QUESTIONS: "eps_balmela_questions_v1",
    REVIEWS: "eps_balmela_reviews_v1",
    QUEUE: "eps_balmela_offline_queue_v1",
    BASE_URL: "eps_balmela_review_base_url"
  };

  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getDefaultStalls() {
    const stalls = {};
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const id = String(i);
      stalls[id] = {
        id: i,
        name: "Stall " + String(i).padStart(2, "0"),
        category: "Balmela Exhibition"
      };
    }
    return stalls;
  }

  function getDefaultQuestions() {
    return [
      {
        id: "q_overall",
        text: "How would you rate this stall overall?",
        type: "rating",
        required: true,
        options: []
      },
      {
        id: "q_creativity",
        text: "Creativity & Presentation Quality",
        type: "rating",
        required: true,
        options: []
      },
      {
        id: "q_explanation",
        text: "How clearly did the students explain their stall?",
        type: "choice",
        required: true,
        options: ["Excellent", "Very Good", "Good", "Needs Improvement"]
      },
      {
        id: "q_recommend",
        text: "Would you recommend this stall to other visitors?",
        type: "yesno",
        required: false,
        options: ["Yes", "No"]
      },
      {
        id: "q_comment",
        text: "Share your appreciation or suggestions",
        type: "text",
        required: false,
        options: []
      }
    ];
  }

  function normalizeDbUrl(url) {
    if (!url || typeof url !== "string") return "";
    let clean = url.trim().replace(/\/+$/, "");
    if (!clean) return "";
    if (!/^https:\/\//i.test(clean)) return "";
    return clean;
  }

  function getFirebaseUrl() {
    const stored = safeGet(KEYS.DB_URL, "");
    return normalizeDbUrl(stored || HARDCODED_FIREBASE_URL);
  }

  function setFirebaseUrl(url) {
    const clean = normalizeDbUrl(url);
    safeSet(KEYS.DB_URL, clean);
    return clean;
  }

  function getStalls() {
    const stored = safeGet(KEYS.STALLS, null);
    if (!stored || typeof stored !== "object") {
      const defaults = getDefaultStalls();
      safeSet(KEYS.STALLS, defaults);
      return defaults;
    }
    // Ensure all 74 stalls exist
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const id = String(i);
      if (!stored[id]) {
        stored[id] = { id: i, name: "Stall " + String(i).padStart(2, "0"), category: "Balmela Exhibition" };
      }
    }
    return stored;
  }

  function saveStallsLocal(stalls) {
    safeSet(KEYS.STALLS, stalls);
  }

  function getQuestions() {
    const stored = safeGet(KEYS.QUESTIONS, null);
    if (!Array.isArray(stored) || stored.length === 0) {
      const defaults = getDefaultQuestions();
      safeSet(KEYS.QUESTIONS, defaults);
      return defaults;
    }
    return stored;
  }

  function saveQuestionsLocal(questions) {
    safeSet(KEYS.QUESTIONS, questions);
  }

  function getReviewsLocal() {
    const stored = safeGet(KEYS.REVIEWS, {});
    return stored && typeof stored === "object" ? stored : {};
  }

  function addReviewLocal(stallId, review) {
    const all = getReviewsLocal();
    const key = String(stallId);
    if (!all[key]) all[key] = {};
    all[key][review.id] = review;
    safeSet(KEYS.REVIEWS, all);
  }

  async function fbFetch(path, options = {}) {
    const base = getFirebaseUrl();
    if (!base) return { ok: false, reason: "no_url" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${base}${path}.json`, {
        ...options,
        signal: controller.signal,
        headers: { "Content-Type": "application/json", ...(options.headers || {}) }
      });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, status: res.status };
      const data = await res.json();
      return { ok: true, data };
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, reason: err.name || "network_error" };
    }
  }

  async function submitReview(stallId, reviewObj) {
    const key = String(stallId);
    const id = "rev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const payload = { ...reviewObj, id, stallId: Number(stallId), createdAt: new Date().toISOString() };

    // Always store locally first so data is never lost
    addReviewLocal(key, payload);

    const res = await fbFetch(`/balmela/reviews/${key}/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const queue = safeGet(KEYS.QUEUE, []);
      queue.push({ stallId: key, id, payload });
      safeSet(KEYS.QUEUE, queue);
      return { synced: false, queued: true, payload };
    }
    return { synced: true, queued: false, payload };
  }

  async function flushOfflineQueue() {
    const base = getFirebaseUrl();
    if (!base) return 0;
    const queue = safeGet(KEYS.QUEUE, []);
    if (!Array.isArray(queue) || queue.length === 0) return 0;
    const remaining = [];
    let flushed = 0;
    for (const item of queue) {
      const res = await fbFetch(`/balmela/reviews/${item.stallId}/${item.id}`, {
        method: "PUT",
        body: JSON.stringify(item.payload)
      });
      if (res.ok) flushed++;
      else remaining.push(item);
    }
    safeSet(KEYS.QUEUE, remaining);
    return flushed;
  }

  async function pullPublicConfig() {
    const [qRes, sRes] = await Promise.all([
      fbFetch("/balmela/config/questions"),
      fbFetch("/balmela/config/stalls")
    ]);
    if (qRes.ok && Array.isArray(qRes.data) && qRes.data.length > 0) {
      saveQuestionsLocal(qRes.data);
    }
    if (sRes.ok && sRes.data && typeof sRes.data === "object") {
      saveStallsLocal(sRes.data);
    }
    return { questionsSynced: qRes.ok, stallsSynced: sRes.ok };
  }

  async function pushQuestions(questions) {
    saveQuestionsLocal(questions);
    return await fbFetch("/balmela/config/questions", {
      method: "PUT",
      body: JSON.stringify(questions)
    });
  }

  async function pushStalls(stalls) {
    saveStallsLocal(stalls);
    return await fbFetch("/balmela/config/stalls", {
      method: "PUT",
      body: JSON.stringify(stalls)
    });
  }

  async function pullAllReviews() {
    const res = await fbFetch("/balmela/reviews");
    if (res.ok && res.data && typeof res.data === "object") {
      const local = getReviewsLocal();
      const merged = { ...local };
      Object.keys(res.data).forEach((stallKey) => {
        if (!merged[stallKey]) merged[stallKey] = {};
        const remoteStall = res.data[stallKey];
        if (remoteStall && typeof remoteStall === "object") {
          Object.assign(merged[stallKey], remoteStall);
        }
      });
      safeSet(KEYS.REVIEWS, merged);
      return { ok: true, reviews: merged };
    }
    return { ok: false, reviews: getReviewsLocal() };
  }

  global.BalmelaSync = {
    TOTAL_STALLS,
    KEYS,
    safeGet,
    safeSet,
    escapeHTML,
    getFirebaseUrl,
    setFirebaseUrl,
    getStalls,
    saveStallsLocal,
    getQuestions,
    saveQuestionsLocal,
    getReviewsLocal,
    submitReview,
    flushOfflineQueue,
    pullPublicConfig,
    pushQuestions,
    pushStalls,
    pullAllReviews
  };
})(window);
