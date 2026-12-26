(function () {
  "use strict";

  const DEFAULT_REPO = {
    OWNER: "DucKien11",
    REPO: "ckdtlab",
    BRANCH: "main"
  };

  // Lưu trong trình duyệt người dùng (localStorage), tuyệt đối không ghi token vào code/repo
  const STORAGE_KEYS = {
    TOKEN: "ckdtlab_gh_token",
    OWNER: "ckdtlab_gh_owner",
    REPO: "ckdtlab_gh_repo",
    BRANCH: "ckdtlab_gh_branch",
    LOCAL_CIRCUITS: "ckdtlab_local_circuits_v2",
    SORT_MODE: "ckdtlab_sort_mode"
  };

  const RUNTIME_CACHE_NAME = "ckdtlab-runtime-v3";

  let lessonsIndex = [];
  let circuitsMap = {};
  let currentLessonId = null;

  // Trạng thái sắp xếp & lọc độ khó trên trang chủ (mặc định xếp hợp lý từ Dễ → Khó)
  let currentSortMode = localStorage.getItem(STORAGE_KEYS.SORT_MODE) || "rank";
  let currentTierFilter = "all";

  // Giữ lại file người dùng vừa chọn kể cả khi lưu lỗi
  let pendingUploadFiles = [];
  let draftExistingImages = [];

  let currentZoomPercent = 100;

  const el = {
    homeView: document.getElementById("homeView"),
    lessonView: document.getElementById("lessonView"),
    lessonGrid: document.getElementById("lessonGrid"),
    quickSearchInput: document.getElementById("quickSearchInput"),
    btnToggleCompare: document.getElementById("btnToggleCompare"),
    compareBox: document.getElementById("compareBox"),
    pickLessonA: document.getElementById("pickLessonA"),
    pickLessonB: document.getElementById("pickLessonB"),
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
    tinkercadInput: document.getElementById("tinkercadInput"),
    inlineTokenBox: document.getElementById("inlineTokenBox"),
    inlineTokenInput: document.getElementById("inlineTokenInput"),
    updateErrorBox: document.getElementById("updateErrorBox"),
    updateSuccessBox: document.getElementById("updateSuccessBox"),

    // Settings modal
    btnOpenSettings: document.getElementById("btnOpenSettings"),
    settingsModal: document.getElementById("settingsModal"),
    btnCloseSettingsModal: document.getElementById("btnCloseSettingsModal"),
    ghOwnerInput: document.getElementById("ghOwnerInput"),
    ghRepoInput: document.getElementById("ghRepoInput"),
    ghBranchInput: document.getElementById("ghBranchInput"),
    ghTokenInput: document.getElementById("ghTokenInput"),
    btnCopyPhoneSyncLink: document.getElementById("btnCopyPhoneSyncLink"),
    btnSaveSettings: document.getElementById("btnSaveSettings"),
    btnTestGh: document.getElementById("btnTestGh"),
    btnClearToken: document.getElementById("btnClearToken"),
    settingsAlertBox: document.getElementById("settingsAlertBox")
  };

  // Nhận nhanh Token nếu mở bằng link tự đồng bộ trên điện thoại (#gh_token=...) rồi xóa khỏi URL ngay
  function consumeUrlSetupToken() {
    const hash = window.location.hash || "";
    const match = hash.match(/^#gh_token=([^&]+)$/);
    if (match) {
      const incomingToken = decodeURIComponent(match[1]).trim();
      if (incomingToken) {
        localStorage.setItem(STORAGE_KEYS.TOKEN, incomingToken);
      }
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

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
    } catch (_) {
      // Bỏ qua nếu đầy bộ nhớ localStorage (ảnh lớn vẫn nằm trong Cache Storage)
    }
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

  // ==================== ĐÁNH GIÁ ĐỘ KHÓ & SẮP XẾP ====================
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
    const keyword = filterText.trim().toLowerCase();
    const filtered = lessonsIndex.filter((item) => {
      if (currentTierFilter !== "all" && item.tier !== currentTierFilter) {
        return false;
      }
      if (!keyword) return true;
      return (
        item.id.toLowerCase().includes(keyword) ||
        item.shortTitle.toLowerCase().includes(keyword) ||
        (item.tierLabel || "").toLowerCase().includes(keyword) ||
        (item.wiringNote || "").toLowerCase().includes(keyword) ||
        (item.conceptNote || "").toLowerCase().includes(keyword)
      );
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
      // Mặc định: sắp xếp hợp lý theo độ khó tổng hợp từ Dễ (#1) → Khó (#12)
      return (a.rank || 99) - (b.rank || 99);
    });
  }

  function initCompareTool() {
    const byIdOrder = [...lessonsIndex].sort((a, b) => parseLessonNumber(a.id) - parseLessonNumber(b.id));
    const optionsHtml = byIdOrder
      .map((l) => `<option value="${escapeHtml(l.id)}">Bài ${escapeHtml(l.id)} — ${escapeHtml(l.shortTitle)}</option>`)
      .join("");
    el.pickLessonA.innerHTML = optionsHtml;
    el.pickLessonB.innerHTML = optionsHtml;
    if (byIdOrder.length >= 2) {
      el.pickLessonA.value = "12.2";
      el.pickLessonB.value = "13.2";
    }
    renderCompareResult();
  }

  function renderCompareResult() {
    const idA = el.pickLessonA.value;
    const idB = el.pickLessonB.value;
    const a = lessonsIndex.find((x) => x.id === idA);
    const b = lessonsIndex.find((x) => x.id === idB);
    if (!a || !b) return;

    if (a.id === b.id) {
      el.compareResult.innerHTML = `<p style="color:#475569;">Hãy chọn 2 mã bài khác nhau mà bạn vừa bốc thăm.</p>`;
      return;
    }

    const winner = (a.rank || 99) <= (b.rank || 99) ? a : b;
    const renderCol = (item) => {
      const isWin = item.id === winner.id;
      return `
        <div class="compare-col ${isWin ? "is-recommended" : ""}">
          <div style="font-weight:800; margin-bottom:4px;">
            ${isWin ? "✅ " : ""}Bài ${escapeHtml(item.id)}: ${escapeHtml(item.shortTitle)}
          </div>
          <div style="margin-bottom:4px;">
            <span class="diff-pill diff-${escapeHtml(item.tier)}">Hạng #${item.rank}/12 • ${tierIcon(item.tier)} ${escapeHtml(item.tierLabel)}</span>
          </div>
          <div>🔧 <strong>Lắp mạch (${item.wiringScore}/5):</strong> ${escapeHtml(item.wiringNote)}</div>
          <div style="margin-top:3px;">🧠 <strong>Bản chất (${item.conceptScore}/5):</strong> ${escapeHtml(item.conceptNote)}</div>
        </div>
      `;
    };

    el.compareResult.innerHTML = `
      <div class="compare-winner-banner">
        <span class="compare-winner-text">👉 KHUYÊN CHỌN: BÀI ${escapeHtml(winner.id)} (${escapeHtml(winner.shortTitle)})</span>
        <a href="#bai-${escapeHtml(winner.id)}" class="btn btn-primary btn-sm">Mở ngay Bài ${escapeHtml(winner.id)} →</a>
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
        error: "Từ chối link có 'sharecode' (đây là link cho phép sửa mạch). Hãy tắt chế độ sửa hoặc copy link chia sẻ xem công khai / mã nhúng Embed của Tinkercad."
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
        error: "Không nhận diện được mã thiết kế Tinkercad. Link hợp lệ có dạng https://www.tinkercad.com/things/<mã> hoặc /embed/<mã> (không phải trang /editel)."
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
      fetch("data/circuits.json")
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

    // Gộp dữ liệu mạch trên repo với bản cập nhật cục bộ trên máy (nếu có)
    const localOverrides = loadLocalCircuitsOverride();
    circuitsMap = { ...remoteItems, ...localOverrides };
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
      el.lessonGrid.innerHTML = `<div class="card"><p>Không có bài nào khớp với bộ lọc hiện tại.</p></div>`;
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

    // Luôn bật chế độ cho phép Up ảnh / Link Tinkercad trực tiếp
    el.btnUpdateCircuit.classList.remove("hidden");

    const parts = [];

    // QUY TẮC: Có cả ảnh lẫn link thì hiện ẢNH TRƯỚC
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
      <div class="lesson-diff-tip">💡 Lời khuyên khi bốc đề: ${escapeHtml(info.examTip)}</div>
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
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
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

    // 3. Từng IC / linh kiện làm gì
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

    // 4. Cả mạch chạy thế nào
    el.howItWorksList.innerHTML = (data.howItWorks || [])
      .map((step) => `<li>${escapeHtml(step)}</li>`)
      .join("");

    // 5. Bật/tắt công tắc thì sao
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

    // 6. Thầy có thể hỏi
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

    // 7. Tài liệu gốc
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

  // ==================== GITHUB API HELPERS ====================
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
      throw new Error("Thiếu thông tin GitHub Token hoặc tên Repo.");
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
      if (res.status === 401) {
        throw new Error("GitHub từ chối Token (401). Hãy kiểm tra lại Token bạn vừa dán.");
      }
      if (res.status === 403 || res.status === 404) {
        throw new Error(
          `Không ghi được vào repo ${cfg.owner}/${cfg.repo} (${res.status}: ${detail}). Hãy đảm bảo Fine-grained Token đã cấp quyền "Contents: Read and write" cho repo này.`
        );
      }
      if (res.status === 409) {
        throw new Error("Xung đột phiên bản trên GitHub (409). Hãy bấm Lưu lại lần nữa.");
      }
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
    if (sha) {
      body.sha = sha;
    }
    return githubRequest(`/contents/${encodedPath}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  // ==================== UPDATE CIRCUIT MODAL (UP TRỰC TIẾP) ====================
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
        draftExistingImages.splice(idx, 1);
        renderExistingImagesDraft();
      });
    });
  }

  function openUpdateCircuitModal() {
    if (!currentLessonId) return;
    el.updateModalLessonId.textContent = currentLessonId;
    el.updateErrorBox.classList.add("hidden");
    el.updateSuccessBox.classList.add("hidden");

    const entry = circuitsMap[currentLessonId] || { images: [], tinkercadId: "" };
    draftExistingImages = Array.isArray(entry.images) ? [...entry.images] : [];
    el.tinkercadInput.value = entry.tinkercadId
      ? `https://www.tinkercad.com/things/${entry.tinkercadId}`
      : "";

    // Nếu trình duyệt đã có Token thì ẩn ô nhập nhanh Token cho gọn; chưa có thì hiện sẵn để dán 1 lần nếu muốn đồng bộ
    const cfg = getGithubConfig();
    if (cfg.token) {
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

  async function handleSaveCircuit() {
    if (!currentLessonId) return;
    el.updateErrorBox.classList.add("hidden");
    el.updateSuccessBox.classList.add("hidden");

    // 1. Kiểm tra hợp lệ link Tinkercad trước
    const parsedTc = parseTinkercadInput(el.tinkercadInput.value);
    if (!parsedTc.ok) {
      showUpdateError(parsedTc.error);
      return;
    }

    // Nếu người dùng vừa dán Token vào ô nhanh ngay trong modal thì lưu vào localStorage luôn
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
      // Đọc toàn bộ ảnh mới vừa chọn
      const preparedFiles = [];
      for (let i = 0; i < pendingUploadFiles.length; i++) {
        const fileObj = pendingUploadFiles[i].file;
        const ext = sanitizeExt(fileObj.name);
        const safeId = currentLessonId.replace(/[^0-9.]/g, "");
        const stamp = Date.now() + "-" + (i + 1);
        const repoImgPath = `images/${safeId}-${stamp}.${ext}`;
        const buffer = await fileObj.arrayBuffer();
        const b64 = arrayBufferToBase64(buffer);
        const mime = fileObj.type || "image/png";
        preparedFiles.push({
          repoImgPath,
          b64,
          dataUrl: `data:${mime};base64,${b64}`
        });
      }

      // NHÁNH A: Đã có GitHub Token -> đẩy thẳng lên GitHub Repo để điện thoại & mọi trình duyệt khác xem được ngay
      if (cfg.token && cfg.owner && cfg.repo) {
        if (!navigator.onLine) {
          throw new Error("Bạn đang mất mạng nên chưa đẩy lên GitHub được. Ảnh vừa chọn vẫn được giữ nguyên.");
        }

        // Nếu trong draftExistingImages có ảnh cục bộ (local-images/...) từng lưu trước khi có Token, đẩy lên GitHub luôn!
        const syncedExistingImages = [];
        for (let idx = 0; idx < draftExistingImages.length; idx++) {
          const existingSrc = draftExistingImages[idx];
          if (existingSrc.startsWith("images/local-") && "caches" in window) {
            try {
              const cache = await caches.open(RUNTIME_CACHE_NAME);
              const cachedResp = await cache.match(existingSrc);
              if (cachedResp) {
                const buf = await cachedResp.arrayBuffer();
                const b64 = arrayBufferToBase64(buf);
                const cleanRepoPath = existingSrc.replace("images/local-", "images/");
                await putRepoFile(cleanRepoPath, b64, `Đồng bộ ảnh bài ${currentLessonId}`);
                syncedExistingImages.push(cleanRepoPath);
                continue;
              }
            } catch (_) {}
          }
          syncedExistingImages.push(existingSrc);
        }

        const uploadedPaths = [];
        for (let i = 0; i < preparedFiles.length; i++) {
          const item = preparedFiles[i];
          el.btnSaveCircuit.textContent = `⏳ Đang đẩy ảnh ${i + 1}/${preparedFiles.length} lên GitHub...`;
          await putRepoFile(
            item.repoImgPath,
            item.b64,
            `Upload ảnh mạch bài ${currentLessonId} (${item.repoImgPath})`
          );
          uploadedPaths.push(item.repoImgPath);
        }

        el.btnSaveCircuit.textContent = "⏳ Đang cập nhật danh mục trên GitHub...";
        let remoteCircuits = { version: 1, items: { ...circuitsMap } };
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

        const finalImages = [...syncedExistingImages, ...uploadedPaths];
        remoteCircuits.version = (Number(remoteCircuits.version) || 1) + 1;
        remoteCircuits.items[currentLessonId] = {
          images: finalImages,
          tinkercadId: parsedTc.designId
        };

        const jsonText = JSON.stringify(remoteCircuits, null, 2) + "\n";
        await putRepoFile(
          "data/circuits.json",
          utf8ToBase64(jsonText),
          `Cập nhật mạch bài ${currentLessonId}`,
          remoteSha
        );

        // Cache ngay vào Service Worker để hiển thị tức thì 0 giây chờ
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

        showUpdateSuccess(
          "✅ Đã lưu thẳng lên GitHub thành công! Cả máy tính lẫn điện thoại mở link web đều xem được."
        );
      } else {
        // NHÁNH B: Chưa nhập Token -> vẫn cho phép lưu & hiển thị trực tiếp ngay trên trình duyệt này (Cache Storage + localStorage)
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

        const finalImages = [...draftExistingImages, ...localPaths];
        const updatedEntry = {
          images: finalImages,
          tinkercadId: parsedTc.designId
        };
        circuitsMap[currentLessonId] = updatedEntry;
        saveLocalCircuitOverride(currentLessonId, updatedEntry);
        draftExistingImages = [...finalImages];

        showUpdateSuccess(
          "✅ Đã cập nhật ảnh/link mạch trực tiếp trên thiết bị này (tắt mạng vẫn xem được)! Lưu ý: muốn đồng bộ sang điện thoại/máy khác, hãy dán GitHub Token vào ô bên dưới rồi bấm Lưu."
        );
      }

      // Giải phóng danh sách file chờ sau khi lưu thành công
      pendingUploadFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      pendingUploadFiles = [];
      el.circuitFilesInput.value = "";

      renderExistingImagesDraft();
      renderPendingFilesPreview();
      renderCircuitMedia(currentLessonId);
    } catch (err) {
      showUpdateError(
        `Lưu không thành công: ${err.message} (Ảnh bạn vừa chọn vẫn được giữ nguyên bên dưới, kiểm tra xong bấm Lưu lại ngay).`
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
    localStorage.setItem(STORAGE_KEYS.OWNER, el.ghOwnerInput.value.trim() || DEFAULT_REPO.OWNER);
    localStorage.setItem(STORAGE_KEYS.REPO, el.ghRepoInput.value.trim() || DEFAULT_REPO.REPO);
    localStorage.setItem(STORAGE_KEYS.BRANCH, el.ghBranchInput.value.trim() || DEFAULT_REPO.BRANCH);
    localStorage.setItem(STORAGE_KEYS.TOKEN, el.ghTokenInput.value.trim());
    showSettingsAlert("Đã lưu cấu hình đồng bộ GitHub vào trình duyệt này.", false);
  }

  async function testGithubConnection() {
    saveSettings();
    el.btnTestGh.disabled = true;
    el.btnTestGh.textContent = "Đang kiểm tra...";
    try {
      const repoInfo = await githubRequest("");
      const canPush = repoInfo.permissions && repoInfo.permissions.push;
      showSettingsAlert(
        `Kết nối thành công tới "${repoInfo.full_name}"! ${
          canPush ? "Token có quyền ghi hợp lệ." : "Hãy đảm bảo Token có quyền Contents: Read and write."
        }`,
        false
      );
    } catch (err) {
      showSettingsAlert(err.message, true);
    } finally {
      el.btnTestGh.disabled = false;
      el.btnTestGh.textContent = "Kiểm tra kết nối";
    }
  }

  async function copyPhoneSyncLink() {
    const token = (el.ghTokenInput.value || localStorage.getItem(STORAGE_KEYS.TOKEN) || "").trim();
    if (!token) {
      showSettingsAlert("Hãy dán GitHub Token vào ô phía trên trước khi tạo link chuyển sang điện thoại.", true);
      return;
    }
    saveSettings();
    const baseUrl = window.location.origin + window.location.pathname;
    const syncUrl = `${baseUrl}#gh_token=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(syncUrl);
      showSettingsAlert("Đã copy link! Gửi riêng link này sang điện thoại của bạn và bấm mở — điện thoại sẽ tự nhận Token ngay.", false);
    } catch (_) {
      showSettingsAlert("Không tự copy được, bạn hãy dán Token trực tiếp trên điện thoại.", true);
    }
  }

  function clearTokenFromBrowser() {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    el.ghTokenInput.value = "";
    showSettingsAlert("Đã xóa GitHub Token khỏi trình duyệt này.", false);
  }

  // ==================== NETWORK & SERVICE WORKER ====================
  function updateNetworkBadge() {
    if (!navigator.onLine) {
      el.offlineBadge.textContent = "📴 Đang xem Offline";
      el.offlineBadge.className = "status-pill status-offline";
    } else {
      el.offlineBadge.textContent = "⚡ Sẵn sàng Offline";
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
    el.quickSearchInput.addEventListener("input", (e) => {
      renderHomeGrid(e.target.value);
    });

    // Sắp xếp hợp lý & lọc nhóm độ khó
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

    // Công cụ so sánh 2 đề bốc thăm
    el.btnToggleCompare.addEventListener("click", () => {
      el.compareBox.classList.toggle("hidden");
    });
    el.pickLessonA.addEventListener("change", renderCompareResult);
    el.pickLessonB.addEventListener("change", renderCompareResult);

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

    // Update circuit modal: chọn file, kéo thả và Ctrl+V dán trực tiếp ảnh chụp màn hình
    el.btnUpdateCircuit.addEventListener("click", openUpdateCircuitModal);
    el.btnCloseUpdateModal.addEventListener("click", closeUpdateCircuitModal);
    el.btnCancelUpdate.addEventListener("click", closeUpdateCircuitModal);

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
    el.btnCopyPhoneSyncLink.addEventListener("click", copyPhoneSyncLink);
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
    consumeUrlSetupToken();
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
          <p style="color:#dc2626; font-weight:700;">Lỗi khởi tạo dữ liệu: ${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  init();
})();
