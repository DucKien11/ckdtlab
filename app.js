(function () {
  "use strict";

  const DEFAULT_REPO = {
    OWNER: "DucKien11",
    REPO: "ckdtlab",
    BRANCH: "main"
  };

  // Nếu bạn deploy file worker-relay.js lên Cloudflare Workers, điền URL vào đây để mọi người dùng vào web đều up thẳng lên GitHub mà không cần nhập Token
  const SHARED_RELAY_URL = "";

  const STORAGE_KEYS = {
    THEME: "ckdtlab_theme",
    TOKEN: "ckdtlab_gh_token",
    OWNER: "ckdtlab_gh_owner",
    REPO: "ckdtlab_gh_repo",
    BRANCH: "ckdtlab_gh_branch",
    RELAY: "ckdtlab_relay_url",
    LOCAL_CIRCUITS: "ckdtlab_local_circuits_v2",
    SORT_MODE: "ckdtlab_sort_mode"
  };

  const RUNTIME_CACHE_NAME = "ckdtlab-runtime-v4";

  let lessonsIndex = [];
  let circuitsMap = {};
  let currentLessonId = null;

  let currentSortMode = localStorage.getItem(STORAGE_KEYS.SORT_MODE) || "rank";
  let currentTierFilter = "all";

  // Trạng thái trong modal cập nhật mạch: tách riêng ảnh gỡ bỏ và cờ gỡ link Tinkercad để KHÔNG bắt người dùng dán lại link cũ khi chỉ up ảnh
  let pendingUploadFiles = [];
  let removedExistingImages = new Set();
  let draftExistingImages = [];
  let draftExistingTinkercadId = "";
  let explicitlyRemovedTinkercad = false;

  let currentZoomPercent = 100;

  const el = {
    homeView: document.getElementById("homeView"),
    lessonView: document.getElementById("lessonView"),
    lessonGrid: document.getElementById("lessonGrid"),
    quickSearchInput: document.getElementById("quickSearchInput"),

    btnThemeToggle: document.getElementById("btnThemeToggle"),
    btnToggleCompare: document.getElementById("btnToggleCompare"),
    compareBox: document.getElementById("compareBox"),
    btnClearCompareInputs: document.getElementById("btnClearCompareInputs"),
    inputLessonA: document.getElementById("inputLessonA"),
    inputLessonB: document.getElementById("inputLessonB"),
    lessonsDatalist: document.getElementById("lessonsDatalist"),
    compareResult: document.getElementById("compareResult"),

    btnBackMenu: document.getElementById("btnBackMenu"),
    btnBackMenuInline: document.getElementById("btnBackMenuInline"),
    btnBackMenuBottom: document.getElementById("btnBackMenuBottom"),
    brandTitle: document.getElementById("brandTitle"),
    offlineBadge: document.getElementById("offlineBadge"),
    btnFloatingTop: document.getElementById("btnFloatingTop"),

    lessonBadge: document.getElementById("lessonBadge"),
    lessonDifficultyBadge: document.getElementById("lessonDifficultyBadge"),
    lessonDifficultyBox: document.getElementById("lessonDifficultyBox"),
    lessonTitle: document.getElementById("lessonTitle"),
    lessonSummary: document.getElementById("lessonSummary"),
    btnUpdateCircuit: document.getElementById("btnUpdateCircuit"),
    circuitMediaContainer: document.getElementById("circuitMediaContainer"),
    componentsContainer: document.getElementById("componentsContainer"),
    howItWorksList: document.getElementById("howItWorksList"),
    switchTableNote: document.getElementById("switchTableNote"),
    switchTableBody: document.getElementById("switchTableBody"),
    qaContainer: document.getElementById("qaContainer"),
    btnToggleAllQA: document.getElementById("btnToggleAllQA"),
    docsContainer: document.getElementById("docsContainer"),

    // Zoom modal
    zoomModal: document.getElementById("zoomModal"),
    zoomImage: document.getElementById("zoomImage"),
    zoomCaption: document.getElementById("zoomCaption"),
    btnZoomIn: document.getElementById("btnZoomIn"),
    btnZoomOut: document.getElementById("btnZoomOut"),
    btnZoomReset: document.getElementById("btnZoomReset"),
    btnCloseZoom: document.getElementById("btnCloseZoom"),

    // Update Circuit modal
    updateCircuitModal: document.getElementById("updateCircuitModal"),
    updateModalLessonId: document.getElementById("updateModalLessonId"),
    btnCloseUpdateModal: document.getElementById("btnCloseUpdateModal"),
    btnCancelUpdate: document.getElementById("btnCancelUpdate"),
    btnSaveCircuit: document.getElementById("btnSaveCircuit"),
    dropZone: document.getElementById("dropZone"),
    circuitFilesInput: document.getElementById("circuitFilesInput"),
    pendingFilesPreview: document.getElementById("pendingFilesPreview"),
    existingImagesGroup: document.getElementById("existingImagesGroup"),
    existingImagesList: document.getElementById("existingImagesList"),
    currentTcStatus: document.getElementById("currentTcStatus"),
    currentTcText: document.getElementById("currentTcText"),
    btnRemoveExistingTc: document.getElementById("btnRemoveExistingTc"),
    tinkercadInput: document.getElementById("tinkercadInput"),
    inlineTokenBox: document.getElementById("inlineTokenBox"),
    inlineTokenInput: document.getElementById("inlineTokenInput"),
    updateErrorBox: document.getElementById("updateErrorBox"),
    updateSuccessBox: document.getElementById("updateSuccessBox"),

    // Settings modal
    btnOpenSettings: document.getElementById("btnOpenSettings"),
    settingsModal: document.getElementById("settingsModal"),
    btnCloseSettingsModal: document.getElementById("btnCloseSettingsModal"),
    ghRelayInput: document.getElementById("ghRelayInput"),
    ghOwnerInput: document.getElementById("ghOwnerInput"),
    ghRepoInput: document.getElementById("ghRepoInput"),
    ghBranchInput: document.getElementById("ghBranchInput"),
    ghTokenInput: document.getElementById("ghTokenInput"),
    btnSaveSettings: document.getElementById("btnSaveSettings"),
    btnTestGh: document.getElementById("btnTestGh"),
    btnClearToken: document.getElementById("btnClearToken"),
    settingsAlertBox: document.getElementById("settingsAlertBox")
  };

  // ==================== CHẾ ĐỘ GIAO DIỆN TRẮNG / ĐEN ====================
  function getCurrentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const valid = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", valid);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, valid);
    } catch (_) {}
    if (el.btnThemeToggle) {
      el.btnThemeToggle.innerHTML = valid === "dark" ? "☀️ Trắng" : "🌙 Đen";
    }
  }

  function toggleTheme() {
    applyTheme(getCurrentTheme() === "dark" ? "light" : "dark");
  }

  // ==================== CONFIG & HELPERS ====================
  function detectDefaultRepoInfo() {
    const host = window.location.hostname || "";
    const pathParts = (window.location.pathname || "").split("/").filter(Boolean);
    if (host.endsWith(".github.io")) {
      const detectedOwner = host.replace(".github.io", "");
      const detectedRepo = pathParts.length > 0 ? pathParts[0] : `${detectedOwner}.github.io`;
      return { detectedOwner, detectedRepo };
    }
    return { detectedOwner: DEFAULT_REPO.OWNER, detectedRepo: DEFAULT_REPO.REPO };
  }

  function getGithubConfig() {
    const { detectedOwner, detectedRepo } = detectDefaultRepoInfo();
    return {
      relayUrl: (localStorage.getItem(STORAGE_KEYS.RELAY) || SHARED_RELAY_URL || "").trim().replace(/\/+$/, ""),
      token: (localStorage.getItem(STORAGE_KEYS.TOKEN) || "").trim(),
      owner: (localStorage.getItem(STORAGE_KEYS.OWNER) || detectedOwner || DEFAULT_REPO.OWNER).trim(),
      repo: (localStorage.getItem(STORAGE_KEYS.REPO) || detectedRepo || DEFAULT_REPO.REPO).trim(),
      branch: (localStorage.getItem(STORAGE_KEYS.BRANCH) || DEFAULT_REPO.BRANCH).trim() || DEFAULT_REPO.BRANCH
    };
  }

  function loadLocalCircuitsOverride() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_CIRCUITS);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveLocalCircuitOverride(lessonId, entry) {
    try {
      const map = loadLocalCircuitsOverride();
      map[lessonId] = entry;
      localStorage.setItem(STORAGE_KEYS.LOCAL_CIRCUITS, JSON.stringify(map));
    } catch (_) {}
  }

  function removeLocalCircuitOverride(lessonId) {
    try {
      const map = loadLocalCircuitsOverride();
      if (map[lessonId]) {
        delete map[lessonId];
        localStorage.setItem(STORAGE_KEYS.LOCAL_CIRCUITS, JSON.stringify(map));
      }
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function stripVietnameseTones(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  // ==================== ĐỘ KHÓ, SẮP XẾP & CHỌN 1 TRONG 2 ====================
  function renderScoreDots(score) {
    const s = Math.max(1, Math.min(5, Number(score) || 1));
    const filled = "●".repeat(s);
    const empty = "○".repeat(5 - s);
    return `<span class="metric-dots dots-${s}">${filled}${empty} (${s}/5)</span>`;
  }

  function tierIcon(tier) {
    if (tier === "easy") return "🟢";
    if (tier === "medium") return "🟡";
    if (tier === "hard") return "🟠";
    return "🔴";
  }

  function parseLessonNumber(id) {
    const parts = String(id).split(".").map(Number);
    return (parts[0] || 0) * 10 + (parts[1] || 0);
  }

  function getSortedAndFilteredLessons(filterText = "") {
    const keyword = stripVietnameseTones(filterText.trim());
    const filtered = lessonsIndex.filter((item) => {
      if (currentTierFilter !== "all" && item.tier !== currentTierFilter) {
        return false;
      }
      if (!keyword) return true;
      const haystack = stripVietnameseTones(
        `${item.id} ${item.shortTitle} ${item.tierLabel || ""} ${item.wiringNote || ""} ${item.conceptNote || ""}`
      );
      return haystack.includes(keyword);
    });

    return filtered.sort((a, b) => {
      if (currentSortMode === "id") {
        return parseLessonNumber(a.id) - parseLessonNumber(b.id);
      }
      if (currentSortMode === "wiring") {
        return (a.wiringScore - b.wiringScore) || (a.rank - b.rank);
      }
      if (currentSortMode === "concept") {
        return (a.conceptScore - b.conceptScore) || (a.rank - b.rank);
      }
      return (a.rank || 99) - (b.rank || 99);
    });
  }

  function normalizeLooseText(str) {
    return stripVietnameseTones(str)
      .replace(/\bff\b/g, "flip flop")
      .replace(/[-–—_/.,]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Nhận diện thông minh bài học từ chuỗi người dùng gõ vào ô (hỗ trợ: "9.1", "9,1", "91", "141", "bai 14.1", "cộng trừ", "r2r", "jk", "mux 2 1", "đếm", "siso"...)
  function resolveTypedLesson(rawInput) {
    const raw = String(rawInput || "").trim();
    if (!raw) return null;

    // 1. Tìm mã dạng X.Y / X,Y / X-Y ngay trong chuỗi (ưu tiên số 2 chữ số trước)
    const sepMatch = raw.match(/(?:^|[^0-9])(10|11|12|13|14|15|9)[.,\-_/\s]+(1|2)(?:$|[^0-9])/);
    if (sepMatch) {
      const candidateId = `${sepMatch[1]}.${sepMatch[2]}`;
      const exact = lessonsIndex.find((l) => l.id === candidateId);
      if (exact) return exact;
    }

    // 2. Hỗ trợ gõ tắt không dấu chấm (vd: "91" -> 9.1, "141" -> 14.1)
    const compactNum = raw.replace(/^b[aà]i\s*/i, "").trim();
    if (/^(91|92|102|111|112|121|122|131|132|141|151|152)$/.test(compactNum)) {
      const candidateId = `${compactNum.slice(0, -1)}.${compactNum.slice(-1)}`;
      const exact = lessonsIndex.find((l) => l.id === candidateId);
      if (exact) return exact;
    }

    // 3. Tìm theo tên bài không dấu / không phân biệt dấu gạch nối (vd: "cộng trừ", "r2r", "ff jk", "led 7")
    const norm = normalizeLooseText(raw.replace(/^b[aà]i\s+/i, ""));
    if (!norm) return null;
    const compactNorm = norm.replace(/\s+/g, "");
    const queryWords = norm.split(" ").filter(Boolean);

    let best = null;
    for (const item of lessonsIndex) {
      const titleNorm = normalizeLooseText(item.shortTitle);
      const fullOptionNorm = normalizeLooseText(`Bài ${item.id} ${item.shortTitle}`);
      const titleCompact = titleNorm.replace(/\s+/g, "");

      if (titleNorm === norm || fullOptionNorm === norm) {
        return item;
      }
      if (!best && norm.length >= 2) {
        if (
          titleNorm.includes(norm) ||
          titleCompact.includes(compactNorm) ||
          (queryWords.length > 1 && queryWords.every((w) => titleNorm.includes(w) || titleCompact.includes(w)))
        ) {
          best = item;
        }
      }
    }
    return best;
  }

  function initCompareTool() {
    const byIdOrder = [...lessonsIndex].sort((a, b) => parseLessonNumber(a.id) - parseLessonNumber(b.id));
    el.lessonsDatalist.innerHTML = byIdOrder
      .map((l) => `<option value="Bài ${escapeHtml(l.id)} — ${escapeHtml(l.shortTitle)}"></option>`)
      .join("");
  }

  function buildComparisonExplanation(winner, loser) {
    const reasons = [];
    if (winner.wiringScore < loser.wiringScore) {
      reasons.push(
        `lắp mạch nhẹ hơn hẳn (${winner.wiringScore}/5 so với ${loser.wiringScore}/5 của Bài ${loser.id})`
      );
    } else if (winner.wiringScore === loser.wiringScore) {
      reasons.push(`mức độ đi dây tương đương (${winner.wiringScore}/5)`);
    }
    if (winner.conceptScore < loser.conceptScore) {
      reasons.push(
        `bản chất nguyên lý dễ giải thích vấn đáp hơn (${winner.conceptScore}/5 so với ${loser.conceptScore}/5)`
      );
    }
    if (reasons.length === 0) {
      reasons.push(`ít rủi ro cắm nhầm dây và ít bẫy hỏi xoáy hơn Bài ${loser.id}`);
    }
    return `Bài ${winner.id} xếp hạng dễ #${winner.rank}/12 (trong khi Bài ${loser.id} ở hạng #${loser.rank}/12): ${reasons.join(" và ")}.`;
  }

  function renderCompareResult() {
    const valA = el.inputLessonA.value.trim();
    const valB = el.inputLessonB.value.trim();

    if (!valA && !valB) {
      el.compareResult.innerHTML = `Gõ số bài (ví dụ <code>9.1</code>, <code>14.1</code>) hoặc tên mạch (ví dụ <code>MUX 2-1</code>, <code>đếm</code>, <code>cộng trừ</code>) vào 2 ô trên — hệ thống sẽ tự động so sánh và gợi ý chọn bài dễ hơn.`;
      return;
    }

    const a = resolveTypedLesson(valA);
    const b = resolveTypedLesson(valB);

    if (!a || !b) {
      const missingMsg = [];
      if (!a) missingMsg.push(valA ? `Chưa nhận ra bài "${escapeHtml(valA)}" ở ô 1` : "Hãy nhập tiếp Đề bốc số 1");
      if (!b) missingMsg.push(valB ? `Chưa nhận ra bài "${escapeHtml(valB)}" ở ô 2` : "Hãy nhập tiếp Đề bốc số 2");
      el.compareResult.innerHTML = `<p style="color:var(--text-muted);">${missingMsg.join(" • ")} (các mã hợp lệ: 9.1, 9.2, 10.2, 11.1, 11.2, 12.1, 12.2, 13.1, 13.2, 14.1, 15.1, 15.2).</p>`;
      return;
    }

    if (a.id === b.id) {
      el.compareResult.innerHTML = `<p style="color:var(--text-muted);">Cả 2 ô đang cùng là <strong>Bài ${escapeHtml(a.id)}</strong>. Hãy nhập bài thứ 2 khác để so sánh.</p>`;
      return;
    }

    const winner = (a.rank || 99) <= (b.rank || 99) ? a : b;
    const loser = winner.id === a.id ? b : a;
    const summaryReason = buildComparisonExplanation(winner, loser);

    const renderCol = (item) => {
      const isWin = item.id === winner.id;
      return `
        <div class="compare-col ${isWin ? "is-recommended" : ""}">
          <div style="font-weight:800; font-size:0.96rem; margin-bottom:5px;">
            ${isWin ? "✅ NÊN CHỌN: " : "⚪ Bài kia: "}Bài ${escapeHtml(item.id)} — ${escapeHtml(item.shortTitle)}
          </div>
          <div style="margin-bottom:6px;">
            <span class="diff-pill diff-${escapeHtml(item.tier)}">Hạng #${item.rank}/12 • ${tierIcon(item.tier)} ${escapeHtml(item.tierLabel)}</span>
          </div>
          <div>🔧 <strong>Lắp mạch (${item.wiringScore}/5):</strong> ${escapeHtml(item.wiringNote)}</div>
          <div style="margin-top:4px;">🧠 <strong>Bản chất (${item.conceptScore}/5):</strong> ${escapeHtml(item.conceptNote)}</div>
        </div>
      `;
    };

    el.compareResult.innerHTML = `
      <div class="compare-winner-banner">
        <span class="compare-winner-text">👉 GỢI Ý CHỌN: BÀI ${escapeHtml(winner.id)} (${escapeHtml(winner.shortTitle)})</span>
        <a href="#bai-${escapeHtml(winner.id)}" class="btn btn-primary btn-sm">Mở xem Bài ${escapeHtml(winner.id)} ngay →</a>
      </div>
      <div class="compare-reason-summary">
        <strong>Vì sao chọn Bài ${escapeHtml(winner.id)}:</strong> ${escapeHtml(summaryReason)}
      </div>
      <div class="compare-grid-2">
        ${renderCol(a)}
        ${renderCol(b)}
      </div>
    `;
  }

  // ==================== TINKERCAD LINK PARSER ====================
  function parseTinkercadInput(raw) {
    const text = (raw || "").trim();
    if (!text) {
      return { ok: true, designId: "" };
    }

    if (/sharecode\s*=/i.test(text) || /sharecode/i.test(text)) {
      return {
        ok: false,
        error: "Từ chối link có 'sharecode' (đây là link cho phép sửa mạch). Hãy dùng link xem công khai / mã nhúng Embed của Tinkercad."
      };
    }

    let urlCandidate = text;
    if (/<iframe/i.test(text)) {
      const srcMatch = text.match(/src\s*=\s*["']([^"']+)["']/i);
      if (!srcMatch) {
        return {
          ok: false,
          error: "Mã nhúng <iframe> không hợp lệ (không tìm thấy thuộc tính src)."
        };
      }
      urlCandidate = srcMatch[1].trim();
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(urlCandidate);
    } catch (_) {
      return {
        ok: false,
        error: "Link Tinkercad không đúng định dạng URL. Hãy dán link bắt đầu bằng https://www.tinkercad.com/things/... hoặc https://www.tinkercad.com/embed/..."
      };
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (hostname !== "www.tinkercad.com" && hostname !== "tinkercad.com") {
      return {
        ok: false,
        error: "Chỉ chấp nhận link từ tên miền tinkercad.com."
      };
    }

    if (parsedUrl.search && /sharecode/i.test(parsedUrl.search)) {
      return {
        ok: false,
        error: "Từ chối link có 'sharecode' (link sửa mạch). Vui lòng dùng link xem công khai."
      };
    }

    const match = parsedUrl.pathname.match(/^\/(?:things|embed)\/([A-Za-z0-9]+)(?:-[A-Za-z0-9_-]+)?\/?$/);
    if (!match) {
      return {
        ok: false,
        error: "Không nhận diện được mã thiết kế Tinkercad. Link hợp lệ có dạng https://www.tinkercad.com/things/<mã> hoặc /embed/<mã>."
      };
    }

    const designId = match[1];
    if (designId.length < 6) {
      return {
        ok: false,
        error: "Mã thiết kế Tinkercad quá ngắn hoặc không hợp lệ."
      };
    }

    return { ok: true, designId };
  }

  // ==================== LOAD DATA ====================
  async function loadInitialData() {
    const [lessonsRes, circuitsRes] = await Promise.all([
      fetch("data/lessons.json"),
      fetch("data/circuits.json", { cache: "no-cache" })
    ]);

    if (!lessonsRes.ok) {
      throw new Error("Không tải được danh sách 12 bài (data/lessons.json).");
    }
    const lessonsData = await lessonsRes.json();
    lessonsIndex = lessonsData.lessons || [];

    let remoteItems = {};
    if (circuitsRes.ok) {
      const cData = await circuitsRes.json();
      remoteItems = cData.items || {};
    }

    const localOverrides = loadLocalCircuitsOverride();
    circuitsMap = { ...remoteItems };
    // Gộp khéo léo bản cục bộ để không đè mất dữ liệu mới từ người dùng khác trên server
    Object.keys(localOverrides).forEach((id) => {
      const rem = remoteItems[id] || { images: [], tinkercadId: "" };
      const loc = localOverrides[id] || { images: [], tinkercadId: "" };
      const mergedImgs = Array.from(new Set([...(rem.images || []), ...(loc.images || [])]));
      circuitsMap[id] = {
        images: mergedImgs,
        tinkercadId: loc.tinkercadId || rem.tinkercadId || ""
      };
    });
  }

  // ==================== RENDER HOME ====================
  function updateSortButtonsUI() {
    document.querySelectorAll(".chip-btn[data-sort]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-sort") === currentSortMode);
    });
    document.querySelectorAll(".tier-filter-btn[data-tier]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-tier") === currentTierFilter);
    });
  }

  function renderHomeGrid(filterText = "") {
    updateSortButtonsUI();
    const list = getSortedAndFilteredLessons(filterText);

    if (list.length === 0) {
      el.lessonGrid.innerHTML = `<div class="card"><p>Không có bài nào khớp với từ khóa đang tìm.</p></div>`;
      return;
    }

    el.lessonGrid.innerHTML = list
      .map((item) => {
        const tier = item.tier || "medium";
        const rankText = item.rank ? `#${item.rank}` : "";
        return `
          <button type="button" class="lesson-card-btn tier-${escapeHtml(tier)}" data-lesson-id="${escapeHtml(item.id)}">
            <div class="lesson-card-top">
              <span class="lesson-card-num">Bài ${escapeHtml(item.id)}</span>
              <span class="diff-pill diff-${escapeHtml(tier)}">${escapeHtml(rankText)} • ${tierIcon(tier)} ${escapeHtml(item.tierLabel || "")}</span>
            </div>
            <div class="lesson-card-name">${escapeHtml(item.shortTitle)}</div>
            <div class="diff-metrics">
              <div class="diff-metric-row">
                <span class="metric-label">🔧 Độ khó lắp mạch:</span>
                ${renderScoreDots(item.wiringScore)}
              </div>
              <div class="diff-metric-row">
                <span class="metric-label">🧠 Bản chất hoạt động:</span>
                ${renderScoreDots(item.conceptScore)}
              </div>
            </div>
            <div class="lesson-card-tip">💡 ${escapeHtml(item.examTip || "")}</div>
          </button>
        `;
      })
      .join("");

    el.lessonGrid.querySelectorAll(".lesson-card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-lesson-id");
        window.location.hash = `#bai-${id}`;
      });
    });
  }

  // ==================== RENDER LESSON ====================
  function renderCircuitMedia(lessonId) {
    const entry = circuitsMap[lessonId] || { images: [], tinkercadId: "" };
    const images = Array.isArray(entry.images) ? entry.images : [];
    const tinkercadId = (entry.tinkercadId || "").trim();

    el.btnUpdateCircuit.classList.remove("hidden");

    const parts = [];

    // QUY TẮC: Có cả ảnh lẫn link thì luôn hiện ẢNH TRƯỚC
    images.forEach((imgSrc, idx) => {
      const label = images.length > 1 ? `Ảnh mạch ${idx + 1}/${images.length}` : "Ảnh mạch Tinkercad";
      parts.push(`
        <div class="circuit-img-card">
          <img
            src="${escapeHtml(imgSrc)}"
            alt="${escapeHtml(label)} - Bài ${escapeHtml(lessonId)}"
            data-zoom-src="${escapeHtml(imgSrc)}"
            data-zoom-label="Bài ${escapeHtml(lessonId)} — ${escapeHtml(label)}"
          />
          <div class="circuit-img-footer">
            <span>${escapeHtml(label)}</span>
            <span>🔍 Chạm vào ảnh để phóng to từng dây</span>
          </div>
        </div>
      `);
    });

    if (tinkercadId) {
      const embedUrl = `https://www.tinkercad.com/embed/${encodeURIComponent(tinkercadId)}?editbtn=0`;
      const publicUrl = `https://www.tinkercad.com/things/${encodeURIComponent(tinkercadId)}`;
      parts.push(`
        <div class="tinkercad-embed-box">
          <div class="tinkercad-embed-header">
            <span>🔌 Mô phỏng Tinkercad tương tác (Mã: ${escapeHtml(tinkercadId)})</span>
            <a href="${escapeHtml(publicUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">
              ↗ Mở tab mới
            </a>
          </div>
          <iframe
            class="tinkercad-iframe"
            src="${escapeHtml(embedUrl)}"
            title="Khung nhúng Tinkercad Bài ${escapeHtml(lessonId)}"
            loading="lazy"
            allowfullscreen
          ></iframe>
        </div>
      `);
    }

    if (parts.length === 0) {
      parts.push(`
        <div class="empty-circuit-box">
          <p style="margin-bottom: 10px;"><strong>Chưa có ảnh mạch Tinkercad cho Bài ${escapeHtml(lessonId)}.</strong></p>
          <button type="button" id="btnEmptyUploadNow" class="btn btn-primary">
            📷 Bấm để tải ảnh mạch hoặc dán link Tinkercad ngay
          </button>
        </div>
      `);
    }

    el.circuitMediaContainer.innerHTML = parts.join("");

    const emptyBtn = document.getElementById("btnEmptyUploadNow");
    if (emptyBtn) {
      emptyBtn.addEventListener("click", openUpdateCircuitModal);
    }

    el.circuitMediaContainer.querySelectorAll("img[data-zoom-src]").forEach((imgEl) => {
      imgEl.addEventListener("click", () => {
        openZoomModal(
          imgEl.getAttribute("data-zoom-src"),
          imgEl.getAttribute("data-zoom-label")
        );
      });
    });
  }

  function renderLessonDifficultyHeader(lessonId) {
    const info = lessonsIndex.find((x) => x.id === lessonId);
    if (!info) {
      el.lessonDifficultyBadge.className = "diff-pill hidden";
      el.lessonDifficultyBox.classList.add("hidden");
      return;
    }

    const tier = info.tier || "medium";
    el.lessonDifficultyBadge.className = `diff-pill diff-${tier}`;
    el.lessonDifficultyBadge.textContent = `Độ khó #${info.rank}/12 • ${tierIcon(tier)} ${info.tierLabel}`;

    el.lessonDifficultyBox.classList.remove("hidden");
    el.lessonDifficultyBox.innerHTML = `
      <div>🔧 <strong>Độ khó lắp mạch:</strong> ${renderScoreDots(info.wiringScore)} — ${escapeHtml(info.wiringNote)}</div>
      <div>🧠 <strong>Bản chất hoạt động:</strong> ${renderScoreDots(info.conceptScore)} — ${escapeHtml(info.conceptNote)}</div>
      <div class="lesson-diff-tip">💡 Lời khuyên phòng thi: ${escapeHtml(info.examTip)}</div>
    `;
  }

  async function openLesson(lessonId) {
    currentLessonId = lessonId;
    el.homeView.classList.add("hidden");
    el.lessonView.classList.remove("hidden");
    el.btnBackMenu.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "instant" });

    el.lessonBadge.textContent = `Bài ${lessonId}`;
    renderLessonDifficultyHeader(lessonId);

    try {
      const res = await fetch(`data/${lessonId}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      renderLessonData(data);
    } catch (err) {
      el.lessonTitle.textContent = `Bài ${lessonId}`;
      el.lessonSummary.textContent = `Không đọc được dữ liệu bài ${lessonId} (${err.message}).`;
      renderCircuitMedia(lessonId);
    }
  }

  function renderLessonData(data) {
    el.lessonBadge.textContent = `Bài ${data.id}`;
    el.lessonTitle.textContent = data.title;
    el.lessonSummary.textContent = data.summary;

    renderLessonDifficultyHeader(data.id);
    renderCircuitMedia(data.id);

    el.componentsContainer.innerHTML = (data.components || [])
      .map((comp) => {
        const pinsHtml = (comp.pins || [])
          .map((p) => `<li>${escapeHtml(p)}</li>`)
          .join("");
        return `
          <article class="comp-item">
            <h3 class="comp-name">🔹 ${escapeHtml(comp.name)}</h3>
            <p class="comp-row"><span class="comp-label">Nó làm gì:</span> ${escapeHtml(comp.role)}</p>
            <p class="comp-row"><span class="comp-label">Vì sao làm được:</span> ${escapeHtml(comp.why)}</p>
            <div class="comp-pins-box">
              <div class="comp-pins-title">📌 Các chân cần nhớ:</div>
              <ul class="comp-pins-list">${pinsHtml}</ul>
            </div>
          </article>
        `;
      })
      .join("");

    el.howItWorksList.innerHTML = (data.howItWorks || [])
      .map((step) => `<li>${escapeHtml(step)}</li>`)
      .join("");

    if (data.switchTableNote) {
      el.switchTableNote.textContent = data.switchTableNote;
      el.switchTableNote.classList.remove("hidden");
    } else {
      el.switchTableNote.classList.add("hidden");
    }

    el.switchTableBody.innerHTML = (data.switchTable || [])
      .map(
        (row) => `
        <tr>
          <td data-label="Thao tác"><strong>${escapeHtml(row.action)}</strong></td>
          <td data-label="Chuyện gì xảy ra">${escapeHtml(row.result)}</td>
          <td data-label="Vì sao">${escapeHtml(row.why)}</td>
        </tr>
      `
      )
      .join("");

    el.btnToggleAllQA.textContent = "Mở hết đáp án";
    el.qaContainer.innerHTML = (data.qa || [])
      .map(
        (item, idx) => `
        <details class="qa-item">
          <summary class="qa-question">
            <span>Câu ${idx + 1}. ${escapeHtml(item.q)}</span>
          </summary>
          <div class="qa-answer">${escapeHtml(item.a)}</div>
        </details>
      `
      )
      .join("");

    el.docsContainer.innerHTML = (data.docs || [])
      .map(
        (doc) => `
        <a href="${escapeHtml(doc.url)}" target="_blank" rel="noopener noreferrer" class="doc-link-item">
          <span>📄 ${escapeHtml(doc.label)}</span>
          <span>Mở ↗</span>
        </a>
      `
      )
      .join("");
  }

  function showHome() {
    currentLessonId = null;
    el.lessonView.classList.add("hidden");
    el.homeView.classList.remove("hidden");
    el.btnBackMenu.classList.add("hidden");
  }

  function handleRouteChange() {
    const hash = window.location.hash || "";
    const match = hash.match(/^#bai-([0-9]+\.[0-9]+)$/);
    if (match) {
      openLesson(match[1]);
    } else if (!hash || hash === "#") {
      showHome();
    }
  }

  // ==================== ZOOM MODAL ====================
  function applyZoom() {
    el.zoomImage.style.width = `${currentZoomPercent}%`;
    el.btnZoomReset.textContent = `${currentZoomPercent}%`;
  }

  function openZoomModal(src, caption) {
    currentZoomPercent = 100;
    el.zoomImage.src = src;
    el.zoomCaption.textContent = caption || "Ảnh mạch";
    applyZoom();
    el.zoomModal.classList.remove("hidden");
  }

  function closeZoomModal() {
    el.zoomModal.classList.add("hidden");
    el.zoomImage.src = "";
  }

  // ==================== GITHUB & RELAY HELPERS ====================
  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, chunk);
    }
    return btoa(binary);
  }

  function utf8ToBase64(str) {
    const encoder = new TextEncoder();
    return arrayBufferToBase64(encoder.encode(str).buffer);
  }

  function base64ToUtf8(b64) {
    const clean = b64.replace(/\s/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  async function githubRequest(path, options = {}) {
    const cfg = getGithubConfig();
    if (!cfg.token || !cfg.owner || !cfg.repo) {
      throw new Error("Thiếu GitHub Token hoặc tên Repo.");
    }

    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${cfg.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.headers || {})
      }
    });

    if (!res.ok) {
      let detail = "";
      try {
        const errJson = await res.json();
        detail = errJson.message || "";
      } catch (_) {
        detail = res.statusText;
      }
      if (res.status === 401) throw new Error("GitHub từ chối Token (401). Hãy kiểm tra lại Token.");
      if (res.status === 403 || res.status === 404) {
        throw new Error(`Không ghi được vào repo ${cfg.owner}/${cfg.repo} (${res.status}: ${detail}).`);
      }
      if (res.status === 409) throw new Error("Có người khác vừa cập nhật cùng lúc (409). Hãy bấm Lưu lại lần nữa để gộp!");
      throw new Error(`Lỗi GitHub API (${res.status}): ${detail}`);
    }

    return res.json();
  }

  async function getRepoFile(filePath) {
    const cfg = getGithubConfig();
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
    return githubRequest(`/contents/${encodedPath}?ref=${encodeURIComponent(cfg.branch)}`);
  }

  async function putRepoFile(filePath, base64Content, commitMessage, sha = undefined) {
    const cfg = getGithubConfig();
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
    const body = {
      message: commitMessage,
      content: base64Content,
      branch: cfg.branch
    };
    if (sha) body.sha = sha;
    return githubRequest(`/contents/${encodedPath}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  // ==================== UPDATE CIRCUIT MODAL (KHÔNG CẦN DÁN LẠI LINK, GỘP AN TOÀN NHIỀU NGƯỜI UP) ====================
  function showUpdateError(msg) {
    el.updateErrorBox.textContent = msg;
    el.updateErrorBox.classList.remove("hidden");
    el.updateSuccessBox.classList.add("hidden");
  }

  function showUpdateSuccess(msg) {
    el.updateSuccessBox.textContent = msg;
    el.updateSuccessBox.classList.remove("hidden");
    el.updateErrorBox.classList.add("hidden");
  }

  function addFilesToPending(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    if (files.length === 0) return;
    files.forEach((file) => {
      pendingUploadFiles.push({
        file,
        previewUrl: URL.createObjectURL(file)
      });
    });
    renderPendingFilesPreview();
  }

  function renderPendingFilesPreview() {
    if (pendingUploadFiles.length === 0) {
      el.pendingFilesPreview.innerHTML = "";
      return;
    }
    el.pendingFilesPreview.innerHTML = pendingUploadFiles
      .map(
        (item, idx) => `
        <div class="thumb-box">
          <img src="${escapeHtml(item.previewUrl)}" alt="${escapeHtml(item.file.name)}" />
          <div class="thumb-name">${escapeHtml(item.file.name)}</div>
          <button type="button" class="thumb-remove-btn" data-remove-pending="${idx}" title="Bỏ ảnh này">✕</button>
        </div>
      `
      )
      .join("");

    el.pendingFilesPreview.querySelectorAll("[data-remove-pending]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-remove-pending"));
        if (pendingUploadFiles[idx]) {
          URL.revokeObjectURL(pendingUploadFiles[idx].previewUrl);
          pendingUploadFiles.splice(idx, 1);
          renderPendingFilesPreview();
        }
      });
    });
  }

  function renderExistingImagesDraft() {
    if (draftExistingImages.length === 0) {
      el.existingImagesGroup.classList.add("hidden");
      el.existingImagesList.innerHTML = "";
      return;
    }
    el.existingImagesGroup.classList.remove("hidden");
    el.existingImagesList.innerHTML = draftExistingImages
      .map(
        (src, idx) => `
        <div class="thumb-box">
          <img src="${escapeHtml(src)}" alt="Ảnh hiện có ${idx + 1}" />
          <div class="thumb-name">${escapeHtml(src.startsWith("data:") ? `Ảnh máy này #${idx + 1}` : src.split("/").pop())}</div>
          <button type="button" class="thumb-remove-btn" data-remove-existing="${idx}" title="Gỡ ảnh này khỏi bài">✕</button>
        </div>
      `
      )
      .join("");

    el.existingImagesList.querySelectorAll("[data-remove-existing]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-remove-existing"));
        const removedSrc = draftExistingImages[idx];
        if (removedSrc) removedExistingImages.add(removedSrc);
        draftExistingImages.splice(idx, 1);
        renderExistingImagesDraft();
      });
    });
  }

  function renderCurrentTcStatusUI() {
    if (draftExistingTinkercadId && !explicitlyRemovedTinkercad) {
      el.currentTcStatus.classList.remove("hidden");
      el.currentTcText.textContent = `🔗 Đang gắn sẵn mô phỏng Tinkercad (Mã: ${draftExistingTinkercadId}) — up ảnh không cần dán lại!`;
    } else {
      el.currentTcStatus.classList.add("hidden");
    }
  }

  async function openUpdateCircuitModal() {
    if (!currentLessonId) return;
    el.updateModalLessonId.textContent = currentLessonId;
    el.updateErrorBox.classList.add("hidden");
    el.updateSuccessBox.classList.add("hidden");

    // Làm mới dữ liệu mới nhất từ server (nếu đang có mạng) trước khi mở modal để thấy ngay ảnh/link người khác vừa up
    if (navigator.onLine) {
      try {
        const freshRes = await fetch(`data/circuits.json?t=${Date.now()}`, { cache: "no-store" });
        if (freshRes.ok) {
          const freshData = await freshRes.json();
          if (freshData && freshData.items && freshData.items[currentLessonId]) {
            const rem = freshData.items[currentLessonId];
            const loc = loadLocalCircuitsOverride()[currentLessonId] || { images: [], tinkercadId: "" };
            circuitsMap[currentLessonId] = {
              images: Array.from(new Set([...(rem.images || []), ...(loc.images || [])])),
              tinkercadId: loc.tinkercadId || rem.tinkercadId || ""
            };
          }
        }
      } catch (_) {}
    }

    const entry = circuitsMap[currentLessonId] || { images: [], tinkercadId: "" };
    draftExistingImages = Array.isArray(entry.images) ? [...entry.images] : [];
    draftExistingTinkercadId = (entry.tinkercadId || "").trim();
    removedExistingImages = new Set();
    explicitlyRemovedTinkercad = false;

    // ĐỂ TRỐNG ô nhập link để khi người dùng chỉ up ảnh thì KHÔNG phải dán lại hay chạm vào ô link!
    el.tinkercadInput.value = "";
    renderCurrentTcStatusUI();

    const cfg = getGithubConfig();
    if (cfg.relayUrl || cfg.token) {
      el.inlineTokenBox.classList.add("hidden");
      el.inlineTokenInput.value = "";
    } else {
      el.inlineTokenBox.classList.remove("hidden");
      el.inlineTokenInput.value = "";
    }

    renderExistingImagesDraft();
    renderPendingFilesPreview();
    el.updateCircuitModal.classList.remove("hidden");
  }

  function closeUpdateCircuitModal() {
    el.updateCircuitModal.classList.add("hidden");
  }

  function sanitizeExt(filename) {
    const m = String(filename || "").toLowerCase().match(/\.(png|jpg|jpeg|webp|gif)$/);
    return m ? m[1] : "png";
  }

  // Tính toán link Tinkercad cuối cùng: nếu ô nhập để trống thì GIỮ NGUYÊN link đang có trên server!
  function resolveFinalTinkercadId(newParsedId, latestServerId) {
    if (newParsedId) return newParsedId; // Người dùng chủ động dán link mới
    if (explicitlyRemovedTinkercad) return ""; // Người dùng chủ động bấm "Gỡ link này"
    return latestServerId || draftExistingTinkercadId || ""; // Giữ nguyên link cũ!
  }

  // Gộp danh sách ảnh an toàn cho nhiều người cùng up: giữ mọi ảnh trên server (trừ ảnh người dùng bấm X xóa) + ảnh mới
  function mergeImagesMultiUser(serverImages, localDraftImages, newlyUploadedPaths) {
    const combined = [...(serverImages || []), ...(localDraftImages || []), ...(newlyUploadedPaths || [])];
    const unique = [];
    const seen = new Set();
    for (const img of combined) {
      if (!img || seen.has(img) || removedExistingImages.has(img)) continue;
      seen.add(img);
      unique.push(img);
    }
    return unique;
  }

  async function handleSaveCircuit() {
    if (!currentLessonId) return;
    el.updateErrorBox.classList.add("hidden");
    el.updateSuccessBox.classList.add("hidden");

    const rawTcText = (el.tinkercadInput.value || "").trim();
    const parsedTc = parseTinkercadInput(rawTcText);
    if (!parsedTc.ok) {
      showUpdateError(parsedTc.error);
      return;
    }

    const typedInlineToken = (el.inlineTokenInput.value || "").trim();
    if (typedInlineToken) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, typedInlineToken);
      el.inlineTokenBox.classList.add("hidden");
    }

    const cfg = getGithubConfig();
    el.btnSaveCircuit.disabled = true;
    const originalBtnText = el.btnSaveCircuit.textContent;
    el.btnSaveCircuit.textContent = "⏳ Đang lưu mạch...";

    try {
      const preparedFiles = [];
      for (let i = 0; i < pendingUploadFiles.length; i++) {
        const fileObj = pendingUploadFiles[i].file;
        const ext = sanitizeExt(fileObj.name);
        const safeId = currentLessonId.replace(/[^0-9.]/g, "");
        const rand = Math.random().toString(36).slice(2, 6);
        const repoImgPath = `images/${safeId}-${Date.now()}-${rand}-${i + 1}.${ext}`;
        const buffer = await fileObj.arrayBuffer();
        const b64 = arrayBufferToBase64(buffer);
        const mime = fileObj.type || "image/png";
        preparedFiles.push({
          repoImgPath,
          b64,
          ext,
          dataUrl: `data:${mime};base64,${b64}`
        });
      }

      // NHÁNH 1: Có Relay URL chung (cho nhiều người cùng up không cần Token)
      if (cfg.relayUrl) {
        if (!navigator.onLine) {
          throw new Error("Bạn đang mất mạng nên chưa tải lên server chung được. Ảnh vừa chọn vẫn được giữ nguyên.");
        }
        el.btnSaveCircuit.textContent = "⏳ Đang tải lên server chung...";
        const relayRes = await fetch(`${cfg.relayUrl}/upload-circuit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lessonId: currentLessonId,
            files: preparedFiles.map((f) => ({ path: f.repoImgPath, base64: f.b64 })),
            removedImages: Array.from(removedExistingImages),
            newTinkercadId: parsedTc.designId,
            removeTinkercad: explicitlyRemovedTinkercad
          })
        });
        const relayData = await relayRes.json().catch(() => ({}));
        if (!relayRes.ok || !relayData.ok) {
          throw new Error(relayData.error || `Lỗi Relay (${relayRes.status})`);
        }

        if ("caches" in window) {
          try {
            const cache = await caches.open(RUNTIME_CACHE_NAME);
            for (const item of preparedFiles) {
              const resp = await fetch(item.dataUrl);
              await cache.put(new Request(item.repoImgPath), resp);
            }
          } catch (_) {}
        }

        removeLocalCircuitOverride(currentLessonId);
        circuitsMap[currentLessonId] = relayData.entry;
        draftExistingImages = [...(relayData.entry.images || [])];
        draftExistingTinkercadId = relayData.entry.tinkercadId || "";
        explicitlyRemovedTinkercad = false;
        removedExistingImages = new Set();
        el.tinkercadInput.value = "";
        renderCurrentTcStatusUI();

        showUpdateSuccess("✅ Đã cập nhật thành công lên web chung! Mọi người dùng khác đều xem được ngay.");
      }
      // NHÁNH 2: Có GitHub Token trên trình duyệt -> Đẩy thẳng lên GitHub Repo kèm gộp an toàn không mất link/ảnh cũ
      else if (cfg.token && cfg.owner && cfg.repo) {
        if (!navigator.onLine) {
          throw new Error("Bạn đang mất mạng nên chưa đẩy lên GitHub được. Ảnh vừa chọn vẫn được giữ nguyên.");
        }

        const syncedDraftImages = [];
        for (const existingSrc of draftExistingImages) {
          if (existingSrc.startsWith("images/local-") && "caches" in window) {
            try {
              const cache = await caches.open(RUNTIME_CACHE_NAME);
              const cachedResp = await cache.match(existingSrc);
              if (cachedResp) {
                const buf = await cachedResp.arrayBuffer();
                const b64 = arrayBufferToBase64(buf);
                const cleanRepoPath = existingSrc.replace("images/local-", "images/");
                await putRepoFile(cleanRepoPath, b64, `Đồng bộ ảnh bài ${currentLessonId}`);
                syncedDraftImages.push(cleanRepoPath);
                continue;
              }
            } catch (_) {}
          }
          if (!existingSrc.startsWith("data:")) {
            syncedDraftImages.push(existingSrc);
          }
        }

        const uploadedPaths = [];
        for (let i = 0; i < preparedFiles.length; i++) {
          const item = preparedFiles[i];
          el.btnSaveCircuit.textContent = `⏳ Đang tải ảnh ${i + 1}/${preparedFiles.length} lên GitHub...`;
          await putRepoFile(
            item.repoImgPath,
            item.b64,
            `Upload ảnh mạch bài ${currentLessonId} (${item.repoImgPath})`
          );
          uploadedPaths.push(item.repoImgPath);
        }

        // Luôn đọc data/circuits.json MỚI NHẤT từ GitHub API để gộp với ảnh/link người khác vừa up
        el.btnSaveCircuit.textContent = "⏳ Đang gộp dữ liệu mạch trên GitHub...";
        let remoteCircuits = { version: 1, items: {} };
        let remoteSha = undefined;

        try {
          const fileInfo = await getRepoFile("data/circuits.json");
          remoteSha = fileInfo.sha;
          const decoded = base64ToUtf8(fileInfo.content);
          const parsed = JSON.parse(decoded);
          if (parsed && typeof parsed === "object") {
            remoteCircuits = parsed;
            remoteCircuits.items = remoteCircuits.items || {};
          }
        } catch (err) {
          if (!/404/.test(err.message)) throw err;
        }

        const serverEntry = remoteCircuits.items[currentLessonId] || { images: [], tinkercadId: "" };
        const finalImages = mergeImagesMultiUser(serverEntry.images, syncedDraftImages, uploadedPaths);
        const finalTcId = resolveFinalTinkercadId(parsedTc.designId, serverEntry.tinkercadId);

        remoteCircuits.version = (Number(remoteCircuits.version) || 1) + 1;
        remoteCircuits.items[currentLessonId] = {
          images: finalImages,
          tinkercadId: finalTcId
        };

        const jsonText = JSON.stringify(remoteCircuits, null, 2) + "\n";
        await putRepoFile(
          "data/circuits.json",
          utf8ToBase64(jsonText),
          `Cập nhật mạch bài ${currentLessonId}`,
          remoteSha
        );

        if ("caches" in window) {
          try {
            const cache = await caches.open(RUNTIME_CACHE_NAME);
            for (const item of preparedFiles) {
              const resp = await fetch(item.dataUrl);
              await cache.put(new Request(item.repoImgPath), resp);
            }
            await cache.put(
              new Request("data/circuits.json"),
              new Response(jsonText, { headers: { "Content-Type": "application/json" } })
            );
          } catch (_) {}
        }

        removeLocalCircuitOverride(currentLessonId);
        circuitsMap = { ...remoteCircuits.items, ...loadLocalCircuitsOverride() };
        draftExistingImages = [...finalImages];
        draftExistingTinkercadId = finalTcId;
        explicitlyRemovedTinkercad = false;
        removedExistingImages = new Set();
        el.tinkercadInput.value = "";
        renderCurrentTcStatusUI();

        showUpdateSuccess("✅ Đã gộp và lưu thẳng lên GitHub thành công (giữ nguyên link/ảnh hiện có)!");
      }
      // NHÁNH 3: Người dùng khách chưa có Token / Relay -> Lưu trực tiếp vào Cache trình duyệt hiện tại, vẫn giữ nguyên link cũ
      else {
        const localPaths = [];
        if ("caches" in window) {
          const cache = await caches.open(RUNTIME_CACHE_NAME);
          for (const item of preparedFiles) {
            const localPath = item.repoImgPath.replace("images/", "images/local-");
            const resp = await fetch(item.dataUrl);
            await cache.put(new Request(localPath), resp);
            localPaths.push(localPath);
          }
        } else {
          for (const item of preparedFiles) {
            localPaths.push(item.dataUrl);
          }
        }

        const currentEntry = circuitsMap[currentLessonId] || { images: [], tinkercadId: "" };
        const finalImages = mergeImagesMultiUser(currentEntry.images, draftExistingImages, localPaths);
        const finalTcId = resolveFinalTinkercadId(parsedTc.designId, currentEntry.tinkercadId);

        const updatedEntry = {
          images: finalImages,
          tinkercadId: finalTcId
        };
        circuitsMap[currentLessonId] = updatedEntry;
        saveLocalCircuitOverride(currentLessonId, updatedEntry);
        draftExistingImages = [...finalImages];
        draftExistingTinkercadId = finalTcId;
        explicitlyRemovedTinkercad = false;
        removedExistingImages = new Set();
        el.tinkercadInput.value = "";
        renderCurrentTcStatusUI();

        showUpdateSuccess(
          "✅ Đã thêm ảnh/mạch ngay trên máy này (giữ nguyên link hiện có, tắt mạng vẫn xem được)!"
        );
      }

      pendingUploadFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      pendingUploadFiles = [];
      el.circuitFilesInput.value = "";

      renderExistingImagesDraft();
      renderPendingFilesPreview();
      renderCircuitMedia(currentLessonId);
    } catch (err) {
      showUpdateError(
        `Lưu không thành công: ${err.message} (Ảnh bạn vừa chọn vẫn đang được giữ nguyên bên dưới).`
      );
    } finally {
      el.btnSaveCircuit.disabled = false;
      el.btnSaveCircuit.textContent = originalBtnText;
    }
  }

  // ==================== SETTINGS MODAL ====================
  function showSettingsAlert(msg, isError) {
    el.settingsAlertBox.textContent = msg;
    el.settingsAlertBox.className = `alert ${isError ? "alert-error" : "alert-success"}`;
  }

  function openSettingsModal() {
    const cfg = getGithubConfig();
    el.ghRelayInput.value = cfg.relayUrl;
    el.ghOwnerInput.value = cfg.owner;
    el.ghRepoInput.value = cfg.repo;
    el.ghBranchInput.value = cfg.branch;
    el.ghTokenInput.value = cfg.token;
    el.settingsAlertBox.classList.add("hidden");
    el.settingsModal.classList.remove("hidden");
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add("hidden");
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.RELAY, el.ghRelayInput.value.trim().replace(/\/+$/, ""));
    localStorage.setItem(STORAGE_KEYS.OWNER, el.ghOwnerInput.value.trim() || DEFAULT_REPO.OWNER);
    localStorage.setItem(STORAGE_KEYS.REPO, el.ghRepoInput.value.trim() || DEFAULT_REPO.REPO);
    localStorage.setItem(STORAGE_KEYS.BRANCH, el.ghBranchInput.value.trim() || DEFAULT_REPO.BRANCH);
    localStorage.setItem(STORAGE_KEYS.TOKEN, el.ghTokenInput.value.trim());
    showSettingsAlert("Đã lưu cấu hình đồng bộ.", false);
  }

  async function testGithubConnection() {
    saveSettings();
    el.btnTestGh.disabled = true;
    el.btnTestGh.textContent = "Đang kiểm tra...";
    try {
      const cfg = getGithubConfig();
      if (cfg.relayUrl) {
        const res = await fetch(`${cfg.relayUrl}/health`);
        if (res.ok) {
          showSettingsAlert("Kết nối Cầu nối (Cloudflare Worker) thành công! Mọi người dùng đều có thể up ảnh trực tiếp.", false);
          return;
        }
      }
      const repoInfo = await githubRequest("");
      showSettingsAlert(`Kết nối thành công tới repo "${repoInfo.full_name}"!`, false);
    } catch (err) {
      showSettingsAlert(err.message, true);
    } finally {
      el.btnTestGh.disabled = false;
      el.btnTestGh.textContent = "Kiểm tra kết nối";
    }
  }

  function clearTokenFromBrowser() {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    el.ghTokenInput.value = "";
    showSettingsAlert("Đã xóa GitHub Token khỏi máy này.", false);
  }

  // ==================== NETWORK & SERVICE WORKER ====================
  function updateNetworkBadge() {
    if (!navigator.onLine) {
      el.offlineBadge.textContent = "📴 Offline";
      el.offlineBadge.className = "status-pill status-offline";
    } else {
      el.offlineBadge.textContent = "⚡ Offline OK";
      el.offlineBadge.className = "status-pill status-ready";
    }
  }

  async function registerOfflineWorker() {
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register("sw.js");
      const warmUrls = [];
      lessonsIndex.forEach((l) => {
        if (l.ready) warmUrls.push(`data/${l.id}.json`);
      });
      Object.values(circuitsMap).forEach((entry) => {
        if (entry && Array.isArray(entry.images)) {
          entry.images.forEach((img) => {
            if (!img.startsWith("data:") && !img.startsWith("images/local-")) {
              warmUrls.push(img);
            }
          });
        }
      });

      const sendWarmup = (sw) => {
        if (sw) sw.postMessage({ type: "WARM_CACHE", urls: warmUrls });
      };

      if (reg.active) {
        sendWarmup(reg.active);
      } else {
        navigator.serviceWorker.ready.then((readyReg) => sendWarmup(readyReg.active));
      }
    } catch (_) {}
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    el.btnThemeToggle.addEventListener("click", toggleTheme);

    el.quickSearchInput.addEventListener("input", (e) => {
      renderHomeGrid(e.target.value);
    });

    document.querySelectorAll(".chip-btn[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentSortMode = btn.getAttribute("data-sort");
        localStorage.setItem(STORAGE_KEYS.SORT_MODE, currentSortMode);
        renderHomeGrid(el.quickSearchInput.value);
      });
    });

    document.querySelectorAll(".tier-filter-btn[data-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentTierFilter = btn.getAttribute("data-tier");
        renderHomeGrid(el.quickSearchInput.value);
      });
    });

    // PHẦN CHỌN 1 TRONG 2 (click hiện 2 ô nhập tên/số bài, gõ tự động so sánh)
    el.btnToggleCompare.addEventListener("click", () => {
      const willShow = el.compareBox.classList.contains("hidden");
      el.compareBox.classList.toggle("hidden");
      if (willShow) {
        el.inputLessonA.focus();
      }
    });
    el.inputLessonA.addEventListener("input", renderCompareResult);
    el.inputLessonB.addEventListener("input", renderCompareResult);
    el.inputLessonA.addEventListener("change", renderCompareResult);
    el.inputLessonB.addEventListener("change", renderCompareResult);
    el.btnClearCompareInputs.addEventListener("click", () => {
      el.inputLessonA.value = "";
      el.inputLessonB.value = "";
      renderCompareResult();
      el.inputLessonA.focus();
    });

    const goHome = () => {
      window.location.hash = "";
      showHome();
    };

    el.btnBackMenu.addEventListener("click", goHome);
    el.btnBackMenuInline.addEventListener("click", goHome);
    el.btnBackMenuBottom.addEventListener("click", goHome);
    el.brandTitle.addEventListener("click", (e) => {
      e.preventDefault();
      goHome();
    });

    window.addEventListener("hashchange", handleRouteChange);

    el.btnToggleAllQA.addEventListener("click", () => {
      const items = Array.from(el.qaContainer.querySelectorAll("details.qa-item"));
      const anyClosed = items.some((d) => !d.open);
      items.forEach((d) => {
        d.open = anyClosed;
      });
      el.btnToggleAllQA.textContent = anyClosed ? "Thu gọn đáp án" : "Mở hết đáp án";
    });

    window.addEventListener("scroll", () => {
      if (window.scrollY > 380) {
        el.btnFloatingTop.classList.remove("hidden");
      } else {
        el.btnFloatingTop.classList.add("hidden");
      }
    });

    el.btnFloatingTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Zoom modal
    el.btnZoomIn.addEventListener("click", () => {
      currentZoomPercent = Math.min(350, currentZoomPercent + 40);
      applyZoom();
    });
    el.btnZoomOut.addEventListener("click", () => {
      currentZoomPercent = Math.max(50, currentZoomPercent - 40);
      applyZoom();
    });
    el.btnZoomReset.addEventListener("click", () => {
      currentZoomPercent = 100;
      applyZoom();
    });
    el.btnCloseZoom.addEventListener("click", closeZoomModal);
    el.zoomModal.addEventListener("click", (e) => {
      if (e.target === el.zoomModal || e.target.id === "zoomViewport") {
        closeZoomModal();
      }
    });

    // Update circuit modal
    el.btnUpdateCircuit.addEventListener("click", openUpdateCircuitModal);
    el.btnCloseUpdateModal.addEventListener("click", closeUpdateCircuitModal);
    el.btnCancelUpdate.addEventListener("click", closeUpdateCircuitModal);

    el.btnRemoveExistingTc.addEventListener("click", () => {
      explicitlyRemovedTinkercad = true;
      renderCurrentTcStatusUI();
    });

    el.circuitFilesInput.addEventListener("change", (e) => {
      addFilesToPending(e.target.files);
      el.circuitFilesInput.value = "";
    });

    el.dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.dropZone.classList.add("drag-over");
    });
    el.dropZone.addEventListener("dragleave", () => {
      el.dropZone.classList.remove("drag-over");
    });
    el.dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.dropZone.classList.remove("drag-over");
      if (e.dataTransfer && e.dataTransfer.files) {
        addFilesToPending(e.dataTransfer.files);
      }
    });

    document.addEventListener("paste", (e) => {
      if (el.updateCircuitModal.classList.contains("hidden")) return;
      const items = (e.clipboardData && e.clipboardData.items) || [];
      const pastedImages = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.startsWith("image/")) {
          const blob = items[i].getAsFile();
          if (blob) {
            const namedFile = new File([blob], `paste-${Date.now()}.png`, { type: blob.type });
            pastedImages.push(namedFile);
          }
        }
      }
      if (pastedImages.length > 0) {
        addFilesToPending(pastedImages);
      }
    });

    el.btnSaveCircuit.addEventListener("click", handleSaveCircuit);

    // Settings modal
    el.btnOpenSettings.addEventListener("click", openSettingsModal);
    el.btnCloseSettingsModal.addEventListener("click", closeSettingsModal);
    el.btnSaveSettings.addEventListener("click", saveSettings);
    el.btnTestGh.addEventListener("click", testGithubConnection);
    el.btnClearToken.addEventListener("click", clearTokenFromBrowser);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeZoomModal();
        closeUpdateCircuitModal();
        closeSettingsModal();
      }
    });

    window.addEventListener("online", updateNetworkBadge);
    window.addEventListener("offline", updateNetworkBadge);
  }

  async function init() {
    applyTheme(getCurrentTheme());
    bindEvents();
    updateNetworkBadge();
    try {
      await loadInitialData();
      initCompareTool();
      renderHomeGrid();
      handleRouteChange();
      registerOfflineWorker();
    } catch (err) {
      el.lessonGrid.innerHTML = `
        <div class="card">
          <p style="color:var(--danger); font-weight:700;">Lỗi khởi tạo dữ liệu: ${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  init();
})();
