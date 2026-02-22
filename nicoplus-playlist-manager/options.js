(function () {
  const STORAGE_KEY = 'playlists';

  function load() {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (result) => {
        resolve(Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : []);
      });
    });
  }

  function save(playlists) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEY]: playlists }, resolve);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : str;
    return div.innerHTML;
  }

  function renderPlaylists(playlists) {
    const container = document.getElementById('playlists-container');
    container.innerHTML = '';
    playlists.forEach((playlist, playlistIndex) => {
      const videos = playlist.videos || [];
      const firstThumb = videos[0]?.thumb || '';
      const coverHtml = firstThumb
        ? `<img src="${escapeHtml(firstThumb)}" alt="" class="playlist-cover" onerror="this.style.display='none'">`
        : '<span class="playlist-cover-placeholder"></span>';

      const card = document.createElement('div');
      card.className = 'playlist-card';
      card.dataset.playlistIndex = String(playlistIndex);

      const header = document.createElement('div');
      header.className = 'playlist-header';
      header.innerHTML = `
        ${coverHtml}
        <div class="playlist-header-right">
          <input
            type="text"
            class="playlist-name"
            value="${escapeHtml(playlist.name)}"
            data-playlist-index="${playlistIndex}"
          />
          <div class="playlist-actions">
            <span>${videos.length}件</span>
            <button type="button" class="move-playlist-up" data-playlist-index="${playlistIndex}" title="上へ">↑</button>
            <button type="button" class="move-playlist-down" data-playlist-index="${playlistIndex}" title="下へ">↓</button>
            <button type="button" class="delete-playlist" data-playlist-index="${playlistIndex}">削除</button>
          </div>
        </div>
      `;
      card.appendChild(header);

      const videoGrid = document.createElement('div');
      videoGrid.className = 'video-grid';
      videoGrid.dataset.playlistIndex = String(playlistIndex);
      videos.forEach((video, videoIndex) => {
        const cell = document.createElement('div');
        cell.className = 'video-cell video-item';
        cell.dataset.playlistIndex = String(playlistIndex);
        cell.dataset.videoIndex = String(videoIndex);
        cell.innerHTML = `
          <img src="${escapeHtml(video.thumb)}" alt="" onerror="this.style.display='none'">
          <a href="${escapeHtml(video.url)}" target="_blank" rel="noopener">${escapeHtml(video.title)}</a>
          <div class="cell-btns">
            <button type="button" class="move-video-up" data-playlist-index="${playlistIndex}" data-video-index="${videoIndex}" title="上へ">↑</button>
            <button type="button" class="move-video-down" data-playlist-index="${playlistIndex}" data-video-index="${videoIndex}" title="下へ">↓</button>
            <button type="button" class="delete-video" data-playlist-index="${playlistIndex}" data-video-index="${videoIndex}">削除</button>
          </div>
        `;
        videoGrid.appendChild(cell);
      });
      card.appendChild(videoGrid);
      container.appendChild(card);
    });

    attachListeners(playlists);
  }

  function attachListeners(playlists) {
    document.querySelectorAll('.playlist-name').forEach((input) => {
      input.addEventListener('change', (e) => {
        const idx = parseInt(e.target.dataset.playlistIndex, 10);
        const name = e.target.value.trim();
        if (name && playlists[idx]) {
          playlists[idx].name = name;
          save(playlists).then(() => renderPlaylists(playlists));
        }
      });
    });

    document.querySelectorAll('.delete-playlist').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.playlistIndex, 10);
        if (confirm('このプレイリストを削除しますか？')) {
          playlists.splice(idx, 1);
          save(playlists).then(() => renderPlaylists(playlists));
        }
      });
    });

    document.querySelectorAll('.delete-video').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pIdx = parseInt(btn.dataset.playlistIndex, 10);
        const vIdx = parseInt(btn.dataset.videoIndex, 10);
        if (playlists[pIdx]?.videos) {
          playlists[pIdx].videos.splice(vIdx, 1);
          save(playlists).then(() => renderPlaylists(playlists));
        }
      });
    });

    document.querySelectorAll('.move-playlist-up').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.playlistIndex, 10);
        if (idx <= 0) return;
        [playlists[idx - 1], playlists[idx]] = [playlists[idx], playlists[idx - 1]];
        save(playlists).then(() => renderPlaylists(playlists));
      });
    });
    document.querySelectorAll('.move-playlist-down').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.playlistIndex, 10);
        if (idx >= playlists.length - 1) return;
        [playlists[idx], playlists[idx + 1]] = [playlists[idx + 1], playlists[idx]];
        save(playlists).then(() => renderPlaylists(playlists));
      });
    });

    document.querySelectorAll('.move-video-up').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pIdx = parseInt(btn.dataset.playlistIndex, 10);
        const vIdx = parseInt(btn.dataset.videoIndex, 10);
        const v = playlists[pIdx]?.videos;
        if (!v || vIdx <= 0) return;
        [v[vIdx - 1], v[vIdx]] = [v[vIdx], v[vIdx - 1]];
        save(playlists).then(() => renderPlaylists(playlists));
      });
    });
    document.querySelectorAll('.move-video-down').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pIdx = parseInt(btn.dataset.playlistIndex, 10);
        const vIdx = parseInt(btn.dataset.videoIndex, 10);
        const v = playlists[pIdx]?.videos;
        if (!v || vIdx >= v.length - 1) return;
        [v[vIdx], v[vIdx + 1]] = [v[vIdx + 1], v[vIdx]];
        save(playlists).then(() => renderPlaylists(playlists));
      });
    });
  }

  document.getElementById('new-playlist').addEventListener('click', async () => {
    const name = prompt('プレイリスト名を入力してください', '新しいプレイリスト');
    if (!name || !name.trim()) return;
    const playlists = await load();
    playlists.push({
      id: crypto.randomUUID(),
      name: name.trim(),
      videos: []
    });
    await save(playlists);
    renderPlaylists(playlists);
  });

  load().then(renderPlaylists);
})();
