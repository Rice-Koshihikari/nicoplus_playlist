const PLAYBACK_KEY = 'playback';
const RESET_NEXT_LOAD_KEY = 'nicoplus_reset_next_load';
const RESET_NEXT_LOAD_VALID_MS = 15000;

let videoEndListener = null;
let videoEndRetryCount = 0;
const VIDEO_END_RETRY_MAX = 20;
const VIDEO_END_RETRY_MS = 500;
let navigatingToNext = false;

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.href.replace(/\/$/, '') || u.href;
  } catch (_) {
    return url;
  }
}

/** 拡張の「再生」で開始した連続再生か（startedAt があるか） */
function isExtensionPlayback(playback) {
  return typeof playback?.startedAt === 'number';
}

function goToNextVideo(playback) {
  if (!playback || !playback.urls || navigatingToNext) return;
  const nextIndex = playback.index + 1;
  if (nextIndex >= playback.urls.length) return;
  const nextUrl = playback.urls[nextIndex];
  if (!nextUrl) return;
  navigatingToNext = true;
  const nextPlayback = { urls: playback.urls, index: nextIndex, startedAt: playback.startedAt };
  chrome.storage.local.set({ [PLAYBACK_KEY]: nextPlayback, [RESET_NEXT_LOAD_KEY]: Date.now() }, () => {
    window.location.href = nextUrl;
  });
}

function clearVideoEndListener() {
  if (videoEndListener) {
    const video = document.querySelector('video');
    if (video) video.removeEventListener('ended', videoEndListener);
    videoEndListener = null;
  }
  videoEndRetryCount = 0;
}

/** 連続再生時は再生開始を0秒に固定する。各動画で1度だけ実行する */
let startResetDone = false;
let startResetIntervalId = null;

function resetVideoToStartOnce() {
  if (startResetDone) return;
  const video = document.querySelector('video');
  if (!video) return;
  startResetDone = true;
  if (startResetIntervalId) {
    clearInterval(startResetIntervalId);
    startResetIntervalId = null;
  }
  video.currentTime = 0;
  const onLoaded = () => { video.currentTime = 0; };
  video.addEventListener('loadedmetadata', onLoaded, { once: true });
  video.addEventListener('loadeddata', onLoaded, { once: true });
}

function scheduleResetVideoToStart() {
  startResetDone = false;
  if (startResetIntervalId) clearInterval(startResetIntervalId);
  resetVideoToStartOnce();
  startResetIntervalId = setInterval(() => {
    resetVideoToStartOnce();
    if (startResetDone) {
      if (startResetIntervalId) clearInterval(startResetIntervalId);
      startResetIntervalId = null;
    }
  }, VIDEO_END_RETRY_MS);
  setTimeout(() => {
    if (startResetIntervalId) {
      clearInterval(startResetIntervalId);
      startResetIntervalId = null;
    }
  }, VIDEO_END_RETRY_MS * VIDEO_END_RETRY_MAX);
}

function setupVideoEndListener(playback) {
  clearVideoEndListener();
  const handler = () => { goToNextVideo(playback); };
  videoEndListener = handler;

  function tryAttach() {
    const video = document.querySelector('video');
    if (video) {
      video.removeEventListener('ended', handler);
      video.addEventListener('ended', handler);
      return true;
    }
    return false;
  }

  if (!tryAttach() && videoEndRetryCount < VIDEO_END_RETRY_MAX) {
    const t = setInterval(() => {
      videoEndRetryCount++;
      if (tryAttach() || videoEndRetryCount >= VIDEO_END_RETRY_MAX) {
        clearInterval(t);
      }
    }, VIDEO_END_RETRY_MS);
  }
}

function createNextButton() {
  const btn = document.createElement('button');
  btn.id = 'nicoplus-next-video';
  btn.textContent = '次の動画';
  btn.type = 'button';
  Object.assign(btn.style, {
    position: 'fixed',
    bottom: '24px',
    right: '24px',
    zIndex: '999999',
    padding: '10px 16px',
    fontSize: '14px',
    fontWeight: '600',
    color: '#fff',
    background: '#dc2626',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
    fontFamily: 'system-ui, sans-serif'
  });
  btn.addEventListener('mouseenter', () => { btn.style.background = '#b91c1c'; });
  btn.addEventListener('mouseleave', () => { btn.style.background = '#dc2626'; });
  document.body.appendChild(btn);
  return btn;
}

function updateNextButton(playback) {
  let btn = document.getElementById('nicoplus-next-video');
  if (!isExtensionPlayback(playback)) {
    if (playback && (playback?.urls || playback?.index !== undefined)) {
      chrome.storage.local.remove(PLAYBACK_KEY);
    }
    if (btn) btn.style.display = 'none';
    clearVideoEndListener();
    return;
  }
  const currentUrl = normalizeUrl(window.location.href);
  const hasPlayback = Array.isArray(playback.urls) && playback.urls.length > 0;
  const index = typeof playback.index === 'number' ? playback.index : 0;
  const isCurrent = hasPlayback && playback.urls[index] && normalizeUrl(playback.urls[index]) === currentUrl;
  const hasNext = hasPlayback && index + 1 < playback.urls.length;

  if (!isCurrent) {
    if (btn) btn.style.display = 'none';
    clearVideoEndListener();
    return;
  }
  scheduleResetVideoToStart();
  if (!hasNext) {
    if (btn) btn.style.display = 'none';
    clearVideoEndListener();
    chrome.storage.local.remove(PLAYBACK_KEY);
    return;
  }
  setupVideoEndListener(playback);
  if (!btn) btn = createNextButton();
  btn.style.display = 'block';
  const nextIndex = index + 1;
  const total = playback.urls.length;
  btn.textContent = '次の動画 (' + (nextIndex + 1) + '/' + total + ')';
  btn.onclick = () => { goToNextVideo(playback); };
}

function initPlaybackUI() {
  chrome.storage.local.get([PLAYBACK_KEY, RESET_NEXT_LOAD_KEY], (result) => {
    const playback = result[PLAYBACK_KEY];
    updateNextButton(playback);
    const resetFlag = result[RESET_NEXT_LOAD_KEY];
    if (typeof resetFlag === 'number' && (Date.now() - resetFlag) < RESET_NEXT_LOAD_VALID_MS) {
      if (!playback || !isExtensionPlayback(playback)) {
        scheduleResetVideoToStart();
      }
      chrome.storage.local.remove(RESET_NEXT_LOAD_KEY);
    }
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[PLAYBACK_KEY]) {
      updateNextButton(changes[PLAYBACK_KEY].newValue);
    }
  });
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.type !== 'GET_VIDEO_META') {
    sendResponse({ error: 'Unknown request type' });
    return false;
  }
  try {
    const ogTitle = document.querySelector('meta[property="og:title"]');
    const ogImage = document.querySelector('meta[property="og:image"]');
    const title = ogTitle ? ogTitle.getAttribute('content') || '' : '';
    const thumb = ogImage ? ogImage.getAttribute('content') || '' : '';
    const url = window.location.href;
    sendResponse({ title, url, thumb });
  } catch (e) {
    sendResponse({ error: 'Failed to get video meta: ' + (e && e.message) });
  }
  return true;
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPlaybackUI);
} else {
  initPlaybackUI();
}
