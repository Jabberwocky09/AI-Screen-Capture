const MODE_PRESETS = {
  quick: { geminiThinking: "minimal", geminiResolution: "low", maxOutputTokens: 700, temperature: 1.0, maxDimension: 1400 },
  normal: { geminiThinking: "low", geminiResolution: "medium", maxOutputTokens: 1100, temperature: 1.0, maxDimension: 1800 },
  detailed: { geminiThinking: "medium", geminiResolution: "high", maxOutputTokens: 1800, temperature: 1.0, maxDimension: 2400 }
};

const defaults = {
  apiKey: "",
  apiKey2: "",
  apiKey3: "",
  model: "gemini-3.6-flash",
  mode: "quick",
  imageOptimization: "smart",
  maxDimension: 1800,
  jpegQuality: 0.88,
  retryCount: 3,
  geminiThinking: "minimal",
  geminiResolution: "low",
  maxOutputTokens: 700,
  temperature: 1.0,
  prompt: "Analyze the selected screenshot and answer the user's request directly. Be concise. If it contains code or an error, identify the relevant issue and give the fix. Do not describe the image unless necessary.",
  uiOpacity: 82,
  selectorInvisible: false,
  stats: { requests: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, totalTokens: 0 }
};

const $ = id => document.getElementById(id);

function setPopupOpacity(value) {
  const opacity = Math.max(15, Math.min(100, Number(value) || defaults.uiOpacity));
  document.body.style.setProperty("--ui-opacity", String(opacity / 100));
  $("uiOpacityValue").textContent = `${opacity}%`;
}

async function load() {
  const s = await chrome.storage.local.get(defaults);
  $("apiKey").value = s.apiKey || "";
  $("apiKey2").value = s.apiKey2 || "";
  $("apiKey3").value = s.apiKey3 || "";
  $("model").value = s.model || defaults.model;
  $("prompt").value = s.prompt || defaults.prompt;
  $("mode").value = MODE_PRESETS[s.mode] ? s.mode : "quick";
  $("imageOptimization").value = s.imageOptimization || defaults.imageOptimization;
  $("maxDimension").value = s.maxDimension || defaults.maxDimension;
  $("jpegQuality").value = s.jpegQuality || defaults.jpegQuality;
  $("retryCount").value = s.retryCount ?? defaults.retryCount;
  $("geminiThinking").value = s.geminiThinking || defaults.geminiThinking;
  $("geminiResolution").value = s.geminiResolution || defaults.geminiResolution;
  $("maxOutputTokens").value = s.maxOutputTokens || defaults.maxOutputTokens;
  $("temperature").value = s.temperature ?? defaults.temperature;
  $("uiOpacity").value = s.uiOpacity ?? defaults.uiOpacity;
  $("selectorInvisible").checked = Boolean(s.selectorInvisible);
  setPopupOpacity($("uiOpacity").value);
  renderStats(s.stats || defaults.stats);
}

async function save() {
  await chrome.storage.local.set({
    apiKey: $("apiKey").value.trim(),
    apiKey2: $("apiKey2").value.trim(),
    apiKey3: $("apiKey3").value.trim(),
    model: $("model").value.trim() || defaults.model,
    prompt: $("prompt").value.trim() || defaults.prompt,
    mode: $("mode").value,
    imageOptimization: $("imageOptimization").value,
    maxDimension: Math.max(600, Math.min(4000, Number($("maxDimension").value) || 1800)),
    jpegQuality: Math.max(0.5, Math.min(1, Number($("jpegQuality").value) || 0.88)),
    retryCount: Math.max(0, Math.min(5, Number($("retryCount").value) || 3)),
    geminiThinking: $("geminiThinking").value,
    geminiResolution: $("geminiResolution").value,
    maxOutputTokens: Math.max(32, Math.min(8192, Number($("maxOutputTokens").value) || 700)),
    temperature: Math.max(0, Math.min(2, Number($("temperature").value ?? 1))),
    uiOpacity: Math.max(15, Math.min(100, Number($("uiOpacity").value) || defaults.uiOpacity)),
    selectorInvisible: $("selectorInvisible").checked
  });
  $("saved").textContent = "Saved.";
  setTimeout(() => $("saved").textContent = "", 1500);
}

function applyPreset(mode) {
  const p = MODE_PRESETS[mode] || MODE_PRESETS.quick;
  $("geminiThinking").value = p.geminiThinking;
  $("geminiResolution").value = p.geminiResolution;
  $("maxOutputTokens").value = p.maxOutputTokens;
  $("temperature").value = p.temperature;
  $("maxDimension").value = p.maxDimension;
}

function renderStats(s) {
  $("requests").textContent = Number(s.requests || 0).toLocaleString();
  $("inputTokens").textContent = Number(s.inputTokens || 0).toLocaleString();
  $("outputTokens").textContent = Number(s.outputTokens || 0).toLocaleString();
  $("thinkingTokens").textContent = Number(s.thinkingTokens || 0).toLocaleString();
  $("totalTokens").textContent = Number(s.totalTokens || 0).toLocaleString();
}

$("save").addEventListener("click", save);
$("mode").addEventListener("change", () => applyPreset($("mode").value));
$("uiOpacity").addEventListener("input", () => setPopupOpacity($("uiOpacity").value));
$("selectorInvisible").addEventListener("change", async () => {
  await chrome.storage.local.set({ selectorInvisible: $("selectorInvisible").checked });
  $("saved").textContent = $("selectorInvisible").checked ? "Selector starts invisible." : "Selector starts visible.";
  setTimeout(() => $("saved").textContent = "", 1500);
});
$("start").addEventListener("click", async () => {
  await save();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "start-selection" }).catch(() => {});
  window.close();
});
$("resetStats").addEventListener("click", async () => {
  const stats = { ...defaults.stats };
  await chrome.storage.local.set({ stats });
  renderStats(stats);
});
load();
