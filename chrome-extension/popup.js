const STORAGE_KEY = 'simmerly_app_url';

const btn = document.getElementById('clipBtn');
const urlInput = document.getElementById('appUrlInput');
const statusEl = document.getElementById('status');

function setStatus(msg, cls = '') {
  statusEl.textContent = msg;
  statusEl.className = cls;
}

function normalizeAppUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    return `${parsed.origin}/`;
  } catch {
    return '';
  }
}

// Load saved Simmerly URL on popup open
chrome.storage.local.get([STORAGE_KEY], (res) => {
  if (res && typeof res[STORAGE_KEY] === 'string' && res[STORAGE_KEY]) {
    urlInput.value = res[STORAGE_KEY].replace(/\/+$/, '');
  }
});

urlInput.addEventListener('input', () => {
  const clean = normalizeAppUrl(urlInput.value);
  if (clean) {
    chrome.storage.local.set({ [STORAGE_KEY]: clean });
    setStatus('Simmerly URL saved.', 'ok');
  }
});

// Executed inside the active recipe page tab the user is already viewing
function extractRecipeFromCurrentTab() {
  function findRecipe(node) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = findRecipe(item);
        if (found) return found;
      }
      return null;
    }
    const t = node['@type'];
    const isRecipe =
      t === 'Recipe' ||
      (Array.isArray(t) && t.some((x) => String(x).toLowerCase() === 'recipe'));
    if (isRecipe) return node;
    if (node['@graph']) return findRecipe(node['@graph']);
    return null;
  }

  let jsonLd = '';
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const sc of scripts) {
    try {
      const parsed = JSON.parse(sc.textContent || '');
      const found = findRecipe(parsed);
      if (found) {
        jsonLd = JSON.stringify(found);
        break;
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  const ogImg =
    document.querySelector('meta[property="og:image"]') ||
    document.querySelector('meta[name="twitter:image"]');
  const imageUrl = ogImg && ogImg.getAttribute('content') ? ogImg.getAttribute('content') : '';
  const text = (document.body ? document.body.innerText : '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 10000);

  return {
    url: location.href,
    title: document.title || '',
    imageUrl,
    jsonLd,
    text,
  };
}

// Runs inside Simmerly's MAIN world. Persists to sessionStorage as a safety net so even if
// an open Simmerly tab was running an older cached bundle, reloading picks it up cleanly.
function injectClipIntoMainWorld(payload) {
  window.__SIMMERLY_PENDING_CLIP__ = payload;
  try {
    sessionStorage.setItem('simmerly_pending_clip', JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }

  if (window.__SIMMERLY_READY__) {
    window.dispatchEvent(new CustomEvent('simmerly:clip-page', { detail: payload }));
    return;
  }

  let attempts = 0;
  const interval = setInterval(() => {
    attempts += 1;
    if (!window.__SIMMERLY_PENDING_CLIP__) {
      clearInterval(interval);
      return;
    }
    if (window.__SIMMERLY_READY__) {
      clearInterval(interval);
      window.dispatchEvent(new CustomEvent('simmerly:clip-page', { detail: payload }));
      return;
    }
    if (attempts >= 5 && document.readyState === 'complete') {
      clearInterval(interval);
      window.location.reload();
    }
  }, 200);
}

function waitForTabComplete(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab || tab.status === 'complete') {
        resolve();
        return;
      }
      const listener = (updatedId, info) => {
        if (updatedId === tabId && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 12000);
    });
  });
}

btn.addEventListener('click', async () => {
  const appUrl = normalizeAppUrl(urlInput.value);
  if (!appUrl) {
    setStatus('Enter your Simmerly URL first.', 'error');
    urlInput.focus();
    return;
  }

  chrome.storage.local.set({ [STORAGE_KEY]: appUrl });
  const tabPattern = `${appUrl}*`;

  btn.disabled = true;
  setStatus('Reading recipe from page...');

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id || !activeTab.url || !activeTab.url.startsWith('http')) {
      throw new Error('Open a recipe webpage first.');
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: extractRecipeFromCurrentTab,
    });
    const payload = results?.[0]?.result;
    if (!payload || (!payload.jsonLd && !payload.text)) {
      throw new Error('Could not read this page.');
    }

    setStatus('Saving to Simmerly...');

    let targetTab = null;
    try {
      const existingTabs = await chrome.tabs.query({ url: tabPattern });
      targetTab = existingTabs.find((t) => t.id && !t.url?.includes('/mobile-auth')) || null;
    } catch {
      targetTab = null;
    }

    if (!targetTab || !targetTab.id) {
      targetTab = await chrome.tabs.create({ url: appUrl, active: false });
      if (!targetTab?.id) throw new Error('Could not open Simmerly.');
    }

    await waitForTabComplete(targetTab.id);

    await chrome.scripting.executeScript({
      target: { tabId: targetTab.id },
      world: 'MAIN',
      func: injectClipIntoMainWorld,
      args: [payload],
    });

    setStatus('Saved to Simmerly!', 'ok');

    await chrome.tabs.update(targetTab.id, { active: true });
    if (typeof targetTab.windowId === 'number') {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }
    window.close();
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Could not clip this page.', 'error');
    btn.disabled = false;
  }
});
