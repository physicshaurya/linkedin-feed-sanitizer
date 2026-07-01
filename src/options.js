/* options.js — advanced settings editor. */
(function () {
  const DEFAULTS = window.DEFAULT_SETTINGS;
  let settings = Object.assign({}, DEFAULTS);

  const $ = (id) => document.getElementById(id);
  const linesToArr = (s) =>
    s
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
  const arrToLines = (a) => (a || []).join('\n');

  function render() {
    $('enabled').checked = settings.enabled !== false;
    $('muteKeywords').value = arrToLines(settings.muteKeywords);
    $('whitelistKeywords').value = arrToLines(settings.whitelistKeywords);
    $('muteAuthors').value = arrToLines(settings.muteAuthors);
    $('hidePromoted').checked = !!settings.hidePromoted;
    $('hideSocialActivity').checked = !!settings.hideSocialActivity;
    $('hideSuggested').checked = !!settings.hideSuggested;
    $('hidePolls').checked = !!settings.hidePolls;
    $('hideAiSlop').checked = !!settings.hideAiSlop;
    $('showBadges').checked = !!settings.showBadges;
    $('allowOnlyMode').checked = !!settings.allowOnlyMode;
    $('allowTopics').value = arrToLines(settings.allowTopics);
    $('allowAuthors').value = arrToLines(settings.allowAuthors);
    $('aiSlopThreshold').value = settings.aiSlopThreshold || 4;
    $('aiSlopThresholdVal').textContent = settings.aiSlopThreshold || 4;
    $('mode').value = settings.mode || 'hide';
  }

  function collect() {
    settings.enabled = $('enabled').checked;
    settings.muteKeywords = linesToArr($('muteKeywords').value);
    settings.whitelistKeywords = linesToArr($('whitelistKeywords').value);
    settings.muteAuthors = linesToArr($('muteAuthors').value);
    settings.hidePromoted = $('hidePromoted').checked;
    settings.hideSocialActivity = $('hideSocialActivity').checked;
    settings.hideSuggested = $('hideSuggested').checked;
    settings.hidePolls = $('hidePolls').checked;
    settings.hideAiSlop = $('hideAiSlop').checked;
    settings.showBadges = $('showBadges').checked;
    settings.allowOnlyMode = $('allowOnlyMode').checked;
    settings.allowTopics = linesToArr($('allowTopics').value);
    settings.allowAuthors = linesToArr($('allowAuthors').value);
    settings.aiSlopThreshold = parseInt($('aiSlopThreshold').value, 10);
    settings.mode = $('mode').value;
  }

  $('aiSlopThreshold').addEventListener('input', () => {
    $('aiSlopThresholdVal').textContent = $('aiSlopThreshold').value;
  });

  $('save').addEventListener('click', () => {
    collect();
    chrome.storage.local.set({ settings }, () => {
      const m = $('saved-msg');
      m.textContent = '✓ Saved';
      setTimeout(() => (m.textContent = ''), 1500);
    });
  });

  $('reset').addEventListener('click', () => {
    settings = Object.assign({}, DEFAULTS);
    render();
    chrome.storage.local.set({ settings });
  });

  chrome.storage.local.get('settings', (res) => {
    if (res && res.settings) settings = Object.assign({}, DEFAULTS, res.settings);
    render();
  });
})();
