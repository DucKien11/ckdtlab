(function () {
  "use strict";

  // Chỉ lưu trong trình duyệt của người dùng (localStorage), tuyệt đối không đưa vào code/repo
  const STORAGE_KEYS = {
    TOKEN: "ckdtlab_gh_token",
    OWNER: "ckdtlab_gh_owner",
    REPO: "ckdtlab_gh_repo",
    BRANCH: "ckdtlab_gh_branch"
  };

  let lessonsIndex = [];
  let circuitsMap = {};
  let currentLessonId = null;

  // Giữ lại file người dùng vừa chọn kể cả khi lưu GitHub bị lỗi
  let pendingUploadFiles = [];
  let draftExistingImages = [];

  // Trạng thái phóng to ảnh
  let currentZoomPercent = 100;

  // DOM Elements
  const el = {
    homeView: document.getElementById("homeView"),
    lessonView: document.getElementById("lessonView"),
    lessonGrid: document.getElementById("lessonGrid"),
    quickSearchInput: document.getElementById("quickSearchInput"),
    btnBackMenu: document.getElementById("btnBackMenu"),
    btnBackMenuInline: document.getElementById("btnBackMenuInline"),
    btnBackMenuBottom: document.getElementById("btnBackMenuBottom"),
    brandTitle: document.getElementById("brandTitle"),
    offlineBadge: document.getElementById("offlineBadge"),
    btnFloatingTop: document.getElementById("btnFloatingTop"),

    lessonBadge: document.getElementById("lessonBadge"),
    lessonTitle: document.getElementById("lessonTitle"),
    lessonSummary: document.getElementById("lessonSummary"),
    btnUpdateCircuit: document.getElementById("btnUpdateCircuit"),
    tokenHintBanner: document.getElementById("tokenHintBanner"),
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
    circuitFilesInput: document.getElementById("circuitFilesInput"),
    pendingFilesPreview: document.getElementById("pendingFilesPreview"),
    existingImagesGroup: document.getElementById("existingImagesGroup"),
    existingImagesList: document.getElementById("existingImagesList"),
    tinkercadInput: document.getElementById("tinkercadInput"),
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
    btnSaveSettings: document.getElementById("btnSaveSettings"),
    btnTestGh: document.getElementById("btnTestGh"),
    btnClearToken: document.getElementById("btnClearToken"),
    settingsAlertBox: document.getElementById("settingsAlertBox")
  };

  // Tự động đoán owner / repo nếu trang đang chạy trên *.github.io
  function detectDefaultRepoInfo() {
    const host = window.location.hostname || "";
    const pathParts = (window.location.pathname || "").split("/").filter(Boolean);
    let detectedOwner = "";
    let detectedRepo = "";
    if (host.endsWith(".github.io")) {
      detectedOwner = host.replace(".github.io", "");
      detectedRepo = pathParts.length > 0 ? pathParts[0] : `${detectedOwner}.github.io`;
    }
    return { detectedOwner, detectedRepo };
  }

  function getGithubConfig() {
    const { detectedOwner, detectedRepo } = detectDefaultRepoInfo();
    return {
      token: (localStorage.getItem(STORAGE_KEYS.TOKEN) || "").trim(),
      owner: (localStorage.getItem(STORAGE_KEYS.OWNER) || detectedOwner || "").trim(),
      repo: (localStorage.getItem(STORAGE_KEYS.REPO) || detectedRepo || "").trim(),
      branch: (localStorage.getItem(STORAGE_KEYS.BRANCH) || "main").trim() || "main"
    };
  }

  function hasValidToken() {
    const cfg = getGithubConfig();
    return Boolean(cfg.token);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Kiểm tra và trích xuất duy nhất mã thiết kế Tinkercad (từ chối link sai hoặc có sharecode)
  function parseTinkercadInput(raw) {
    const text = (raw || "").trim();
    if (!text) {
      return { ok: true, designId: "" };
    }

    // Từ chối tuyệt đối link có sharecode (link cho người khác sửa mạch)
    if (/sharecode\s*=/i.test(text) || /sharecode/i.test(text)) {
      return {
        ok: false,
        error: "Từ chối link có 'sharecode' (đây là link cho phép sửa mạch). Hãy tắt chế độ sửa hoặc copy link chia sẻ xem công khai / mã nhúng Embed của Tinkercad."
      };
    }

    // Nếu người dùng dán mã nhúng <iframe ... src="...">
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

    // Hỗ trợ /things/<id>[-slug] hoặc /embed/<id>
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

  // Tải danh sách 12 bài và dữ liệu ảnh/link mạch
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

    if (circuitsRes.ok) {
      const cData = await circuitsRes.json();
      circuitsMap = cData.items || {};
    } else {
      circuitsMap = {};
    }
  }

  function renderHomeGrid(filterText = "") {
    const keyword = filterText.trim().toLowerCase();
    const filtered = lessonsIndex.filter((item) => {
      if (!keyword) return true;
      return (
        item.id.toLowerCase().includes(keyword) ||
        item.shortTitle.toLowerCase().includes(keyword)
      );
    });

    if (filtered.length === 0) {
      el.lessonGrid.innerHTML = `<div class="card"><p>Không tìm thấy bài nào khớp với "<strong>${escapeHtml(filterText)}</strong>".</p></div>`;
      return;
    }

    el.lessonGrid.innerHTML = filtered
      .map((item) => {
        const readyClass = item.ready ? "is-ready" : "is-pending";
        const tagHtml = item.ready
          ? `<span class="lesson-card-tag tag-ready">Xem ngay</span>`
          : `<span class="lesson-card-tag tag-pending">Bước 3</span>`;
        return `
          <button type="button" class="lesson-card-btn ${readyClass}" data-lesson-id="${escapeHtml(item.id)}">
            <div class="lesson-card-top">
              <span class="lesson-card-num">Bài ${escapeHtml(item.id)}</span>
              ${tagHtml}
            </div>
            <div class="lesson-card-name">${escapeHtml(item.shortTitle)}</div>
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

  function renderCircuitMedia(lessonId) {
    const entry = circuitsMap[lessonId] || { images: [], tinkercadId: "" };
    const images = Array.isArray(entry.images) ? entry.images : [];
    const tinkercadId = (entry.tinkercadId || "").trim();

    // Ẩn/hiện nút Cập nhật mạch tùy theo có Token hay không
    if (hasValidToken()) {
      el.btnUpdateCircuit.classList.remove("hidden");
      el.tokenHintBanner.classList.add("hidden");
    } else {
      el.btnUpdateCircuit.classList.add("hidden");
      el.tokenHintBanner.classList.remove("hidden");
    }

    const parts = [];

    // QUY TẮC BẮT BUỘC: Có cả ảnh lẫn link thì hiện ẢNH TRƯỚC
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
          <p><strong>Chưa có ảnh mạch Tinkercad cho Bài ${escapeHtml(lessonId)}.</strong></p>
          <p style="font-size: 0.9rem; margin-top: 4px;">
            ${hasValidToken()
              ? "Bấm nút <strong>✏️ Cập nhật mạch</strong> ở góc phải mục này để tải ảnh lên hoặc dán link Tinkercad."
              : "Dán GitHub Token trong mục <strong>⚙️ Cài đặt</strong> để hiện nút tải ảnh mạch hoặc dán link Tinkercad."}
          </p>
        </div>
      `);
    }

    el.circuitMediaContainer.innerHTML = parts.join("");

    // Gắn sự kiện chạm phóng to ảnh
    el.circuitMediaContainer.querySelectorAll("img[data-zoom-src]").forEach((imgEl) => {
      imgEl.addEventListener("click", () => {
        openZoomModal(
          imgEl.getAttribute("data-zoom-src"),
          imgEl.getAttribute("data-zoom-label")
        );
      });
    });
  }

  async function openLesson(lessonId) {
    currentLessonId = lessonId;
    el.homeView.classList.add("hidden");
    el.lessonView.classList.remove("hidden");
    el.btnBackMenu.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "instant" });

    el.lessonBadge.textContent = `Bài ${lessonId}`;
    const indexInfo = lessonsIndex.find((x) => x.id === lessonId);

    try {
      const res = await fetch(`data/${lessonId}.json`);
      if (!res.ok) {
        el.lessonTitle.textContent = `Bài ${lessonId}. ${indexInfo ? indexInfo.shortTitle : ""}`;
        el.lessonSummary.textContent = "Nội dung chi tiết bài này sẽ được hoàn thiện ở Bước 3 (sau khi bạn duyệt giao diện và cách viết của Bài 14.1 ở Bước 2).";
        renderCircuitMedia(lessonId);
        el.componentsContainer.innerHTML = `<p class="section-subhint">Đang chờ duyệt Bước 2 để viết tiếp Bước 3.</p>`;
        el.howItWorksList.innerHTML = "";
        el.switchTableNote.textContent = "";
        el.switchTableBody.innerHTML = "";
        el.qaContainer.innerHTML = "";
        el.docsContainer.innerHTML = "";
        return;
      }

      const data = await res.json();
      renderLessonData(data);
    } catch (err) {
      el.lessonTitle.textContent = `Bài ${lessonId}`;
      el.lessonSummary.textContent = `Không đọc được dữ liệu bài ${lessonId} (${err.message}).`;
    }
  }

  function renderLessonData(data) {
    el.lessonBadge.textContent = `Bài ${data.id}`;
    el.lessonTitle.textContent = data.title;
    el.lessonSummary.textContent = data.summary;

    // 2. Ảnh mạch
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

    // 6. Thầy có thể hỏi (bấm mới hiện câu trả lời)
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
      throw new Error("Thiếu thông tin Owner, Tên Repo hoặc GitHub Token trong mục Cài đặt.");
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
        throw new Error("GitHub từ chối Token (401). Hãy kiểm tra lại Token đã dán hoặc hạn sử dụng của Token.");
      }
      if (res.status === 403 || res.status === 404) {
        throw new Error(
          `Không truy cập hoặc ghi được vào repo ${cfg.owner}/${cfg.repo} (mã ${res.status}: ${detail}). Hãy kiểm tra đúng tên Owner/Repo/Branch và chắc chắn Fine-grained Token đã bật quyền "Contents: Read and write" cho repo này.`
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

  // ==================== UPDATE CIRCUIT MODAL ====================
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
          <div class="thumb-name">${escapeHtml(src.split("/").pop())}</div>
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

    if (!navigator.onLine) {
      showUpdateError("Bạn đang mất mạng. Ảnh bạn vừa chọn vẫn được giữ nguyên trên khung này — hãy bật mạng rồi bấm Lưu lại.");
      return;
    }

    // 1. Kiểm tra link Tinkercad trước khi gọi API
    const parsedTc = parseTinkercadInput(el.tinkercadInput.value);
    if (!parsedTc.ok) {
      showUpdateError(parsedTc.error);
      return;
    }

    const cfg = getGithubConfig();
    if (!cfg.token || !cfg.owner || !cfg.repo) {
      showUpdateError("Bạn chưa điền đủ Owner, Tên Repo và GitHub Token trong mục ⚙️ Cài đặt. Ảnh vừa chọn vẫn được giữ nguyên.");
      return;
    }

    el.btnSaveCircuit.disabled = true;
    const originalBtnText = el.btnSaveCircuit.textContent;
    el.btnSaveCircuit.textContent = "⏳ Đang lưu lên GitHub...";

    try {
      // 2. Upload lần lượt từng ảnh mới vào thư mục images/ trên GitHub repo
      const uploadedPaths = [];
      const uploadedDataUrlsForInstantView = {};

      for (let i = 0; i < pendingUploadFiles.length; i++) {
        const fileObj = pendingUploadFiles[i].file;
        const ext = sanitizeExt(fileObj.name);
        const safeId = currentLessonId.replace(/[^0-9.]/g, "");
        const stamp = Date.now() + "-" + (i + 1);
        const repoImgPath = `images/${safeId}-${stamp}.${ext}`;

        el.btnSaveCircuit.textContent = `⏳ Đang tải ảnh ${i + 1}/${pendingUploadFiles.length}...`;
        const buffer = await fileObj.arrayBuffer();
        const b64 = arrayBufferToBase64(buffer);

        await putRepoFile(
          repoImgPath,
          b64,
          `Upload ảnh mạch bài ${currentLessonId} (${repoImgPath})`
        );

        uploadedPaths.push(repoImgPath);
        const mime = fileObj.type || "image/png";
        uploadedDataUrlsForInstantView[repoImgPath] = `data:${mime};base64,${b64}`;
      }

      // 3. Đọc data/circuits.json mới nhất từ GitHub để lấy SHA rồi cập nhật
      el.btnSaveCircuit.textContent = "⏳ Đang cập nhật danh mục mạch...";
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
        // Nếu file chưa tồn tại trên nhánh thì tạo mới, còn lỗi quyền/token thì ném ra
        if (!/404/.test(err.message)) {
          throw err;
        }
      }

      const finalImages = [...draftExistingImages, ...uploadedPaths];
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

      //4. Đưa ảnh mới vào Cache của Service Worker để xem ngay lập tức không cần đợi GitHub Pages build 30-60s
      if ("caches" in window) {
        try {
          const cache = await caches.open("ckdtlab-runtime-v2");
          for (const p of uploadedPaths) {
            const dataUrl = uploadedDataUrlsForInstantView[p];
            const resp = await fetch(dataUrl);
            await cache.put(new Request(p), resp);
          }
          await cache.put(
            new Request("data/circuits.json"),
            new Response(jsonText, { headers: { "Content-Type": "application/json" } })
          );
        } catch (_) {
          // Không chặn luồng chính nếu trình duyệt hạn chế Cache API
        }
      }

      // 5. Cập nhật giao diện và giải phóng danh sách file tạm (chỉ xóa khi ĐÃ LƯU THÀNH CÔNG)
      circuitsMap = remoteCircuits.items;
      pendingUploadFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      pendingUploadFiles = [];
      el.circuitFilesInput.value = "";
      draftExistingImages = [...finalImages];

      renderExistingImagesDraft();
      renderPendingFilesPreview();
      renderCircuitMedia(currentLessonId);

      showUpdateSuccess(
        "Đã lưu thành công lên GitHub Repo! Điện thoại và các trình duyệt khác mở trang (sau ~30–60 giây GitHub Pages cập nhật) sẽ thấy ngay."
      );
    } catch (err) {
      // LƯU LỖI: Báo rõ tiếng Việt và GIỮ NGUYÊN pendingUploadFiles để không phải chọn lại
      showUpdateError(
        `Lưu không thành công: ${err.message} (Ảnh bạn vừa chọn vẫn đang được giữ lại bên dưới, sửa xong bấm Lưu lại ngay).`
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
    localStorage.setItem(STORAGE_KEYS.OWNER, el.ghOwnerInput.value.trim());
    localStorage.setItem(STORAGE_KEYS.REPO, el.ghRepoInput.value.trim());
    localStorage.setItem(STORAGE_KEYS.BRANCH, el.ghBranchInput.value.trim() || "main");
    localStorage.setItem(STORAGE_KEYS.TOKEN, el.ghTokenInput.value.trim());

    if (currentLessonId) {
      renderCircuitMedia(currentLessonId);
    }
    showSettingsAlert("Đã lưu cài đặt vào trình duyệt của bạn.", false);
  }

  async function testGithubConnection() {
    saveSettings();
    el.btnTestGh.disabled = true;
    el.btnTestGh.textContent = "Đang kiểm tra...";
    try {
      const repoInfo = await githubRequest("");
      const canPush = repoInfo.permissions && repoInfo.permissions.push;
      showSettingsAlert(
        `Kết nối thành công tới repo "${repoInfo.full_name}"! ${
          canPush ? "Token có quyền ghi hợp lệ." : "Lưu ý: hãy đảm bảo Token đã bật quyền Contents: Read and write."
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

  function clearTokenFromBrowser() {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    el.ghTokenInput.value = "";
    if (currentLessonId) {
      renderCircuitMedia(currentLessonId);
    }
    showSettingsAlert("Đã xóa Token khỏi trình duyệt. Web chuyển về chế độ Chỉ xem.", false);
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
      // Chủ động làm ấm bộ nhớ đệm cho toàn bộ 12 bài và toàn bộ ảnh hiện có trong circuits.json
      const warmUrls = [];
      lessonsIndex.forEach((l) => {
        if (l.ready) warmUrls.push(`data/${l.id}.json`);
      });
      Object.values(circuitsMap).forEach((entry) => {
        if (entry && Array.isArray(entry.images)) {
          entry.images.forEach((img) => warmUrls.push(img));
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
    } catch (_) {
      // Bỏ qua nếu mở trực tiếp bằng giao thức file://
    }
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    el.quickSearchInput.addEventListener("input", (e) => {
      renderHomeGrid(e.target.value);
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

    // Nút mở/đóng tất cả câu hỏi đáp
    el.btnToggleAllQA.addEventListener("click", () => {
      const items = Array.from(el.qaContainer.querySelectorAll("details.qa-item"));
      const anyClosed = items.some((d) => !d.open);
      items.forEach((d) => {
        d.open = anyClosed;
      });
      el.btnToggleAllQA.textContent = anyClosed ? "Thu gọn đáp án" : "Mở hết đáp án";
    });

    // Nút lên đầu trang khi cuộn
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

    // Phóng to ảnh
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

    // Cập nhật mạch
    el.btnUpdateCircuit.addEventListener("click", openUpdateCircuitModal);
    el.btnCloseUpdateModal.addEventListener("click", closeUpdateCircuitModal);
    el.btnCancelUpdate.addEventListener("click", closeUpdateCircuitModal);
    el.circuitFilesInput.addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      files.forEach((file) => {
        pendingUploadFiles.push({
          file,
          previewUrl: URL.createObjectURL(file)
        });
      });
      // Reset input để có thể chọn tiếp thêm file lần nữa mà không mất danh sách đã chọn
      el.circuitFilesInput.value = "";
      renderPendingFilesPreview();
    });
    el.btnSaveCircuit.addEventListener("click", handleSaveCircuit);

    // Cài đặt GitHub Token
    el.btnOpenSettings.addEventListener("click", openSettingsModal);
    el.btnCloseSettingsModal.addEventListener("click", closeSettingsModal);
    el.btnSaveSettings.addEventListener("click", saveSettings);
    el.btnTestGh.addEventListener("click", testGithubConnection);
    el.btnClearToken.addEventListener("click", clearTokenFromBrowser);

    // Phím tắt Esc đóng modal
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

  // ==================== KHỞI ĐỘNG ====================
  async function init() {
    bindEvents();
    updateNetworkBadge();
    try {
      await loadInitialData();
      renderHomeGrid();
      handleRouteChange();
      registerOfflineWorker();
    } catch (err) {
      el.lessonGrid.innerHTML = `
        <div class="card">
          <p style="color:#dc2626; font-weight:700;">Lỗi khởi tạo dữ liệu: ${escapeHtml(err.message)}</p>
          <p style="margin-top:6px;">Lưu ý: Hãy mở web thông qua máy chủ tĩnh (ví dụ <code>python -m http.server</code>, VS Code Live Server, hoặc GitHub Pages) thay vì nháy đúp file trực tiếp.</p>
        </div>
      `;
    }
  }

  init();
})();
