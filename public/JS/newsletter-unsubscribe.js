(() => {
  const form = document.querySelector('#newsletter-unsubscribe-form');
  const status = document.querySelector('#newsletter-unsubscribe-status');
  if (!form || !status) return;

  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
  if (window.location.hash) history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    status.textContent = 'Ce lien de désinscription est invalide ou incomplet. Utilisez le lien reçu par email ou contactez-nous.';
    form.querySelector('button[type="submit"]').disabled = true;
    return;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = 'Enregistrement de votre choix…';
    try {
      const response = await fetch('/api/newsletter/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'La désinscription n’a pas pu être enregistrée.');
      status.textContent = 'Votre désinscription est enregistrée. Vous ne recevrez plus les emails de newsletter.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'La désinscription n’a pas pu être enregistrée. Réessayez ou contactez-nous.';
      button.disabled = false;
    }
  });
})();
