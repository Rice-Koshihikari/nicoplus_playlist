(function () {
  const STORAGE_KEY = 'playlists';
  const SELECTED_KEY = 'selectedPlaylistId';
  const PLAYBACK_KEY = 'playback';
  const DEFAULT_PLAYLIST_NAME = '現在のプレイリスト';

  function ensurePlaylists() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (result) => {
        let playlists = result[STORAGE_KEY];
        if (!Array.isArray(playlists) || playlists.length === 0) {
          playlists = [
            { id: crypto.randomUUID(), name: DEFAULT_PLAYLIST_NAME, videos: [] }
          ];
          chrome.storage.local.set({ [STORAGE_KEY]: playlists }, () => resolve(playlists));
        } else {
          resolve(playlists);
        }
      });
    });
  }

  function getSelectedPlaylistId() {
    return new Promise((resolve) => {
      chrome.storage.local.get(SELECTED_KEY, (r) => resolve(r[SELECTED_KEY] || null));
    });
  }

  function setSelectedPlaylistId(id) {
    return new Promise((resolve) => chrome.storage.local.set({ [SELECTED_KEY]: id }, resolve));
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function renderPlaylistSelect(playlists, selectedId) {
    const sel = document.getElementById('playlist-select');
    sel.innerHTML = '';
    playlists.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + ' (' + (p.videos?.length || 0) + '件)';
      if (p.id === selectedId) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function renderPlaylistList(playlists) {
    const listEl = document.getElementById('playlist-list');
    listEl.innerHTML = '';
    playlists.forEach((p) => {
      const firstThumb = (p.videos && p.videos[0]?.thumb) ? p.videos[0].thumb : '';
      const thumbHtml = firstThumb
        ? `<img src="${escapeHtml(firstThumb)}" alt="" class="playlist-thumb" onerror="this.style.display='none'">`
        : '<span class="playlist-thumb-placeholder"></span>';
      const hasVideos = (p.videos && p.videos.length > 0);
      const li = document.createElement('li');
      li.innerHTML = `
        ${thumbHtml}
        <span class="playlist-name">${escapeHtml(p.name)}</span>
        <span class="playlist-count">${p.videos?.length || 0}件</span>
        <button type="button" class="btn-play-list" data-playlist-id="${escapeHtml(p.id)}" ${hasVideos ? '' : 'disabled'}>再生</button>
      `;
      listEl.appendChild(li);
    });
  }

  function refreshUI(playlists, selectedId) {
    renderPlaylistSelect(playlists, selectedId);
    renderPlaylistList(playlists);
  }

  function showStatus(message, isError = false) {
    const status = document.getElementById('add-status');
    status.textContent = message;
    status.className = isError ? 'text-error' : '';
    status.classList.remove('hidden');
    setTimeout(() => status.classList.add('hidden'), 3000);
  }

  document.getElementById('playlist-select').addEventListener('change', (e) => {
    setSelectedPlaylistId(e.target.value || null);
  });

  document.getElementById('add-to-playlist').addEventListener('click', async () => {
    const btn = document.getElementById('add-to-playlist');
    btn.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url?.startsWith('https://nicochannel.jp/')) {
        showStatus('nicochannel.jp のページで開いてから追加してください。', true);
        return;
      }
      const response = await chrome.tabs.sendMessage(tab.id, { type: 'GET_VIDEO_META' });
      if (response?.error) {
        showStatus(response.error || 'メタデータを取得できませんでした。', true);
        return;
      }
      const { title, url, thumb } = response;
      const playlists = await ensurePlaylists();
      const selectedId = await getSelectedPlaylistId();
      const target = playlists.find((p) => p.id === selectedId) || playlists[0];
      if (!target.videos) target.videos = [];
      target.videos.push({
        title: title || tab.title || '（タイトルなし）',
        url: url || tab.url,
        thumb: thumb || '',
        addedAt: Date.now()
      });
      await new Promise((resolve) => chrome.storage.local.set({ [STORAGE_KEY]: playlists }, resolve));
      const nextSelected = selectedId || playlists[0]?.id || null;
      refreshUI(playlists, nextSelected);
      showStatus('「' + target.name + '」に追加しました。');
    } catch (e) {
      showStatus('このページでは追加できません。nicochannel.jp の動画ページでお試しください。', true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('new-playlist').addEventListener('click', async () => {
    const name = prompt('新しいプレイリスト名を入力', '新しいプレイリスト');
    if (!name || !name.trim()) return;
    const playlists = await ensurePlaylists();
    const newPl = { id: crypto.randomUUID(), name: name.trim(), videos: [] };
    playlists.push(newPl);
    await new Promise((resolve) => chrome.storage.local.set({ [STORAGE_KEY]: playlists }, resolve));
    await setSelectedPlaylistId(newPl.id);
    refreshUI(playlists, newPl.id);
    showStatus('プレイリストを作成しました。');
  });

  document.getElementById('playlist-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-play-list');
    if (!btn || btn.disabled) return;
    const playlistId = btn.dataset.playlistId;
    const playlists = await ensurePlaylists();
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl || !pl.videos || pl.videos.length === 0) return;
    const urls = pl.videos.map((v) => v.url);
    const playback = { urls, index: 0, startedAt: Date.now() };
    await new Promise((resolve) => chrome.storage.local.set({ [PLAYBACK_KEY]: playback, nicoplus_reset_next_load: Date.now() }, resolve));
    chrome.tabs.create({ url: urls[0] });
    showStatus('プレイリストを再生します。動画ページに「次の動画」ボタンが表示されます。');
  });

  document.getElementById('open-options').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  (async () => {
    const playlists = await ensurePlaylists();
    const selectedId = await getSelectedPlaylistId();
    const effectiveId = selectedId && playlists.some((p) => p.id === selectedId) ? selectedId : (playlists[0]?.id || null);
    if (effectiveId !== selectedId) await setSelectedPlaylistId(effectiveId);
    refreshUI(playlists, effectiveId);
  })();
})();
