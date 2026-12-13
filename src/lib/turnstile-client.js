let apiPromise;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile unavailable'));
      script.onerror = () => reject(new Error('Turnstile unavailable'));
      document.head.append(script);
    }).catch((error) => {
      apiPromise = null;
      throw error;
    });
  }
  return apiPromise;
}

export async function mountTurnstile(container, sitekey, action) {
  if (!sitekey) return null;
  const turnstile = await loadTurnstile();
  let token = '';
  const widgetId = turnstile.render(container, {
    sitekey,
    action,
    callback: (value) => { token = value; },
    'expired-callback': () => { token = ''; },
    'error-callback': () => { token = ''; },
  });
  return {
    token: () => token,
    reset: () => {
      token = '';
      turnstile.reset(widgetId);
    },
  };
}
