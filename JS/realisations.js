(() => {
  const grid = document.querySelector('#realizations-grid');
  const empty = document.querySelector('#realizations-empty');
  const pagination = document.querySelector('#reels-pagination');
  const modalContainer = document.querySelector('#video-modal-container');

  if (!grid) return;

  const pageSize = 21; // 3 * 7 per Modif.md
  let videos = [];
  let currentPage = 1;
  let currentPlayingIndex = -1;
  let isFetching = false;
  let renderedSignature = null;

  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));

  function renderVideos() {
    const totalPages = Math.ceil(videos.length / pageSize) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * pageSize;
    const pageItems = videos.slice(start, start + pageSize);

    if (pageItems.length === 0) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('is-hidden');
      if (pagination) pagination.innerHTML = '';
      return;
    }

    if (empty) empty.classList.add('is-hidden');
    grid.innerHTML = pageItems.map((video, idx) => {
      const globalIdx = start + idx;
      const thumb = video.thumbnail || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
      return `<article class="realization-video-card" role="button" tabindex="0" data-index="${globalIdx}">
        <div class="realization-video-thumbnail">
          <img src="${escapeHtml(thumb)}" alt="" loading="lazy">
          <span class="realization-video-play" aria-hidden="true">▶</span>
        </div>
        <div class="realization-video-copy">
          <p class="eyebrow">LAROCHE VIDÉO</p>
          <h3>${escapeHtml(video.title || 'Réalisation Laroche Construction')}</h3>
          <span class="text-link dark">Visionner <span>↗</span></span>
        </div>
      </article>`;
    }).join('');

    // Pagination: < 1 2 3 ... 99 >
    if (pagination) {
      if (totalPages <= 1) {
        pagination.innerHTML = '';
      } else {
        let html = '';
        html += `<button type="button" class="page-prev" ${currentPage === 1 ? 'disabled style="opacity:0.4;cursor:default;"' : ''} data-page="${currentPage - 1}">&lt;</button>`;
        for (let i = 1; i <= totalPages; i++) {
          if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
            html += `<button type="button" class="${i === currentPage ? 'is-active' : ''}" data-page="${i}">${i}</button>`;
          } else if (i === currentPage - 3 || i === currentPage + 3) {
            html += `<span style="padding:8px 4px;color:var(--muted);">&hellip;</span>`;
          }
        }
        html += `<button type="button" class="page-next" ${currentPage === totalPages ? 'disabled style="opacity:0.4;cursor:default;"' : ''} data-page="${currentPage + 1}">&gt;</button>`;
        pagination.innerHTML = html;

        pagination.querySelectorAll('button[data-page]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const p = Number(btn.getAttribute('data-page'));
            if (p >= 1 && p <= totalPages && p !== currentPage) {
              currentPage = p;
              renderVideos();
              window.scrollTo({ top: grid.offsetTop - 100, behavior: 'smooth' });
            }
          });
        });
      }
    }

    // Attach click events
    grid.querySelectorAll('article[data-index]').forEach((card) => {
      const play = () => {
        const idx = Number(card.getAttribute('data-index'));
        openVideo(idx);
      };
      card.addEventListener('click', play);
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          play();
        }
      });
    });
  }

  function openVideo(index) {
    if (index < 0 || index >= videos.length) return;
    currentPlayingIndex = index;
    const video = videos[index];

    closeModal();
    const modal = document.createElement('div');
    modal.className = 'plan-preview video-player-modal';
    modal.id = 'active-video-modal';

    let originParam = '';
    const isHttp = window.location.protocol.startsWith('http');
    try {
      if (isHttp && window.location.origin && window.location.origin !== 'null') {
        originParam = `&origin=${encodeURIComponent(window.location.origin)}`;
      }
    } catch (_) {}

    const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(video.id)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${originParam}`;
    const ytWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;

    modal.innerHTML = `
      <div class="plan-preview-backdrop"></div>
      <div class="plan-preview-dialog video-player-dialog" role="dialog" aria-modal="true" aria-labelledby="video-modal-title">
        <button class="plan-preview-close" type="button" aria-label="Fermer">×</button>
        <div class="video-player-heading">
          <h2 id="video-modal-title">${escapeHtml(video.title || 'Vidéo Laroche Construction')}</h2>
          <a href="${ytWatchUrl}" target="_blank" rel="noopener noreferrer">Ouvrir sur YouTube ↗</a>
        </div>
        ${!isHttp ? '<p class="video-player-local-note">YouTube peut bloquer la lecture en mode fichier local. Ouvrez le site avec un serveur local ou regardez la vidéo sur YouTube.</p>' : ''}
        <div class="video-player-frame">
          <iframe src="${embedUrl}" title="${escapeHtml(video.title || 'Vidéo Laroche Construction')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
        </div>
        <div class="video-player-controls">
          <button type="button" class="button button-outline dark-outline btn-video-prev" ${index === 0 ? 'disabled' : ''}>← Précédente</button>
          <span class="video-player-count">${index + 1} / ${videos.length}</span>
          <a href="${ytWatchUrl}" target="_blank" rel="noopener noreferrer" class="button button-outline video-player-youtube">Regarder sur YouTube ↗</a>
          <button type="button" class="button button-gold btn-video-next" ${index === videos.length - 1 ? 'disabled' : ''}>Suivante →</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    document.body.classList.add('plan-preview-open');

    modal.querySelector('.plan-preview-close').addEventListener('click', closeModal);
    modal.querySelector('.plan-preview-backdrop').addEventListener('click', closeModal);

    const prevBtn = modal.querySelector('.btn-video-prev');
    const nextBtn = modal.querySelector('.btn-video-next');
    if (prevBtn && index > 0) {
      prevBtn.addEventListener('click', () => openVideo(index - 1));
    }
    if (nextBtn && index < videos.length - 1) {
      nextBtn.addEventListener('click', () => openVideo(index + 1));
    }
  }

  function closeModal() {
    const modal = document.querySelector('#active-video-modal');
    if (modal) {
      modal.remove();
      document.body.classList.remove('plan-preview-open');
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'ArrowRight' && currentPlayingIndex >= 0 && currentPlayingIndex < videos.length - 1) {
      openVideo(currentPlayingIndex + 1);
    }
    if (e.key === 'ArrowLeft' && currentPlayingIndex > 0) {
      openVideo(currentPlayingIndex - 1);
    }
  });

  async function fetchVideos() {
    if (isFetching || document.visibilityState === 'hidden') return;
    isFetching = true;
    try {
      const response = await fetch('/api/public/videos', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const list = Array.isArray(data) ? data : (data.videos || data.items || []);

      const parsed = list.map((item) => {
        let vid = item.id || item.youtube_id || item.videoId;
        if (typeof vid === 'object' && vid.videoId) vid = vid.videoId;
        return {
          id: vid,
          title: item.title || item.snippet?.title || 'Réalisation Laroche Construction',
          thumbnail: item.thumbnail || item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          publishedAt: item.published_at || item.publishedAt || item.snippet?.publishedAt || 0
        };
      }).filter((v) => v.id);

      const signature = parsed.map((video) => `${video.id}:${video.title}`).join('|');
      if (currentPlayingIndex >= 0 && signature !== renderedSignature) closeModal();
      videos = parsed;
      currentPlayingIndex = -1;
      if (empty) empty.textContent = 'Aucune vidéo disponible pour le moment.';
      if (signature !== renderedSignature) {
        renderedSignature = signature;
        renderVideos();
      }
    } catch (e) {
      if (!videos.length) {
        if (empty) empty.textContent = 'Les vidéos ne peuvent pas être chargées pour le moment. Actualisez la page pour réessayer.';
        renderVideos();
      }
      console.error('Chargement des vidéos YouTube impossible.');
    } finally {
      isFetching = false;
    }
  }

  fetchVideos();
  setInterval(fetchVideos, 5_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') fetchVideos();
  });
})();
