/**
 * Eklavya Public School, Junagadh - Admin Dashboard Logic
 * Local Login (eklf@bm.com / Eklf2026) - NOT connected to Firebase Auth.
 * Firebase is used strictly for data sync (questions, stall names, reviews).
 */
(function () {
  const ADMIN_EMAIL = "eklf@bm.com";
  const ADMIN_PASS = "Eklf2026";
  const SESSION_KEY = "eps_balmela_admin_session";

  const {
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
    pushQuestions,
    pushStalls,
    pullPublicConfig,
    pullAllReviews
  } = window.BalmelaSync;

  let stalls = {};
  let questions = [];
  let reviews = {};
  let activeTab = "data";
  let selectedStallForModal = null;

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => el.classList.remove("show"), 3500);
  }

  function isLoggedIn() {
    try {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setLoggedIn(val) {
    try {
      if (val) sessionStorage.setItem(SESSION_KEY, "1");
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function getDefaultReviewBaseUrl() {
    const saved = safeGet(KEYS.BASE_URL, "");
    if (saved) return saved;
    try {
      const loc = window.location;
      if (loc.protocol.startsWith("http")) {
        return loc.href.replace(/admin\.html.*$/i, "review.html");
      }
    } catch (_) {}
    return "https://your-school-site.web.app/review.html";
  }

  function getStallReviewsArray(stallId) {
    const obj = reviews[String(stallId)];
    if (!obj || typeof obj !== "object") return [];
    return Object.values(obj).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  function getAllReviewsFlat() {
    const list = [];
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const arr = getStallReviewsArray(i);
      arr.forEach((r) => list.push(r));
    }
    return list;
  }

  // ---- Excel Export Helpers (SheetJS + JSZip) ----
  function buildStallWorksheetData(stallId) {
    const stall = stalls[String(stallId)] || { id: stallId, name: `Stall ${stallId}` };
    const arr = getStallReviewsArray(stallId);
    if (arr.length === 0) {
      return [
        {
          "Stall #": stallId,
          "Stall Name": stall.name,
          "Visitor Name": "No reviews yet",
          "Visitor Type": "-",
          "Avg Rating": "-",
          "Submitted At": "-"
        }
      ];
    }
    return arr.map((r) => {
      const row = {
        "Stall #": stallId,
        "Stall Name": stall.name,
        "Visitor Name": r.visitorName || "Anonymous",
        "Visitor Type": r.visitorRole || "Guest",
        "Avg Rating": r.avgRating || "",
        "Submitted At": r.createdAt ? new Date(r.createdAt).toLocaleString() : ""
      };
      if (r.answers && typeof r.answers === "object") {
        Object.keys(r.answers).forEach((qText) => {
          row[qText] = r.answers[qText];
        });
      }
      return row;
    });
  }

  function exportSingleStallExcel(stallId) {
    if (typeof XLSX === "undefined") {
      showToast("Excel library still loading. Please try again.");
      return;
    }
    const rows = buildStallWorksheetData(stallId);
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const pad = String(stallId).padStart(2, "0");
    XLSX.utils.book_append_sheet(wb, ws, `Stall_${pad}`);
    XLSX.writeFile(wb, `Eklavya_Balmela_Stall_${pad}_Feedback.xlsx`);
    showToast(`Exported Stall #${pad} Excel file!`);
  }

  async function exportAll74SeparateExcelsZip() {
    if (typeof XLSX === "undefined" || typeof JSZip === "undefined") {
      showToast("Excel/ZIP libraries still loading. Please try again.");
      return;
    }
    const zip = new JSZip();
    const folder = zip.folder("Eklavya_Balmela_74_Stalls_Excel");
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const rows = buildStallWorksheetData(i);
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      const pad = String(i).padStart(2, "0");
      XLSX.utils.book_append_sheet(wb, ws, `Stall_${pad}`);
      const wbOut = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      folder.file(`Stall_${pad}_Feedback.xlsx`, wbOut);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Eklavya_Balmela_74_Stalls_Individual_Excels.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Downloaded ZIP with 74 separate Stall Excel files!");
  }

  function exportMasterExcel() {
    if (typeof XLSX === "undefined") {
      showToast("Excel library still loading. Please try again.");
      return;
    }
    const summaryRows = [];
    const allReviewRows = [];

    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const stall = stalls[String(i)] || { id: i, name: `Stall ${i}`, category: "Balmela" };
      const arr = getStallReviewsArray(i);
      const avg =
        arr.length > 0
          ? Number((arr.reduce((s, r) => s + (Number(r.avgRating) || 0), 0) / arr.length).toFixed(2))
          : 0;
      summaryRows.push({
        "Stall #": i,
        "Stall Name": stall.name,
        "Category": stall.category || "",
        "Total Reviews": arr.length,
        "Average Rating": arr.length > 0 ? avg : "N/A"
      });
      if (arr.length > 0) {
        buildStallWorksheetData(i).forEach((row) => allReviewRows.push(row));
      }
    }

    if (allReviewRows.length === 0) {
      allReviewRows.push({ Info: "No visitor reviews submitted yet." });
    }

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    const wsAll = XLSX.utils.json_to_sheet(allReviewRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, "74_Stalls_Summary");
    XLSX.utils.book_append_sheet(wb, wsAll, "All_Reviews_Combined");
    XLSX.writeFile(wb, "Eklavya_Balmela_Master_All_74_Stalls.xlsx");
    showToast("Exported Master Excel file with all 74 stalls!");
  }

  // ---- Rendering ----
  function renderKPIs() {
    const all = getAllReviewsFlat();
    const total = all.length;
    const avg =
      total > 0 ? (all.reduce((s, r) => s + (Number(r.avgRating) || 0), 0) / total).toFixed(2) : "—";
    let activeStalls = 0;
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      if (getStallReviewsArray(i).length > 0) activeStalls++;
    }
    const dbUrl = getFirebaseUrl();

    document.getElementById("kpiTotalReviews").textContent = total;
    document.getElementById("kpiAvgRating").textContent = total > 0 ? `${avg} ★` : "—";
    document.getElementById("kpiActiveStalls").textContent = `${activeStalls} / ${TOTAL_STALLS}`;
    document.getElementById("kpiSyncStatus").textContent = dbUrl ? "Connected" : "Local Only";
    document.getElementById("kpiSyncStatus").style.color = dbUrl ? "var(--success)" : "var(--saffron)";
  }

  function renderDataTab() {
    const search = (document.getElementById("stallSearchInput")?.value || "").toLowerCase().trim();
    const tbody = document.getElementById("stallsDataBody");
    if (!tbody) return;

    let html = "";
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const stall = stalls[String(i)] || { id: i, name: `Stall ${i}`, category: "Balmela" };
      const label = `Stall #${String(i).padStart(2, "0")} ${stall.name} ${stall.category}`.toLowerCase();
      if (search && !label.includes(search)) continue;

      const arr = getStallReviewsArray(i);
      const avg =
        arr.length > 0
          ? (arr.reduce((s, r) => s + (Number(r.avgRating) || 0), 0) / arr.length).toFixed(2) + " ★"
          : "—";

      html += `
        <tr>
          <td><strong>#${String(i).padStart(2, "0")}</strong></td>
          <td>${escapeHTML(stall.name)}</td>
          <td><span style="color:var(--muted); font-size:0.82rem;">${escapeHTML(stall.category || "Balmela")}</span></td>
          <td><strong>${arr.length}</strong></td>
          <td>${avg}</td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-outline btn-sm view-stall-btn" data-stall="${i}">View (${arr.length})</button>
            <button type="button" class="btn btn-success btn-sm export-stall-btn" data-stall="${i}">Excel (.xlsx)</button>
          </td>
        </tr>
      `;
    }
    tbody.innerHTML = html || `<tr><td colspan="6" style="text-align:center; color:var(--muted);">No matching stalls found.</td></tr>`;

    tbody.querySelectorAll(".export-stall-btn").forEach((btn) => {
      btn.addEventListener("click", () => exportSingleStallExcel(Number(btn.getAttribute("data-stall"))));
    });
    tbody.querySelectorAll(".view-stall-btn").forEach((btn) => {
      btn.addEventListener("click", () => openStallReviewsModal(Number(btn.getAttribute("data-stall"))));
    });
  }

  function openStallReviewsModal(stallId) {
    selectedStallForModal = stallId;
    const stall = stalls[String(stallId)] || { name: `Stall ${stallId}` };
    const arr = getStallReviewsArray(stallId);
    const modal = document.getElementById("reviewsModal");
    const title = document.getElementById("modalStallTitle");
    const body = document.getElementById("modalReviewsBody");

    title.textContent = `Stall #${String(stallId).padStart(2, "0")} — ${stall.name} (${arr.length} reviews)`;
    if (arr.length === 0) {
      body.innerHTML = `<p style="color:var(--muted);">No reviews submitted for this stall yet.</p>`;
    } else {
      body.innerHTML = arr
        .map((r) => {
          const ansHtml = r.answers
            ? Object.entries(r.answers)
                .map(([k, v]) => `<div style="font-size:0.84rem; margin-top:4px;"><strong>${escapeHTML(k)}:</strong> ${escapeHTML(v)}</div>`)
                .join("")
            : "";
          return `
            <div style="border:1px solid var(--border); border-radius:10px; padding:12px; margin-bottom:10px; background:#f8fafc;">
              <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:6px;">
                <strong>${escapeHTML(r.visitorName || "Anonymous")} (${escapeHTML(r.visitorRole || "Guest")})</strong>
                <span style="color:#ca8a04; font-weight:700;">${escapeHTML(r.avgRating)} ★</span>
              </div>
              ${ansHtml}
              <div style="font-size:0.75rem; color:var(--muted); margin-top:6px;">${r.createdAt ? new Date(r.createdAt).toLocaleString() : ""}</div>
            </div>
          `;
        })
        .join("");
    }
    modal.style.display = "flex";
  }

  function renderQRTab() {
    const grid = document.getElementById("qrGrid");
    const baseInput = document.getElementById("qrBaseUrlInput");
    if (!grid || !baseInput) return;

    const baseUrl = baseInput.value.trim() || getDefaultReviewBaseUrl();
    safeSet(KEYS.BASE_URL, baseUrl);
    const fbUrl = getFirebaseUrl();
    const search = (document.getElementById("qrSearchInput")?.value || "").toLowerCase().trim();

    grid.innerHTML = "";
    for (let i = 1; i <= TOTAL_STALLS; i++) {
      const stall = stalls[String(i)] || { id: i, name: `Stall ${i}`, category: "Balmela" };
      const matchStr = `${i} ${stall.name} ${stall.category}`.toLowerCase();
      if (search && !matchStr.includes(search)) continue;

      const sep = baseUrl.includes("?") ? "&" : "?";
      let targetUrl = `${baseUrl}${sep}stall=${i}`;
      if (fbUrl) targetUrl += `&fb=${encodeURIComponent(fbUrl)}`;

      const card = document.createElement("div");
      card.className = "qr-card";
      card.innerHTML = `
        <div style="font-size:0.74rem; font-weight:800; color:var(--saffron); text-transform:uppercase; letter-spacing:0.05em;">
          Eklavya Public School, Junagadh
        </div>
        <div style="font-weight:800; font-size:1rem; color:var(--navy-dark);">
          Stall #${String(i).padStart(2, "0")} — ${escapeHTML(stall.name)}
        </div>
        <div class="qr-box" id="qrBox_${i}"></div>
        <div style="font-size:0.75rem; color:var(--muted);">Scan to Rate &amp; Review</div>
        <div class="no-print" style="display:flex; gap:6px; width:100%; margin-top:4px;">
          <input type="text" class="input stall-name-edit" data-stall="${i}" value="${escapeHTML(stall.name)}" style="padding:6px 8px; font-size:0.8rem;" title="Edit stall name" />
          <button type="button" class="btn btn-outline btn-sm dl-qr-btn" data-stall="${i}" title="Download QR PNG">PNG</button>
        </div>
      `;
      grid.appendChild(card);

      if (typeof QRCode !== "undefined") {
        new QRCode(document.getElementById(`qrBox_${i}`), {
          text: targetUrl,
          width: 148,
          height: 148,
          colorDark: "#0f1f36",
          colorLight: "#ffffff",
          correctLevel: QRCode.CorrectLevel.M
        });
      }
    }

    grid.querySelectorAll(".stall-name-edit").forEach((inp) => {
      inp.addEventListener("change", async () => {
        const sid = inp.getAttribute("data-stall");
        stalls[sid].name = inp.value.trim() || `Stall ${sid}`;
        saveStallsLocal(stalls);
        await pushStalls(stalls);
        renderQRTab();
        renderDataTab();
        showToast(`Updated Stall #${sid} name & synced!`);
      });
    });

    grid.querySelectorAll(".dl-qr-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-stall");
        const box = document.getElementById(`qrBox_${sid}`);
        const canvas = box?.querySelector("canvas");
        const img = box?.querySelector("img");
        const dataUrl = canvas ? canvas.toDataURL("image/png") : img?.src;
        if (!dataUrl) {
          showToast("QR image not ready yet.");
          return;
        }
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `Stall_${String(sid).padStart(2, "0")}_QR.png`;
        a.click();
      });
    });
  }

  function renderQuestionsTab() {
    const list = document.getElementById("questionsBuilderList");
    if (!list) return;
    if (questions.length === 0) {
      list.innerHTML = `<p style="color:var(--muted);">No questions yet. Add one below.</p>`;
      return;
    }
    list.innerHTML = questions
      .map(
        (q, idx) => `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:12px 14px; border:1px solid var(--border); border-radius:12px; margin-bottom:10px; background:#f8fafc;">
        <div style="flex:1; min-width:220px;">
          <div style="font-weight:700; color:var(--navy-dark);">${idx + 1}. ${escapeHTML(q.text)} ${q.required ? '<span style="color:var(--danger);">*</span>' : ""}</div>
          <div style="font-size:0.8rem; color:var(--muted); margin-top:2px;">
            Type: <strong>${escapeHTML(q.type)}</strong>
            ${q.options && q.options.length ? " | Options: " + escapeHTML(q.options.join(", ")) : ""}
          </div>
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn btn-outline btn-sm q-up-btn" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn btn-outline btn-sm q-down-btn" data-idx="${idx}" ${idx === questions.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="btn btn-danger btn-sm q-del-btn" data-idx="${idx}">Delete</button>
        </div>
      </div>
    `
      )
      .join("");

    list.querySelectorAll(".q-up-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const i = Number(b.getAttribute("data-idx"));
        [questions[i - 1], questions[i]] = [questions[i], questions[i - 1]];
        saveQuestionsLocal(questions);
        await pushQuestions(questions);
        renderQuestionsTab();
      })
    );
    list.querySelectorAll(".q-down-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const i = Number(b.getAttribute("data-idx"));
        [questions[i + 1], questions[i]] = [questions[i], questions[i + 1]];
        saveQuestionsLocal(questions);
        await pushQuestions(questions);
        renderQuestionsTab();
      })
    );
    list.querySelectorAll(".q-del-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const i = Number(b.getAttribute("data-idx"));
        questions.splice(i, 1);
        saveQuestionsLocal(questions);
        await pushQuestions(questions);
        renderQuestionsTab();
        showToast("Question removed & synced.");
      })
    );
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === tab);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.style.display = p.id === `panel_${tab}` ? "block" : "none";
    });
    if (tab === "qr") renderQRTab();
    if (tab === "questions") renderQuestionsTab();
    if (tab === "data") renderDataTab();
  }

  async function syncFromFirebase() {
    showToast("Syncing with Firebase...");
    await pullPublicConfig();
    const res = await pullAllReviews();
    stalls = getStalls();
    questions = getQuestions();
    reviews = res.reviews;
    renderKPIs();
    renderDataTab();
    renderQuestionsTab();
    showToast(res.ok ? "Synced all reviews & config from Firebase!" : "Loaded local data (configure Firebase URL to sync cloud).");
  }

  function initDashboard() {
    document.getElementById("loginScreen").style.display = "none";
    document.getElementById("adminDashboard").style.display = "block";

    stalls = getStalls();
    questions = getQuestions();
    reviews = getReviewsLocal();

    const baseInput = document.getElementById("qrBaseUrlInput");
    if (baseInput) baseInput.value = getDefaultReviewBaseUrl();

    const fbInput = document.getElementById("firebaseUrlInput");
    if (fbInput) fbInput.value = getFirebaseUrl();

    renderKPIs();
    switchTab("data");
    syncFromFirebase();
  }

  function bindEvents() {
    const loginForm = document.getElementById("adminLoginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const email = (document.getElementById("loginEmail")?.value || "").trim().toLowerCase();
        const pass = document.getElementById("loginPassword")?.value || "";
        const errEl = document.getElementById("loginError");
        if (email === ADMIN_EMAIL && pass === ADMIN_PASS) {
          if (errEl) errEl.style.display = "none";
          setLoggedIn(true);
          initDashboard();
        } else {
          if (errEl) {
            errEl.textContent = "Invalid email or password. Please check your credentials.";
            errEl.style.display = "block";
          }
        }
      });
    }

    document.getElementById("logoutBtn")?.addEventListener("click", () => {
      setLoggedIn(false);
      document.getElementById("adminDashboard").style.display = "none";
      document.getElementById("loginScreen").style.display = "flex";
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    document.getElementById("stallSearchInput")?.addEventListener("input", renderDataTab);
    document.getElementById("qrSearchInput")?.addEventListener("input", renderQRTab);
    document.getElementById("refreshQrsBtn")?.addEventListener("click", renderQRTab);
    document.getElementById("printAllQrsBtn")?.addEventListener("click", () => window.print());
    document.getElementById("syncNowBtn")?.addEventListener("click", syncFromFirebase);
    document.getElementById("exportMasterBtn")?.addEventListener("click", exportMasterExcel);
    document.getElementById("exportAllZipBtn")?.addEventListener("click", exportAll74SeparateExcelsZip);

    document.getElementById("closeModalBtn")?.addEventListener("click", () => {
      document.getElementById("reviewsModal").style.display = "none";
    });
    document.getElementById("modalExportStallBtn")?.addEventListener("click", () => {
      if (selectedStallForModal) exportSingleStallExcel(selectedStallForModal);
    });

    const newQType = document.getElementById("newQType");
    newQType?.addEventListener("change", () => {
      document.getElementById("newQOptionsWrap").style.display = newQType.value === "choice" ? "block" : "none";
    });

    document.getElementById("addQuestionForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = (document.getElementById("newQText")?.value || "").trim();
      const type = document.getElementById("newQType")?.value || "rating";
      const required = document.getElementById("newQRequired")?.checked || false;
      const rawOpts = (document.getElementById("newQOptions")?.value || "").trim();
      if (!text) return;

      const options =
        type === "choice"
          ? rawOpts
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : type === "yesno"
          ? ["Yes", "No"]
          : [];

      questions.push({
        id: "q_" + Date.now(),
        text,
        type,
        required,
        options
      });
      saveQuestionsLocal(questions);
      await pushQuestions(questions);
      document.getElementById("newQText").value = "";
      document.getElementById("newQOptions").value = "";
      renderQuestionsTab();
      showToast("Question added & synced to Firebase!");
    });

    document.getElementById("firebaseConfigForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = document.getElementById("firebaseUrlInput")?.value || "";
      const clean = setFirebaseUrl(url);
      if (!clean && url.trim() !== "") {
        showToast("Please enter a valid https:// Firebase Realtime Database URL.");
        return;
      }
      await pushStalls(stalls);
      await pushQuestions(questions);
      await syncFromFirebase();
      showToast(clean ? "Firebase connected & synced!" : "Firebase URL cleared (Local mode).");
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    if (isLoggedIn()) {
      initDashboard();
    }
  });
})();
