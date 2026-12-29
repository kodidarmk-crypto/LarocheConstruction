const siteMenuButton = document.querySelector('.menu-toggle');
const siteNavigation = document.querySelector('.main-nav');
const siteBase = window.location.pathname.includes('/page/') ? '../' : '';
const pageBase = window.location.pathname.includes('/page/') ? '' : 'page/';
const contactEmail = 'larocheconstruction19@gmail.com';
const contactPhone = '+237 656 70 80 07';
const contactPhoneLink = '+237656708007';
const contactAddress = 'Makepe, Douala, Cameroun';
const whatsappLink = 'https://wa.me/237656708007';
const newsletterEndpoint = window.LAROCHE_CONFIG?.newsletterEndpoint || '/api/newsletter/subscribe';

const socialDefaults = {
  facebook: 'https://web.facebook.com/Larocheglobaleservive.btp.prestationdeservice',
  instagram: 'https://www.instagram.com/larocheconstruction',
  linkedin: 'https://www.linkedin.com/',
  tiktok: 'https://www.tiktok.com/@larocheconstruction',
  youtube: 'https://www.youtube.com/@LarocheConstruction',
  x: 'https://x.com/Klarochconstruc'
};
let socialSettings = { ...socialDefaults };
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
const safeSocialHref = (value, fallback) => {
  try {
    const url = new URL(String(value), window.location.origin);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : fallback;
  } catch { return fallback; }
};
const socialLabels = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', x: 'X' };
const socialIcons = {
  facebook: '<path d="M14 8h3V4h-3c-3.3 0-5 1.9-5 5v3H6v4h3v4h4v-4h3l1-4h-4V9c0-.7.3-1 1-1Z"/>',
  instagram: '<rect x="4.25" y="4.25" width="15.5" height="15.5" rx="4.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.65" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.35" cy="6.8" r="1" fill="currentColor" stroke="none"/>',
  linkedin: '<path d="M5 8H2V21H5V8ZM3.5 3A1.8 1.8 0 1 0 3.5 6.6 1.8 1.8 0 0 0 3.5 3ZM8 8h3v1.8c.8-1.3 2-2.2 4-2.2 3.8 0 4.5 2.5 4.5 5.8V21h-3v-5c0-1.2 0-3.3-2-3.3s-2.3 1.6-2.3 3.2V21H8V8Z"/>',
  tiktok: '<path d="M15 4h3c.2 1.7 1.2 2.8 3 3v3c-1.2 0-2.2-.3-3-1v6.2A5.8 5.8 0 1 1 13 9.7v3.1a2.8 2.8 0 1 0 2 2.7V4Z"/>',
  youtube: '<path fill-rule="evenodd" clip-rule="evenodd" d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2C0 8.07 0 12 0 12s0 3.93.5 5.8a3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.8ZM9.6 15.6V8.4L15.83 12 9.6 15.6Z"/>',
  x: '<path d="M5 4h3.7l3.2 4.7L15.7 4H19l-5.5 6.5L19.5 20h-3.7l-3.7-5.3L7.4 20H4l5.8-6.9L5 4Zm2.4 1.8 8.9 12.4h.9L8.3 5.8h-.9Z"/>'
};

const socialLinks = () => Object.keys(socialDefaults).map((network) => `<a class="social-link social-${network}" href="${escapeHtml(safeSocialHref(socialSettings[network], socialDefaults[network]))}" target="_blank" rel="noopener noreferrer" aria-label="${socialLabels[network]}" title="${socialLabels[network]}"><svg viewBox="0 0 24 24" aria-hidden="true">${socialIcons[network]}</svg></a>`).join('');
const socialTextLinks = () => Object.keys(socialDefaults).map((network) => `<a href="${escapeHtml(safeSocialHref(socialSettings[network], socialDefaults[network]))}" target="_blank" rel="noopener noreferrer">${socialLabels[network]}</a>`).join(' ');

// Brand logo link brings user directly to home without hash anchor issues
document.querySelectorAll('.brand').forEach((brand) => {
  brand.href = `${siteBase}index.html`;
  brand.addEventListener('click', (e) => {
    const isHomePage = !window.location.pathname.includes('/page/');
    if (isHomePage) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      history.replaceState(null, '', `${siteBase}index.html`);
    }
  });
});

// Mobile menu toggle & ensure "Commencer un projet" is in mobile navigation


if (siteMenuButton && siteNavigation) {
  siteMenuButton.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = siteNavigation.classList.toggle('open');
    siteMenuButton.classList.toggle('is-active', open);
    siteMenuButton.setAttribute('aria-expanded', String(open));
    siteMenuButton.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  });

  siteNavigation.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      siteNavigation.classList.remove('open');
      siteMenuButton.classList.remove('is-active');
      siteMenuButton.setAttribute('aria-expanded', 'false');
    });
  });

  document.addEventListener('click', (e) => {
    if (siteNavigation.classList.contains('open') && !siteNavigation.contains(e.target) && !siteMenuButton.contains(e.target)) {
      siteNavigation.classList.remove('open');
      siteMenuButton.classList.remove('is-active');
      siteMenuButton.setAttribute('aria-expanded', 'false');
    }
  });
}

// Harmonize buttons and links
document.querySelectorAll('a[href*="#contact"]').forEach((link) => {
  if (link.closest('nav') || link.closest('.footer-column') || link.classList.contains('button') || link.classList.contains('text-link')) {
    link.setAttribute('href', `${pageBase}contact.html`);
  }
});
document.querySelectorAll('a[href*="#book"]').forEach((link) => {
  link.setAttribute('href', `${pageBase}project.html`);
});
document.querySelectorAll('.footer-bottom a').forEach((link) => {
  if (link.textContent.includes('Politique')) link.href = `${pageBase}politique-confidentialite.html`;
  if (link.textContent.includes('Conditions')) link.href = `${pageBase}conditions-generales.html`;
  if (link.textContent.includes('Cookies')) link.href = `${pageBase}cookies.html`;
});

// Ensure Cookies link is present in all footer legal spans
document.querySelectorAll('.footer-bottom').forEach((bottom) => {
  const legalSpan = bottom.querySelector(':scope > span:nth-child(2)');
  if (legalSpan && !legalSpan.querySelector('a[href*="cookies"]')) {
    const cookiesLink = document.createElement('a');
    cookiesLink.href = `${pageBase}cookies.html`;
    cookiesLink.textContent = 'Cookies';
    legalSpan.appendChild(cookiesLink);
  }
});

// Render footer socials and newsletter
function renderSocialLinks() {
  document.querySelectorAll('.footer-socials > div').forEach((container) => {
    container.innerHTML = socialLinks();
  });
  document.querySelectorAll('.realizations-socials').forEach((container) => {
    container.innerHTML = socialLinks();
  });
  document.querySelectorAll('.footer-bottom').forEach((bottom) => {
    const socialColumn = bottom.querySelector(':scope > span:last-child');
    if (socialColumn) socialColumn.innerHTML = socialTextLinks();
  });
  document.querySelectorAll('#contact-social-grid a[data-network]').forEach((link) => {
    const net = link.getAttribute('data-network');
    if (socialSettings[net]) link.href = socialSettings[net];
  });
}

document.querySelectorAll('.site-footer').forEach((footer) => {
  const contactColumn = footer.querySelector('.contact-column');
  if (contactColumn) {
    contactColumn.innerHTML = `<p class="footer-label">Nous contacter</p><p>${contactAddress}</p><a href="tel:${contactPhoneLink}">${contactPhone}</a><a href="mailto:${contactEmail}">${contactEmail}</a>`;
  }
  const whatsapp = footer.querySelector('a[href*="wa.me"]');
  if (whatsapp) {
    whatsapp.href = whatsappLink;
  }
  if (!footer.querySelector('.footer-socials')) {
    const socials = document.createElement('div');
    socials.className = 'footer-socials';
    socials.innerHTML = `<p class="footer-label">Réseaux sociaux</p><div>${socialLinks()}</div>`;
    footer.querySelector('.footer-top')?.appendChild(socials);
  }
  addNewsletter(footer);
});

renderSocialLinks();

// Load social links from database
fetch('/api/public/social-links')
  .then((res) => {
    if (!res.ok) return fetch('/api/public/settings').then((r) => {
      if (!r.ok) throw new Error(`Impossible de charger les paramètres (${r.status}).`);
      return r.json();
    });
    return res.json();
  })
  .then((data) => {
    if (Array.isArray(data)) {
      data.forEach((item) => {
        if (item.network && item.url && socialSettings[item.network] !== undefined) {
          socialSettings[item.network] = item.url;
        }
      });
    } else if (data && typeof data === 'object') {
      const settings = data.settings || data;
      Object.keys(socialDefaults).forEach((network) => {
        if (typeof settings[network] === 'string' && settings[network].trim()) {
          socialSettings[network] = settings[network].trim();
        }
      });
    }
    renderSocialLinks();
  })
  .catch((err) => console.warn('Social links fetch error:', err));

function addNewsletter(footer) {
  const footerTop = footer.querySelector('.footer-top');
  if (!footerTop || footerTop.querySelector('.footer-newsletter')) return;
  const newsletter = document.createElement('div');
  newsletter.className = 'footer-newsletter';
  newsletter.innerHTML = `
    <p class="footer-label">Newsletter</p>
    <p>Recevez nos nouvelles, événements et projets directement par email.</p>
    <form class="newsletter-form" novalidate>
      <label class="sr-only" for="newsletter-email">Votre adresse email</label>
      <div><input id="newsletter-email" name="email" type="email" autocomplete="email" placeholder="Votre email" required><button type="submit" aria-label="S'inscrire à la newsletter">↗</button></div>
      <label class="newsletter-consent"><input name="consent" type="checkbox" required><span>Je souhaite recevoir la newsletter. Inscription facultative. <a href="/page/politique-confidentialite.html">Confidentialité</a>.</span></label>
      <small class="newsletter-status" role="status" aria-live="polite"></small>
    </form>
  `;
  footerTop.appendChild(newsletter);
  const form = newsletter.querySelector('form');
  const status = newsletter.querySelector('.newsletter-status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    const button = form.querySelector('button');
    button.disabled = true;
    status.className = 'newsletter-status';
    status.textContent = 'Inscription…';
    button.classList.add('is-loading');
    button.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(newsletterEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: new FormData(form).get('email'), source: 'website', consent: true })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || `Erreur serveur (${response.status})`);
      status.classList.add('is-success');
      status.textContent = 'Merci, votre inscription est confirmée.';
      form.reset();
    } catch (error) {
      status.classList.add('is-error');
      status.textContent = error instanceof Error
        ? error.message
        : 'Inscription impossible pour le moment. Réessayez plus tard.';
      console.error('Inscription newsletter impossible.');
    } finally {
      button.disabled = false;
      button.classList.remove('is-loading');
      button.removeAttribute('aria-busy');
    }
  });
}

// ============================================================
//  TRANSITIONS DE PAGE (fade rapide entre les pages)
// ============================================================
(function initPageTransitions() {
  // Créer l'overlay de transition
  const overlay = document.createElement('div');
  overlay.id = 'page-transition-overlay';
  document.body.prepend(overlay);

  // Intercepter les clics sur les liens internes
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href) return;

    // Ignorer : ancres, liens externes, téléchargements, target=_blank, javascript:
    const isExternal = link.hostname && link.hostname !== location.hostname;
    const isAnchor = href.startsWith('#');
    const isJavascript = href.startsWith('javascript');
    const isDownload = link.hasAttribute('download');
    const isBlank = link.target === '_blank';
    const isMailOrTel = href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('wa.me') || href.includes('wa.me');

    if (isExternal || isAnchor || isJavascript || isDownload || isBlank || isMailOrTel) return;

    e.preventDefault();
    const destination = link.href;

    // Déclencher le fade-out
    overlay.classList.add('is-leaving');

    // Naviguer après le fade-out (120ms)
    setTimeout(() => {
      window.location.href = destination;
    }, 130);
  });

  // Vérifier si View Transitions API est disponible (Chrome 111+)
  if (document.startViewTransition) {
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href]');
      if (link && !link.target && !link.hasAttribute('download')) {
        // La navigation se fait via le listener ci-dessus
        // View Transitions améliore l'animation quand disponible
      }
    });
  }
})();

// ============================================================
//  ANIMATIONS DE CHARGEMENT (utilitaire global)
// ============================================================

/**
 * Active le spinner sur un bouton et le désactive après la promesse.
 * Usage: withLoading(button, () => fetch(...))
 */
window.withLoading = async function withLoading(button, asyncFn) {
  if (!button) return asyncFn();
  button.classList.add('is-loading');
  button.disabled = true;
  try {
    return await asyncFn();
  } finally {
    button.classList.remove('is-loading');
    button.disabled = false;
  }
};

// Câbler automatiquement les boutons CTA "Commencer un projet"
document.querySelectorAll('a.button[href*="project"], a.button[href*="project.html"]').forEach((link) => {
  link.addEventListener('click', () => {
    link.classList.add('is-loading');
    // La transition de page enlèvera la classe au rechargement
    setTimeout(() => link.classList.remove('is-loading'), 1500);
  });
});

// Scroll reveal : observer les éléments .reveal
(function initScrollReveal() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  items.forEach((el) => observer.observe(el));
})();

// ============================================================
//  VISITES (beacon discret, une fois par page)
// ============================================================
// Alimente le graphique des visites de l'admin. Aucune donnée personnelle :
// le serveur ne conserve qu'un hachage de l'adresse IP.
(function recordSiteVisit() {
  try {
    if (document.body?.classList.contains('admin-page')) return;
    const path = window.location.pathname;
    const endpoint = `/api/visit?path=${encodeURIComponent(path)}`;
    if (navigator.sendBeacon) {
      navigator.sendBeacon(endpoint);
    } else {
      fetch(endpoint, { method: 'GET', keepalive: true, credentials: 'omit' }).catch(() => {});
    }
  } catch { /* le beacon ne doit jamais bloquer la page */ }
})();
