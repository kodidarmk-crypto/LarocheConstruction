const dashboardConfig = { stats: [{ value: null, suffix: '+', label: 'Projets réalisés' }, { value: null, suffix: '+', label: "Années d’expérience" }, { value: null, suffix: '+', label: 'Collaborateurs' }, { value: null, suffix: '+', label: 'Villes couvertes' }, { value: null, suffix: '+', label: 'Clients accompagnés' }] };
const header = document.querySelector('#site-header');
const statsContainer = document.querySelector('#stats-grid');
document.querySelectorAll('.nav-book, .header-cta, .hero-actions .button-gold, .footer-column a[href="#book"]').forEach(link => { link.childNodes[0].textContent = 'Commencer un projet '; });
const residentialImage = document.querySelector('.service-card img[alt="Projet de construction résidentielle"]');
if (residentialImage) residentialImage.src = 'Images/472802580_584514390999531_1094879200921065619_n.jpg';
document.querySelectorAll('.eyebrow').forEach(label => { label.textContent = label.textContent.replace(/^\d+\s*[—-]\s*/, ''); });

function renderStats(stats) {
  statsContainer.innerHTML = stats.map(stat => {
    const hasValue = stat.value !== null && stat.value !== undefined && Number.isFinite(Number(stat.value));
    const value = hasValue ? Number(stat.value) : null;
    return `<div class="stat"><span class="stat-number"${hasValue ? ` data-target="${value}"` : ''}>${hasValue ? `${value}<small>${stat.suffix || '+'}</small>` : '—'}</span><span class="stat-label">${stat.label}</span></div>`;
  }).join('');
}
renderStats(dashboardConfig.stats);
fetch('/api/public/stats').then(response => {
  if (!response.ok) throw new Error(`Erreur serveur (${response.status})`);
  return response.json();
}).then(data => {
  const statKeys = ['projects', 'experience', 'collaborators', 'cities', 'clients'];
  const stats = Array.isArray(data.stats)
    ? data.stats
    : dashboardConfig.stats.map((stat, index) => ({ ...stat, value: data[statKeys[index]] ?? stat.value }));
  if (stats.length) renderStats(stats);
}).catch(error => console.warn('Chiffres du site indisponibles :', error));

window.addEventListener('scroll', () => header.classList.toggle('scrolled', window.scrollY > 24), { passive: true });

const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('visible'); revealObserver.unobserve(entry.target); } }), { threshold: 0.15 });
document.querySelectorAll('.reveal').forEach(element => revealObserver.observe(element));

const statsObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (!entry.isIntersecting) return; entry.target.querySelectorAll('.stat-number[data-target]').forEach(number => { const target = Number(number.dataset.target); const start = performance.now(); const tick = now => { const progress = Math.min((now - start) / 900, 1); number.firstChild.textContent = Math.floor(progress * target); if (progress < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }); statsObserver.unobserve(entry.target); }), { threshold: 0.45 });
statsObserver.observe(document.querySelector('.stats'));
