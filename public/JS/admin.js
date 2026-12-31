(() => {
  const api = '/api/admin';
  const login = document.querySelector('#admin-login');
  const content = document.querySelector('#admin-content');
  const loginForm = document.querySelector('#admin-login-form');
  const loginStatus = document.querySelector('#admin-login-status');
  const logoutButton = document.querySelector('#admin-logout');
  let initialized = false;

  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const showAdmin = () => {
    login?.classList.add('is-hidden');
    content?.classList.remove('is-locked');
    if (!initialized) {
      initialized = true;
      initializeAdmin().catch(() => {});
    }
  };

  async function request(path, options = {}) {
    const endpoint = path.startsWith('/api/') ? path : `${api}${path}`;
    const requestOptions = { credentials: 'include', ...options };
    if (requestOptions.body instanceof FormData) {
      const isMultipart = path === '/plans' || /^\/plans\/[0-9a-f-]+$/i.test(path) || path === '/news' || /^\/news\/[0-9a-f-]+$/i.test(path) || path === '/newsletter/campaigns';
      if (!isMultipart) {
        const data = {};
        for (const [key, value] of requestOptions.body.entries()) {
          if (typeof value === 'string') data[key] = value;
          else if (value instanceof File && value.size > 0) data[key] = value.name;
        }
        requestOptions.body = JSON.stringify(data);
        requestOptions.headers = { 'Content-Type': 'application/json', ...(requestOptions.headers || {}) };
      }
    }
    const response = await fetch(endpoint, requestOptions);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || `Erreur serveur (${response.status})`);
    return payload;
  }

  async function checkSession() {
    try {
      const response = await fetch(`${api}/session`, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return false;
      showAdmin();
      return true;
    } catch {
      return false;
    }
  }

  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!loginForm.checkValidity()) { loginForm.reportValidity(); return; }
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    loginStatus.textContent = 'Vérification…';
    try {
      await request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(loginForm))),
      });
      loginForm.reset();
      loginStatus.textContent = '';
      showAdmin();
    } catch (error) {
      loginStatus.textContent = error instanceof Error ? error.message : 'Connexion impossible.';
    } finally {
      button.disabled = false;
    }
  });

  logoutButton?.addEventListener('click', async () => {
    logoutButton.disabled = true;
    try { await request('/logout', { method: 'POST' }); }
    finally { window.location.reload(); }
  });

  function setStatus(form, message, isError = false) {
    const node = form.querySelector('.admin-status');
    if (node) { node.textContent = message; node.className = `admin-status${isError ? ' is-error' : ' is-success'}`; }
  }

  function updatePlanCriteria(form) {
    const criteria = {};
    form.querySelectorAll('#plan-criteria-fields select[data-criteria-key]').forEach((field) => {
      if (field.value) criteria[field.dataset.criteriaKey] = field.value;
    });
    form.elements.quiz_criteria.value = JSON.stringify(criteria);
  }

  function renderPlanCriteria(form, type, values = {}) {
    const common = window.LAROCHE_PLAN_OPTIONS.common || [];
    const specific = window.LAROCHE_PLAN_OPTIONS.catalogueGroups?.[type] || [];
    const container = form.querySelector('#plan-criteria-fields');
    container.innerHTML = [...common, ...specific].map(({ name, label, options }) => `<label>${escapeHtml(label)}<select data-criteria-key="${escapeHtml(name)}"><option value="">Non spécifié</option>${options.map(({ value, label: optionLabel }) => `<option value="${escapeHtml(value)}">${escapeHtml(optionLabel)}</option>`).join('')}</select></label>`).join('');
    for (const [name, value] of Object.entries(values)) {
      const field = [...container.querySelectorAll('select[data-criteria-key]')].find((item) => item.dataset.criteriaKey === name);
      if (field && [...field.options].some((option) => option.value === value)) field.value = value;
    }
    updatePlanCriteria(form);
  }

  async function loadTable(endpoint, selector, render, emptyColumns = 5) {
    const body = document.querySelector(selector);
    if (!body) return;
    try {
      const items = await request(endpoint);
      body.innerHTML = (items || []).map(render).join('') || `<tr><td colspan="${emptyColumns}">Aucun élément pour le moment.</td></tr>`;
    } catch (error) {
      body.innerHTML = `<tr><td colspan="${emptyColumns}">${escapeHtml(error instanceof Error ? error.message : 'Indisponible')}</td></tr>`;
    }
  }

  async function loadStats() {
    const stats = await request('/stats');
    const fields = ['projects', 'experience', 'collaborators', 'cities', 'clients'];
    const form = document.querySelector('[data-endpoint="/api/admin/stats"]');
    fields.forEach((name) => { if (form?.elements[name]) form.elements[name].value = stats[name] ?? 0; });
    const counts = stats.counts || {};
    Object.entries({ plans: counts.plans, news: counts.news, subscribers: counts.subscribers, payments: counts.payments, 'project-requests': stats.project_requests }).forEach(([name, value]) => {
      const node = document.querySelector(`[data-stat="${name}"]`);
      if (node) node.textContent = Number(value || 0).toLocaleString('fr-FR');
    });
  }

  async function loadSettings() {
    const [settings, filters] = await Promise.all([request('/settings'), request('/filter-settings')]);
    const form = document.querySelector('[data-endpoint="/api/admin/settings"]');
    if (form) Object.entries(settings).forEach(([name, value]) => { if (form.elements[name] && value != null) form.elements[name].value = value; });
    const filterForm = document.querySelector('[data-endpoint="/api/admin/filter-settings"]');
    if (filterForm) Object.entries(filters).forEach(([name, value]) => { if (filterForm.elements[name] && typeof value === 'string') filterForm.elements[name].value = value; });
  }

  async function loadIntegrationStatus() {
    const list = document.querySelector('#integration-status');
    if (!list) return;
    try {
      const data = await request('/integrations');
      const labels = [
        ['SasPay (paiements)', data.saspay],
        ['YouTube (flux vidéo)', data.youtube],
        ['Telegram Bot API', data.telegram],
        ['Email transactionnel (Brevo/Gmail)', data.gmail],
        ['Supabase / PostgreSQL', data.supabase],
        ['Domaine canonique public', data.seo?.siteUrl],
        ['Vérification Google Search Console', data.seo?.google],
        ['Vérification Bing Webmaster Tools', data.seo?.bing],
        ['Notifications IndexNow', data.seo?.indexNow],
      ];
      list.replaceChildren(...labels.map(([label, service]) => {
        const item = document.createElement('li');
        const isSeo = !('active' in (service || {}));
        const active = isSeo ? Boolean(service?.configured) : Boolean(service?.active);
        const configured = Boolean(service?.configured);
        const badge = document.createElement('span');
        badge.className = `service-badge ${active ? 'is-active' : 'is-inactive'}`;
        badge.textContent = active ? 'Actif' : 'Inactif';
        item.append(document.createTextNode(`${label} : `), badge);
        if (service?.detail) {
          const detail = document.createElement('small');
          detail.textContent = service.detail;
          item.append(document.createElement('br'), detail);
        } else if (!configured) {
          const detail = document.createElement('small');
          detail.textContent = 'Variable serveur non définie.';
          item.append(document.createElement('br'), detail);
        }
        item.dataset.configured = configured ? 'true' : 'false';
        item.dataset.active = active ? 'true' : 'false';
        return item;
      }));
    } catch {
      list.textContent = 'État des services indisponible.';
    }
  }

  let currentVisitRange = '24h';

  function drawVisitsChart(points) {
    const canvas = document.querySelector('#visits-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const values = points.map((point) => Number(point.value || 0));
    const max = Math.max(1, ...values);
    const padding = { top: 24, right: 16, bottom: 36, left: 44 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    ctx.strokeStyle = '#d9d9de';
    ctx.fillStyle = '#5c5c66';
    ctx.font = '12px Arial, sans-serif';
    for (let step = 0; step <= 4; step += 1) {
      const y = padding.top + chartHeight - (chartHeight * step) / 4;
      const value = Math.round((max * step) / 4);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();
      ctx.fillText(String(value), 8, y + 4);
    }
    if (!points.length) {
      ctx.fillText('Aucune donnée pour cette période.', padding.left, padding.top + 20);
      return;
    }
    const stepX = points.length > 1 ? chartWidth / (points.length - 1) : chartWidth;
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = padding.left + index * stepX;
      const y = padding.top + chartHeight - (chartHeight * Number(point.value || 0)) / max;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#b07d2b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.lineTo(padding.left + (points.length - 1) * stepX, padding.top + chartHeight);
    ctx.lineTo(padding.left, padding.top + chartHeight);
    ctx.closePath();
    ctx.fillStyle = 'rgba(176,125,43,0.18)';
    ctx.fill();
    ctx.fillStyle = '#5c5c66';
    ctx.font = '11px Arial, sans-serif';
    const labelEvery = Math.max(1, Math.ceil(points.length / 8));
    points.forEach((point, index) => {
      if (index % labelEvery !== 0 && index !== points.length - 1) return;
      const x = padding.left + index * stepX;
      ctx.fillText(String(point.label || ''), Math.max(padding.left, x - 18), height - 12);
    });
  }

  async function loadVisits(range = currentVisitRange) {
    currentVisitRange = range;
    document.querySelectorAll('[data-visit-range]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.visitRange === range);
    });
    const status = document.querySelector('#visits-status');
    try {
      const data = await request(`/visits?range=${encodeURIComponent(range)}`);
      const total = document.querySelector('#visits-total');
      if (total) total.textContent = Number(data.total || 0).toLocaleString('fr-FR');
      drawVisitsChart(data.points || []);
      if (status) { status.textContent = ''; status.className = 'admin-status'; }
    } catch (error) {
      if (status) {
        status.textContent = error instanceof Error ? error.message : 'Visites indisponibles.';
        status.className = 'admin-status is-error';
      }
    }
  }

  async function processCampaign(campaignId) {
    let totals = { sent: 0, failed: 0, invalid: 0, remaining: 0 };
    for (let round = 0; round < 20; round += 1) {
      const result = await request('/newsletter/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: campaignId, limit: 50 }),
      });
      totals.sent += Number(result.sent || 0);
      totals.failed += Number(result.failed || 0);
      totals.invalid += Number(result.invalid || 0);
      totals.remaining = Number(result.remaining || 0);
      if (result.stopped || totals.remaining === 0) {
        return { ...totals, stopped: Boolean(result.stopped), message: result.message || '' };
      }
    }
    return { ...totals, stopped: false, message: 'Envoi en cours, relancez le traitement pour continuer.' };
  }

  function showAdminPanel(name) {
    document.querySelectorAll('.admin-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.panel === name);
    });
    document.querySelectorAll('.admin-panel').forEach((panel) => {
      panel.classList.toggle('is-active', panel.id === `panel-${name}`);
    });
  }

  async function refreshTables() {
    await Promise.all([
      loadTable('/project-leads', '#leads-table', (item) => `<tr><td>${escapeHtml(`${item.first_name || ''} ${item.last_name || ''}`.trim())}</td><td><a href="mailto:${escapeHtml(item.email)}">${escapeHtml(item.email)}</a><br><a href="tel:${escapeHtml(item.phone)}">${escapeHtml(item.phone)}</a></td><td>${item.budget == null ? '—' : `${Number(item.budget).toLocaleString('fr-FR')} FCFA`}</td><td>${escapeHtml(item.created_at || '')}</td><td>${escapeHtml(item.telegram_status === 'sent' ? 'Envoyée' : item.telegram_status === 'failed' ? 'À vérifier' : 'En attente')}</td></tr>`, 5),
      loadTable('/orders', '#orders-table', (item) => `<tr><td>${escapeHtml(item.plan?.name || 'Plan')}</td><td>${escapeHtml(item.name)}<br><small>${escapeHtml(item.email)}</small></td><td>${Number(item.amount || 0).toLocaleString('fr-FR')} ${escapeHtml(item.currency || 'XAF')}</td><td>${escapeHtml(item.status)}</td><td>${escapeHtml(item.delivery_status)}</td><td>${escapeHtml(item.created_at || '')}</td></tr>`, 6),
      loadTable('/plans', '#plans-table', (plan) => `<tr><td>${escapeHtml(plan.name)}${plan.pdf_available ? '' : ' <small>— PDF manquant</small>'}</td><td>${escapeHtml(plan.type)}</td><td>${escapeHtml(plan.surface)}</td><td>${Number(plan.price || 0).toLocaleString('fr-FR')} FCFA</td><td>${escapeHtml(plan.status === 'published' ? 'Publié' : 'Masqué')}</td><td><button type="button" data-action="edit-plan" data-id="${escapeHtml(plan.id)}" data-name="${escapeHtml(plan.name)}" data-type="${escapeHtml(plan.type)}" data-surface="${escapeHtml(plan.surface)}" data-price="${escapeHtml(plan.price)}" data-description="${escapeHtml(plan.description)}" data-status="${escapeHtml(plan.status)}" data-quiz-criteria="${escapeHtml(JSON.stringify(plan.quiz_criteria || {}))}">Modifier</button> <button type="button" data-action="delete-plan" data-id="${escapeHtml(plan.id)}">Supprimer</button></td></tr>`, 6),
      loadTable('/news', '#news-table', (item) => `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.date || '')}</td><td>${escapeHtml(item.status === 'published' ? 'Publié' : 'Masqué')}</td><td><button type="button" data-action="edit-news" data-id="${escapeHtml(item.id)}" data-title="${escapeHtml(item.title)}" data-category="${escapeHtml(item.category)}" data-date="${escapeHtml(item.date || '')}" data-location="${escapeHtml(item.location || '')}" data-summary="${escapeHtml(item.summary || '')}" data-content="${escapeHtml(item.content || '')}" data-status="${escapeHtml(item.status)}">Modifier</button> <button type="button" data-action="toggle-news" data-id="${escapeHtml(item.id)}" data-status="${escapeHtml(item.status)}">${item.status === 'published' ? 'Masquer' : 'Publier'}</button> <button type="button" data-action="delete-news" data-id="${escapeHtml(item.id)}">Supprimer</button></td></tr>`),
      loadTable('/videos', '#videos-table', (item) => `<tr><td>${escapeHtml(item.title || item.url || '')}</td><td>${escapeHtml(item.publishedAt || item.published_at || item.date || '')}</td><td>${Number(item.views ?? item.viewCount ?? 0).toLocaleString('fr-FR')}</td><td>${escapeHtml(item.status || 'Publié')}</td><td>YouTube</td></tr>`),
      loadTable('/newsletter/subscribers', '#subscribers-table', (item) => `<tr><td>${escapeHtml(item.email)}</td><td>${escapeHtml(item.createdAt || '')}</td><td>${escapeHtml(item.status === 'active' ? 'Actif' : item.status === 'invalid' ? 'Invalide' : 'Désinscrit')}</td><td>${item.status === 'active' ? `<button type="button" data-action="unsubscribe" data-id="${escapeHtml(item.id)}">Désinscrire</button>` : '—'}</td></tr>`, 4),
      loadTable('/newsletter/campaigns', '#campaigns-table', (item) => `<tr><td>${escapeHtml(item.subject)}</td><td>${Number(item.recipients || 0).toLocaleString('fr-FR')}</td><td>${Number(item.sentCount || 0).toLocaleString('fr-FR')}</td><td>${escapeHtml(item.status === 'sent' ? 'Envoyée' : item.status === 'sending' ? 'En cours' : 'Brouillon')}</td><td>${escapeHtml(item.sent_at || item.created_at || '')}</td><td>${item.status !== 'sent' ? `<button type="button" data-action="process-campaign" data-id="${escapeHtml(item.id)}">Continuer l’envoi</button>` : '—'}</td></tr>`, 6),
    ]);
  }

  async function initializeAdmin() {
    const tabs = document.querySelectorAll('.admin-tab');
    const panels = document.querySelectorAll('.admin-panel');
    tabs.forEach((tab) => tab.addEventListener('click', () => {
      tabs.forEach((item) => item.classList.toggle('is-active', item === tab));
      panels.forEach((panel) => panel.classList.toggle('is-active', panel.id === `panel-${tab.dataset.panel}`));
    }));
    document.querySelectorAll('[data-visit-range]').forEach((button) => {
      button.addEventListener('click', () => loadVisits(button.dataset.visitRange).catch(() => {}));
    });
    document.querySelector('#show-subscribers')?.addEventListener('click', () => showAdminPanel('subscribers'));
    document.querySelector('#back-to-newsletter')?.addEventListener('click', () => showAdminPanel('newsletter'));
    document.querySelectorAll('.admin-add').forEach((button) => button.addEventListener('click', () => document.querySelector(`#${button.dataset.form}`)?.classList.remove('is-hidden')));
    document.querySelectorAll('.admin-cancel').forEach((button) => button.addEventListener('click', () => {
      const form = button.closest('form');
      if (!form) return;
      delete form.dataset.editId;
      form.reset();
      if (form.id === 'plan-form') {
        form.querySelector('h3').textContent = 'Nouveau plan';
        renderPlanCriteria(form, '');
      }
      if (form.id === 'news-form') {
        const titleNode = form.querySelector('#news-form-title');
        if (titleNode) titleNode.textContent = 'Poster l’actualité';
        const submit = form.querySelector('#news-submit');
        if (submit) submit.textContent = 'Poster l’actualité';
      }
      form.classList.add('is-hidden');
    }));
    const planForm = document.querySelector('#plan-form');
    const planType = planForm?.elements.type;
    planType?.addEventListener('change', () => renderPlanCriteria(planForm, planType.value));
    planForm?.addEventListener('change', (event) => {
      if (event.target instanceof Element && event.target.matches('#plan-criteria-fields select')) updatePlanCriteria(planForm);
    });
    if (planForm) renderPlanCriteria(planForm, '');
    const videoDate = document.querySelector('#video-form input[name="date"]');
    if (videoDate && !videoDate.value) videoDate.value = new Date().toISOString().slice(0, 10);

    document.querySelectorAll('.admin-form').forEach((form) => form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const editId = (form.id === 'plan-form' || form.id === 'news-form') ? form.dataset.editId : '';
      const endpoint = editId ? `/${form.id === 'news-form' ? 'news' : 'plans'}/${encodeURIComponent(editId)}` : (form.dataset.endpoint || (form.id === 'plan-form' ? '/plans' : form.id === 'news-form' ? '/news' : ''));
      if (!endpoint) return;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const method = editId || (form.dataset.endpoint?.endsWith('/stats') || form.dataset.endpoint?.endsWith('/settings') || form.dataset.endpoint?.endsWith('/filter-settings')) ? 'PUT' : 'POST';
        await request(endpoint, { method, body: new FormData(form) });
        setStatus(form, 'Enregistrement effectué.');
        form.reset();
        if (form.id === 'plan-form' || form.id === 'news-form') {
          if (form.id === 'plan-form') renderPlanCriteria(form, '');
          if (form.id === 'news-form') {
            const titleNode = form.querySelector('#news-form-title');
            if (titleNode) titleNode.textContent = 'Poster l’actualité';
            const submit = form.querySelector('#news-submit');
            if (submit) submit.textContent = 'Poster l’actualité';
          }
          delete form.dataset.editId;
          form.classList.add('is-hidden');
        }
        await Promise.all([refreshTables(), loadStats()]);
        if (form.dataset.endpoint?.endsWith('/settings') || form.dataset.endpoint?.endsWith('/filter-settings')) await loadSettings();
        if (form.dataset.endpoint?.endsWith('/integrations')) await loadIntegrationStatus();
      } catch (error) {
        setStatus(form, error instanceof Error ? error.message : 'Échec de l’enregistrement.', true);
      } finally { button.disabled = false; }
    }));


    const composeForm = document.querySelector('#newsletter-compose-form');
    composeForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!composeForm.checkValidity()) { composeForm.reportValidity(); return; }
      const button = composeForm.querySelector('button[type="submit"]');
      button.disabled = true;
      setStatus(composeForm, 'Création de la campagne et envoi en cours…');
      try {
        const campaign = await request('/newsletter/campaigns', { method: 'POST', body: new FormData(composeForm) });
        const result = await processCampaign(campaign.id);
        const parts = [`${result.sent} email(s) envoyé(s)`];
        if (result.failed) parts.push(`${result.failed} en échec`);
        if (result.invalid) parts.push(`${result.invalid} adresse(s) invalide(s) désinscrite(s)`);
        if (result.remaining) parts.push(`${result.remaining} restant(s) dans la file`);
        setStatus(composeForm, `${parts.join(', ')}.${result.message ? ` ${result.message}` : ''}`, Boolean(result.stopped));
        composeForm.reset();
        await Promise.all([refreshTables(), loadStats()]);
      } catch (error) {
        setStatus(composeForm, error instanceof Error ? error.message : 'Échec de l’envoi de la newsletter.', true);
      } finally { button.disabled = false; }
    });
    document.querySelector('#newsletter-cleanup')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const result = await request('/newsletter/cleanup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        setStatus(composeForm, `Nettoyage terminé : ${result.invalid || 0} adresse(s) invalide(s), ${result.duplicates || 0} doublon(s) désinscrit(s).`);
        await Promise.all([refreshTables(), loadStats()]);
      } catch (error) {
        setStatus(composeForm, error instanceof Error ? error.message : 'Nettoyage impossible.', true);
      } finally { button.disabled = false; }
    });

    document.addEventListener('click', async (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const edit = target.closest('[data-action="edit-plan"]');
      if (edit) {
        const form = document.querySelector('#plan-form');
        if (!form) return;
        form.dataset.editId = edit.dataset.id;
        form.classList.remove('is-hidden');
        form.querySelector('h3').textContent = 'Modifier le plan';
        ['name', 'type', 'surface', 'price', 'description', 'status'].forEach((name) => { if (form.elements[name]) form.elements[name].value = edit.dataset[name] || ''; });
        renderPlanCriteria(form, edit.dataset.type, JSON.parse(edit.dataset.quizCriteria || '{}'));
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const editNews = target.closest('[data-action="edit-news"]');
      if (editNews) {
        const form = document.querySelector('#news-form');
        if (!form) return;
        form.dataset.editId = editNews.dataset.id;
        form.classList.remove('is-hidden');
        const titleNode = form.querySelector('#news-form-title');
        if (titleNode) titleNode.textContent = 'Modifier l’actualité';
        const submit = form.querySelector('#news-submit');
        if (submit) submit.textContent = 'Enregistrer les modifications';
        ['title', 'category', 'date', 'location', 'summary', 'content', 'status'].forEach((name) => {
          if (form.elements[name]) form.elements[name].value = editNews.dataset[name] || '';
        });
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const action = target.closest('[data-action]');
      if (!action) return;
      const id = action.dataset.id;
      try {
        action.disabled = true;
        if (action.dataset.action === 'delete-plan') {
          if (!window.confirm('Supprimer définitivement ce plan ? Les commandes déjà créées empêchent sa suppression.')) return;
          await request(`/plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
        } else if (action.dataset.action === 'toggle-news') {
          const nextStatus = action.dataset.status === 'published' ? 'hidden' : 'published';
          await request(`/news/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: nextStatus }) });
        } else if (action.dataset.action === 'delete-news') {
          if (!window.confirm('Supprimer définitivement cette actualité ?')) return;
          await request(`/news/${encodeURIComponent(id)}`, { method: 'DELETE' });
        } else if (action.dataset.action === 'process-campaign') {
          const result = await processCampaign(id);
          window.alert(`${result.sent} email(s) envoyé(s)${result.remaining ? `, ${result.remaining} restant(s) dans la file` : ''}.${result.message ? ` ${result.message}` : ''}`);
        } else if (action.dataset.action === 'unsubscribe') {
          if (!window.confirm('Désinscrire cette adresse de la newsletter ?')) return;
          await request(`/newsletter/subscribers/${encodeURIComponent(id)}`, { method: 'DELETE' });
        } else return;
        await Promise.all([refreshTables(), loadStats()]);
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'Action impossible.');
      } finally { action.disabled = false; }
    });

    await Promise.all([refreshTables(), loadStats(), loadSettings(), loadIntegrationStatus(), loadVisits('24h')]);
  }

  checkSession().catch(() => {});
})();
