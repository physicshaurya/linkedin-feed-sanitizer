/* popup.js — small control panel + live stats. */
(function () {
  const DEFAULTS = window.DEFAULT_SETTINGS;
  let settings = Object.assign({}, DEFAULTS);

  const els = {
    enabled: document.getElementById('enabled'),
    hidePromoted: document.getElementById('hidePromoted'),
    hideSocialActivity: document.getElementById('hideSocialActivity'),
    hideSuggested: document.getElementById('hideSuggested'),
    hidePolls: document.getElementById('hidePolls'),
    hideAiSlop: document.getElementById('hideAiSlop'),
    allowOnlyMode: document.getElementById('allowOnlyMode'),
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
    els.hideSocialActivity.checked = !!settings.hideSocialActivity;
    els.hideSuggested.checked = !!settings.hideSuggested;
    els.hidePolls.checked = !!settings.hidePolls;
    els.hideAiSlop.checked = !!settings.hideAiSlop;
    els.allowOnlyMode.checked = !!settings.allowOnlyMode;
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
  bindToggle(els.hideSocialActivity, 'hideSocialActivity');
  bindToggle(els.hideSuggested, 'hideSuggested');
  bindToggle(els.hidePolls, 'hidePolls');
  bindToggle(els.hideAiSlop, 'hideAiSlop');
  bindToggle(els.allowOnlyMode, 'allowOnlyMode');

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

  // Live stats + transparent review log from the active tab's content script.
  let lastLog = [];
  function refreshStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return;
      chrome.tabs.sendMessage(tabs[0].id, { type: 'fs-get-stats' }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        els.statHidden.textContent = res.stats.hidden || 0;
        els.statKept.textContent = res.stats.kept || 0;
        lastLog = res.reviewLog || [];
        renderLog();
      });
    });
  }

  const logEl = document.getElementById('review-log');
  const toggleLog = document.getElementById('toggle-log');
  function renderLog() {
    logEl.innerHTML = '';
    if (!lastLog.length) {
      const li = document.createElement('li');
      li.className = 'review-empty';
      li.textContent = 'Nothing hidden on this page yet.';
      logEl.appendChild(li);
      return;
    }
    for (const e of lastLog.slice(0, 50)) {
      const li = document.createElement('li');
      const who = document.createElement('strong');
      who.textContent = e.author;
      const why = document.createElement('span');
      why.className = 'review-why';
      why.textContent = ' — ' + e.reason;
      li.appendChild(who);
      li.appendChild(why);
      logEl.appendChild(li);
    }
  }
  toggleLog.addEventListener('click', () => {
    const showing = logEl.hidden;
    logEl.hidden = !showing;
    toggleLog.textContent = showing ? 'Hide what was hidden ▴' : 'Show what was hidden ▾';
  });

  // Keep stats + the review log live while the popup is open. The content
  // script broadcasts {type:'fs-stats'} as it processes posts on scroll; we
  // re-pull via refreshStats (the broadcast payload omits the review log).
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'fs-stats') refreshStats();
    });
  }

  chrome.storage.local.get('settings', (res) => {
    if (res && res.settings) settings = Object.assign({}, DEFAULTS, res.settings);
    render();
    refreshStats();
  });
})();
