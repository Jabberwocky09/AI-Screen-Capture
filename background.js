const DEFAULTS = {
  apiKey: "",
  apiKey2: "",
  apiKey3: "",
  model: "gemini-3.6-flash",
  prompt: "Analyze the selected screenshot and answer the user's request directly. Be concise. If it contains code or an error, identify the relevant issue and give the fix. Do not describe the image unless necessary.",
  mode: "quick",
  imageOptimization: "smart",
  maxDimension: 1800,
  jpegQuality: 0.88,
  retryCount: 3,
  geminiThinking: "minimal",
  geminiResolution: "low",
  maxOutputTokens: 700,
  temperature: 1.0,
  uiOpacity: 82,
  selectorInvisible: false
};

const MODE_CONFIG = {
  quick: { label: "Quick", geminiThinking: "minimal", geminiResolution: "low", maxOutputTokens: 700, temperature: 1.0, maxDimension: 1400 },
  normal: { label: "Normal", geminiThinking: "low", geminiResolution: "medium", maxOutputTokens: 1100, temperature: 1.0, maxDimension: 1800 },
  detailed: { label: "Detailed", geminiThinking: "medium", geminiResolution: "high", maxOutputTokens: 1800, temperature: 1.0, maxDimension: 2400 }
};

chrome.commands.onCommand.addListener(async command => {
  if (command !== "start-selection") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "start-selection" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "capture-request" || !sender.tab?.id) return;
  handleCapture(sender.tab.id, message.rect).catch(error => {
    sendResult(sender.tab.id, {
      type: "ai-result",
      error: cleanError(error),
      plainError: Boolean(error?.userFacingStatus)
    });
  });
  return true;
});

async function handleCapture(tabId, rect) {
  const settings = await chrome.storage.local.get(DEFAULTS);
  const mode = MODE_CONFIG[settings.mode] || MODE_CONFIG.quick;
  const maxDimension = Number(settings.maxDimension) || mode.maxDimension;
  const optimized = await captureAndOptimize(tabId, rect, maxDimension, Number(settings.jpegQuality) || 0.88, settings.imageOptimization, mode.label);

  sendResult(tabId, { type: "ai-status", status: "thinking" });
  const result = await askAI(optimized.dataUrl, settings, mode, optimized.stats, tabId);
  sendResult(tabId, { type: "ai-result", text: result.text, usage: result.usage });
  await recordUsage(result.usage);
}

async function captureAndOptimize(tabId, rect, maxDimension, jpegQuality, optimization, modeLabel) {
  const screenshot = await chrome.tabs.captureVisibleTab(null, { format: "png" });
  const crop = await chrome.scripting.executeScript({
    target: { tabId },
    args: [screenshot, rect, maxDimension, jpegQuality, optimization, modeLabel],
    func: async (dataUrl, r, maxDim, quality, optimizationMode, currentMode) => {
      const img = new Image();
      img.src = dataUrl;
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });

      const dpr = Number(r.dpr) || window.devicePixelRatio || 1;
      const sx = Math.max(0, Math.round(r.x * dpr));
      const sy = Math.max(0, Math.round(r.y * dpr));
      const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(r.width * dpr)));
      const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(r.height * dpr)));

      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      let edgeScore = 0;
      let samples = 0;
      try {
        const sampleW = Math.min(240, outW);
        const sampleH = Math.min(240, outH);
        const sampleCanvas = document.createElement("canvas");
        sampleCanvas.width = sampleW;
        sampleCanvas.height = sampleH;
        const sctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(canvas, 0, 0, sampleW, sampleH);
        const pixels = sctx.getImageData(0, 0, sampleW, sampleH).data;
        let prev = null;
        for (let y = 0; y < sampleH; y += 2) {
          for (let x = 0; x < sampleW; x += 2) {
            const i = (y * sampleW + x) * 4;
            const gray = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
            if (prev !== null && Math.abs(gray - prev) > 35) edgeScore++;
            prev = gray;
            samples++;
          }
        }
      } catch {}
      const edgeDensity = samples ? edgeScore / samples : 0;
      const smartKind = edgeDensity > 0.14 ? "text-ui" : "image";

      const isSmall = outW <= 900 && outH <= 900;
      const useJpeg = optimizationMode === "jpeg" || (optimizationMode === "smart" && !isSmall && smartKind === "image");
      const type = useJpeg ? "image/jpeg" : "image/png";
      const optimizedDataUrl = canvas.toDataURL(type, type === "image/jpeg" ? quality : undefined);

      return {
        dataUrl: optimizedDataUrl,
        stats: {
          sourceWidth: sw, sourceHeight: sh, outputWidth: outW, outputHeight: outH,
          edgeDensity, smartKind, format: type === "image/jpeg" ? "jpeg" : "png", mode: currentMode
        }
      };
    }
  });

  if (!crop?.[0]?.result?.dataUrl) throw new Error("Could not crop the selected area.");
  return crop[0].result;
}

async function askAI(imageDataUrl, settings, mode, imageStats, tabId) {
  const keys = getApiKeys(settings);
  if (!keys.length) throw new Error("No Gemini API key is configured. Open the extension settings and add API Key 1.");
  return askGemini(imageDataUrl, settings, mode, imageStats, tabId, keys);
}

function getApiKeys(settings) {
  const rawKeys = [settings.apiKey, settings.apiKey2, settings.apiKey3]
    .map((key, index) => ({ key: String(key || "").trim(), index: index + 1 }))
    .filter(item => item.key);
  const seen = new Set();
  return rawKeys.filter(item => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

function getEffectiveConfig(settings, mode) {
  return {
    thinking: settings.geminiThinking || mode.geminiThinking,
    resolution: settings.geminiResolution || mode.geminiResolution,
    maxOutputTokens: Math.max(32, Math.min(8192, Number(settings.maxOutputTokens) || mode.maxOutputTokens)),
    temperature: Math.max(0, Math.min(2, Number(settings.temperature ?? mode.temperature))),
    prompt: String(settings.prompt || DEFAULTS.prompt).trim()
  };
}

function buildPrompt(settings, mode, imageStats) {
  const config = getEffectiveConfig(settings, mode);
  return `${config.prompt}\n\nMode: ${mode.label}. Keep the final answer concise. Image optimized to ${imageStats.outputWidth}x${imageStats.outputHeight}.`;
}

async function askGemini(imageDataUrl, settings, mode, imageStats, tabId, keys) {
  const model = settings.model || DEFAULTS.model;
  const config = getEffectiveConfig(settings, mode);
  const base64 = imageDataUrl.split(",")[1];
  const mimeType = imageDataUrl.match(/^data:([^;]+);/)?.[1] || "image/png";

  const imagePart = {
    inlineData: { mimeType, data: base64 }
  };

  if (config.resolution !== "unspecified") {
    imagePart.mediaResolution = { level: `media_resolution_${config.resolution}` };
  }

  const generationConfig = {
    maxOutputTokens: config.maxOutputTokens,
    temperature: config.temperature
  };

  if (/^gemini-3(?:\.|-|$)/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: config.thinking };
  }

  const body = {
    contents: [{
      role: "user",
      parts: [
        { text: buildPrompt(settings, mode, imageStats) },
        imagePart
      ]
    }],
    generationConfig
  };

  for (let position = 0; position < keys.length; position++) {
    const current = keys[position];
    const next = keys[position + 1];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(current.key)}`;

    try {
      return await requestWithRetry(async () => {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });

        if (!response.ok) throw await apiError(response);

        const data = await response.json();
        const text = data.candidates
          ?.flatMap(c => c.content?.parts || [])
          .map(p => p.text || "")
          .filter(Boolean)
          .join("\n")
          .trim();

        if (!text) throw new Error("Gemini returned no text.");

        const u = data.usageMetadata || {};
        return {
          text,
          usage: {
            inputTokens: Number(u.promptTokenCount || 0),
            outputTokens: Number(u.candidatesTokenCount || 0),
            thinkingTokens: Number(u.thoughtsTokenCount || 0),
            totalTokens: Number(u.totalTokenCount || 0)
          }
        };
      }, settings.retryCount, tabId);
    } catch (error) {
      if (!isQuotaOrRateLimit(error)) throw error;
      if (next) {
        sendResult(tabId, {
          type: "ai-status",
          status: "switching-api",
          from: current.index,
          to: next.index
        });
        continue;
      }
      const exhausted = new Error("All API limits reached\nNo available API keys remaining.");
      exhausted.userFacingStatus = true;
      throw exhausted;
    }
  }
}

async function requestWithRetry(fn, retryCount, tabId) {
  const retries = Math.max(0, Math.min(5, Number(retryCount) || 3));
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      // A quota/rate limit is handled by the API-key rotation loop, not retried here.
      if (isQuotaOrRateLimit(error) || !isRetryable(error) || attempt >= retries) throw error;
      attempt++;
      const delay = Math.min(16000, 1000 * (2 ** (attempt - 1)) + Math.floor(Math.random() * 500));
      sendResult(tabId, { type: "ai-status", status: "retrying", attempt, max: retries, delay });
      await sleep(delay);
    }
  }
}

async function apiError(response) {
  let detail = "";
  try {
    const data = await response.json();
    detail = data?.error?.message || data?.error?.status || data?.message || "";
  } catch {}
  const error = new Error(detail || `API request failed (${response.status}).`);
  error.status = response.status;
  return error;
}

function isRetryable(error) {
  if (error?.name === "TypeError") return true;
  return [408, 429, 500, 502, 503, 504].includes(Number(error?.status));
}

function isQuotaOrRateLimit(error) {
  const status = Number(error?.status);
  const detail = String(error?.message || "").toLowerCase();
  return status === 429 || (status === 403 && /(quota|rate.?limit|resource.?exhausted)/.test(detail));
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function recordUsage(usage) {
  const current = await chrome.storage.local.get({ stats: { requests: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, totalTokens: 0, lastProvider: "" } });
  const s = current.stats || {};
  s.requests = Number(s.requests || 0) + 1;
  s.inputTokens = Number(s.inputTokens || 0) + Number(usage?.inputTokens || 0);
  s.outputTokens = Number(s.outputTokens || 0) + Number(usage?.outputTokens || 0);
  s.thinkingTokens = Number(s.thinkingTokens || 0) + Number(usage?.thinkingTokens || 0);
  s.totalTokens = Number(s.totalTokens || 0) + Number(usage?.totalTokens || 0);
  await chrome.storage.local.set({ stats: s });
}

function sendResult(tabId, message) { chrome.tabs.sendMessage(tabId, message).catch(() => {}); }
function cleanError(error) { return error?.message || String(error) || "Unknown error."; }

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(DEFAULTS);
  await chrome.storage.local.set({ ...DEFAULTS, ...existing });
});
