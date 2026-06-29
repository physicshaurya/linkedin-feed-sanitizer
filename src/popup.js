/* popup.js — small control panel + live stats. */
(function () {
  const DEFAULTS = window.DEFAULT_SETTINGS;
  let settings = Object.assign({}, DEFAULTS);

  const els = {
    enabled: document.getElementById('enabled'),
    hidePromoted: document.getElementById('hidePromoted'),
    hideSuggested: document.getElementById('hideSuggested'),
    hidePolls: document.getElementById('hidePolls'),
    hideAiSlop: document.getElementById('hideAiSlop'),
    mode: document.getElementById('mode'),
    quickMute: document.getElementById('quick-mute'),
    addMute: document.getElementById('add-mute'),
    openOptions: document.getElementById('open-options'),
    statHidden: document.getElementById('stat-hidden'),
    statKept: document.getElementById('stat-kept'),
  };

  function render() {
    els.enabled.checked = !!settings.enabled;
    els.hidePromoted.checked = !!settings.hidePromoted;
    els.hideSuggested.checked = !!settings.hideSuggested;
    els.hidePolls.checked = !!settings.hidePolls;
    els.hideAiSlop.checked = !!settings.hideAiSlop;
    els.mode.value = settings.mode || 'hide';
  }

  function save() {
    chrome.storage.local.set({ settings });
  }

  function bindToggle(el, key) {
    el.addEventListener('change', () => {
      settings[key] = el.checked;
      save();
    });
  }

  bindToggle(els.enabled, 'enabled');
  bindToggle(els.hidePromoted, 'hidePromoted');
  bindToggle(els.hideSuggested, 'hideSuggested');
  bindToggle(els.hidePolls, 'hidePolls');
  bindToggle(els.hideAiSlop, 'hideAiSlop');

  els.mode.addEventListener('change', () => {
    settings.mode = els.mode.value;
    save();
  });

  els.addMute.addEventListener('click', () => {
    const w = (els.quickMute.value || '').trim();
    if (!w) return;
    settings.muteKeywords = settings.muteKeywords || [];
    if (!settings.muteKeywords.includes(w)) settings.muteKeywords.push(w);
    els.quickMute.value = '';
    save();
  });
  els.quickMute.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') els.addMute.click();
  });

  els.openOptions.addEventListener('click', () => chrome.runtime.openOptionsPage());

  // Live stats from the active tab's content script.
  function refreshStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return;
      chrome.tabs.sendMessage(tabs[0].id, { type: 'fs-get-stats' }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        els.statHidden.textContent = res.stats.hidden || 0;
        els.statKept.textContent = res.stats.kept || 0;
      });
    });
  }

  chrome.storage.local.get('settings', (res) => {
    if (res && res.settings) settings = Object.assign({}, DEFAULTS, res.settings);
    render();
    refreshStats();
  });
})();
