(() => {
  let active = false;
  let startX = 0;
  let startY = 0;
  let box = null;
  let overlay = null;
  let hint = null;
  let selectionRect = null;
  let resultBox = null;
  let resultText = null;
  let selectorVisible = true;
  let selectionStarting = false;
  let uiOpacity = 0.82;

  const style = document.createElement("style");
  style.textContent = `
    #aisc-overlay{position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.08)}
    #aisc-box{position:fixed;z-index:2147483647;border:1px solid rgba(255,255,255,.9);background:rgba(80,150,255,.12);box-shadow:0 0 0 99999px rgba(0,0,0,.22);pointer-events:none}
    #aisc-hint{position:fixed;left:50%;top:18px;transform:translateX(-50%);padding:8px 12px;border-radius:9px;background:rgba(0,0,0,.72);color:#fff;font:12px/1.3 system-ui,sans-serif;pointer-events:none}
    html.aisc-selection-active,html.aisc-selection-active *,html.aisc-selection-active *::before,html.aisc-selection-active *::after{cursor:crosshair !important}
    #aisc-result{position:fixed;right:18px;bottom:18px;width:min(430px,calc(100vw - 36px));max-height:55vh;overflow:auto;z-index:2147483647;padding:14px 16px;border:1px solid rgba(255,255,255,var(--aisc-border-alpha,.115));border-radius:14px;background:rgba(0,0,0,var(--aisc-background-alpha,.45));backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 12px 40px rgba(0,0,0,var(--aisc-shadow-alpha,.33));color:#fff;font:13px/1.5 system-ui,sans-serif;white-space:pre-wrap;word-break:break-word}
    #aisc-result.aisc-hidden{display:none}
  `;
  (document.head || document.documentElement).appendChild(style);

  async function startSelection() {
    if (active || selectionStarting) return;
    selectionStarting = true;
    const settings = await chrome.storage.local.get({ selectorInvisible: false }).catch(() => ({ selectorInvisible: false }));
    selectorVisible = !Boolean(settings.selectorInvisible);
    active = true;
    selectionStarting = false;
    selectionRect = null;
    document.documentElement.classList.add("aisc-selection-active");
    renderSelector();
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("mouseup", onUp, true);
  }

  function onDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startX = e.clientX;
    startY = e.clientY;
    selectionRect = { x: startX, y: startY, width: 0, height: 0 };
    box?.remove();
    updateBox(e.clientX, e.clientY);
  }

  function onMove(e) {
    if (!selectionRect) return;
    e.preventDefault();
    e.stopPropagation();
    updateBox(e.clientX, e.clientY);
  }

  function onUp(e) {
    if (!selectionRect) return;
    e.preventDefault();
    e.stopPropagation();
    updateBox(e.clientX, e.clientY);
  }

  function updateBox(endX, endY) {
    const x = Math.min(startX, endX);
    const y = Math.min(startY, endY);
    selectionRect = { x, y, width: Math.abs(endX - startX), height: Math.abs(endY - startY) };
    if (!selectorVisible) return;
    if (!box) createBox();
    box.style.left = `${selectionRect.x}px`;
    box.style.top = `${selectionRect.y}px`;
    box.style.width = `${selectionRect.width}px`;
    box.style.height = `${selectionRect.height}px`;
  }

  function finishSelection() {
    if (!active || !selectionRect) return;
    const rect = selectionRect;
    if (rect.width < 4 || rect.height < 4) return;
    const dpr = window.devicePixelRatio || 1;
    cleanupSelection();
    chrome.runtime.sendMessage({
      type: "capture-request",
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, dpr }
    });
    showResult("Analyzing…");
  }

  function cleanupSelection() {
    active = false;
    overlay?.remove();
    box?.remove();
    overlay = null;
    box = null;
    hint = null;
    selectionRect = null;
    document.documentElement.classList.remove("aisc-selection-active");
    document.removeEventListener("mousedown", onDown, true);
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("mouseup", onUp, true);
  }

  function createBox() {
    if (!selectorVisible || !selectionRect || box) return;
    box = document.createElement("div");
    box.id = "aisc-box";
    document.documentElement.appendChild(box);
    box.style.left = `${selectionRect.x}px`;
    box.style.top = `${selectionRect.y}px`;
    box.style.width = `${selectionRect.width}px`;
    box.style.height = `${selectionRect.height}px`;
  }

  function renderSelector() {
    if (!active) return;
    if (!selectorVisible) {
      overlay?.remove();
      box?.remove();
      overlay = null;
      box = null;
      hint = null;
      return;
    }
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "aisc-overlay";
      hint = document.createElement("div");
      hint.id = "aisc-hint";
      hint.textContent = "Drag to select • Enter to send • Esc to cancel";
      overlay.appendChild(hint);
      document.documentElement.appendChild(overlay);
    }
    createBox();
  }

  function toggleSelectorVisibility() {
    if (!active) return;
    selectorVisible = !selectorVisible;
    renderSelector();
    chrome.storage.local.set({ selectorInvisible: !selectorVisible }).catch(() => {});
  }

  function cancelSelection() {
    cleanupSelection();
  }

  function ensureResult() {
    if (resultBox) return;
    resultBox = document.createElement("div");
    resultBox.id = "aisc-result";
    applyResultOpacity();
    resultText = document.createElement("div");
    resultBox.appendChild(resultText);
    document.documentElement.appendChild(resultBox);
  }

  function showResult(text) {
    ensureResult();
    resultBox.classList.remove("aisc-hidden");
    resultText.textContent = text;
  }

  function closeResult() {
    resultBox?.remove();
    resultBox = null;
    resultText = null;
  }

  function applyResultOpacity() {
    if (!resultBox) return;
    resultBox.style.setProperty("--aisc-border-alpha", String(0.14 * uiOpacity));
    resultBox.style.setProperty("--aisc-background-alpha", String(0.55 * uiOpacity));
    resultBox.style.setProperty("--aisc-shadow-alpha", String(0.4 * uiOpacity));
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && active) {
      e.preventDefault();
      cancelSelection();
      return;
    }
    if (e.key === "Enter" && active) {
      e.preventDefault();
      finishSelection();
      return;
    }
    if (e.key.toLowerCase() === "t" && active) {
      if (e.repeat) return;
      e.preventDefault();
      toggleSelectorVisibility();
      return;
    }
    if (active || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const target = e.target;
    const typing = target && (target.matches?.("input,textarea,select") || target.isContentEditable);
    if (typing) return;
    if (e.key.toLowerCase() === "c") {
      e.preventDefault();
      startSelection();
      return;
    }
    if (!resultBox) return;
    if (e.key.toLowerCase() === "m") {
      resultBox.classList.add("aisc-hidden");
    } else if (e.key.toLowerCase() === "o") {
      resultBox.classList.remove("aisc-hidden");
    } else if (e.key.toLowerCase() === "e") {
      closeResult();
    }
  }, true);

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "start-selection") startSelection();
    if (message?.type === "ai-status") {
      if (message.status === "retrying") {
        showResult(`Retrying… (${message.attempt}/${message.max})`);
      } else if (message.status === "switching-api") {
        showResult(`API limit reached\nSwitching from API ${message.from} → API ${message.to}...`);
      } else if (message.status === "thinking") {
        showResult("Analyzing…");
      }
    }
    if (message?.type === "ai-result") {
      if (message.error) showResult(message.plainError ? message.error : `Error: ${message.error}`);
      else showResult(message.text || "No response.");
    }
  });

  chrome.storage.local.get({ uiOpacity: 82 }).then(settings => {
    uiOpacity = Math.max(15, Math.min(100, Number(settings.uiOpacity) || 82)) / 100;
    applyResultOpacity();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.uiOpacity) {
      uiOpacity = Math.max(15, Math.min(100, Number(changes.uiOpacity.newValue) || 82)) / 100;
      applyResultOpacity();
    }
    if (changes.selectorInvisible && active) {
      selectorVisible = !Boolean(changes.selectorInvisible.newValue);
      renderSelector();
    }
  });
})();
