(() => {
  const form = document.querySelector('#newsletter-unsubscribe-form');
  const status = document.querySelector('#newsletter-unsubscribe-status');
  if (!form || !status) return;

  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  if (window.location.hash) history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  if (!token) {
    form.hidden = true;
    status.textContent = 'Pour confirmer votre désinscription, ouvrez le lien personnel reçu par email. Si vous ne le retrouvez plus, contactez-nous.';
    return;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    const payload = {
      email: String(form.elements.email.value || '').trim(),
      confirmed: form.elements.confirmed.checked,
      token,
    };

    button.disabled = true;
    status.className = 'admin-status';
    status.textContent = 'Enregistrement de votre choix…';
    try {
      const response = await fetch('/api/newsletter/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'La désinscription n’a pas pu être enregistrée.');
      status.className = 'admin-status is-success';
      status.textContent = result.message || 'Votre désinscription est enregistrée.';
      form.elements.email.readOnly = true;
      form.elements.confirmed.disabled = true;
    } catch (error) {
      status.className = 'admin-status is-error';
      status.textContent = error instanceof Error ? error.message : 'La désinscription n’a pas pu être enregistrée. Réessayez ou contactez-nous.';
      button.disabled = false;
    }
  });
})();
