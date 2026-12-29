(() => {
  const feed = document.querySelector('#reels-feed');
  const empty = document.querySelector('#realizations-empty');

  if (!feed) return;

  let videos = [];
  let renderedSignature = null;
  let isFetching = false;
  let observer = null;

  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));

  function embedUrl(id) {
    let originParam = '';
    try {
      if (window.location.protocol.startsWith('http') && window.location.origin && window.location.origin !== 'null') {
        originParam = `&origin=${encodeURIComponent(window.location.origin)}`;
      }
    } catch { /* file:// or opaque origin */ }
    return `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${originParam}`;
  }

  function setFrame(panel, video) {
    const frame = panel.querySelector('iframe');
    if (!frame || !video) return;
    const url = embedUrl(video.id);
    if (frame.getAttribute('src') !== url) frame.src = url;
  }

  function clearFrame(panel) {
    const frame = panel.querySelector('iframe');
    if (frame) frame.removeAttribute('src');
  }

  function setupObserver() {
    if (observer) observer.disconnect();
    if (!('IntersectionObserver' in window)) return;
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const panel = entry.target;
        const video = videos[Number(panel.dataset.index)];
        if (!video) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          setFrame(panel, video);
        } else if (entry.intersectionRatio < 0.35) {
          clearFrame(panel);
        }
      });
    }, { threshold: [0.35, 0.55, 0.8] });
    feed.querySelectorAll('.reel-panel').forEach((panel) => observer.observe(panel));
  }

  function renderReels() {
    if (!videos.length) {
      feed.innerHTML = '';
      if (empty) empty.classList.remove('is-hidden');
      return;
    }
    if (empty) empty.classList.add('is-hidden');
    feed.innerHTML = videos.map((video, index) => `
      <article class="reel-panel" data-index="${index}">
        <div class="reel-frame">
          <img class="reel-poster" src="${escapeHtml(video.thumbnail || `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`)}" alt="" loading="lazy">
          <iframe title="${escapeHtml(video.title || 'Vidéo Laroche Construction')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
        </div>
        <p class="reel-title">${escapeHtml(video.title || 'Réalisation Laroche Construction')}</p>
      </article>`).join('');
    setupObserver();
    // Start with the first reel even before the observer fires.
    const first = feed.querySelector('.reel-panel');
    if (first) setFrame(first, videos[0]);
  }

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
      if (signature !== renderedSignature) {
        renderedSignature = signature;
        videos = parsed;
        if (empty) empty.textContent = 'Aucune vidéo disponible pour le moment.';
        renderReels();
      }
    } catch (e) {
      if (!videos.length) {
        if (empty) {
          empty.textContent = 'Les vidéos ne peuvent pas être chargées pour le moment. Actualisez la page pour réessayer.';
          empty.classList.remove('is-hidden');
        }
        renderReels();
      }
      console.error('Chargement des vidéos YouTube impossible.');
    } finally {
      isFetching = false;
    }
  }

  fetchVideos();
  setInterval(fetchVideos, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') fetchVideos();
  });
})();
