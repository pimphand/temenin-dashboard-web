(() => {
  const key = 'temenin.theme';
  let savedTheme = null;
  try {
    savedTheme = localStorage.getItem(key);
  } catch {
    // The theme can still be changed for this page if storage is disabled.
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const setTheme = (dark) => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', dark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap');
    });
  };
  setTheme(savedTheme ? savedTheme === 'dark' : prefersDark);
  document.addEventListener('DOMContentLoaded', () => {
    setTheme(document.documentElement.classList.contains('dark'));
  });
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
    if (!button) return;
    const dark = !document.documentElement.classList.contains('dark');
    setTheme(dark);
    try {
      localStorage.setItem(key, dark ? 'dark' : 'light');
    } catch {
      // Keep the selected theme for the current page.
    }
  });
})();
