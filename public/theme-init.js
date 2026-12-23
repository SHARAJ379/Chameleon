// Sets the theme before first paint, so the page never flashes the wrong one. It is light, unless
// dark was chosen with the theme switch.
// This is its own file because the Content-Security-Policy blocks inline scripts.
(() => {
  let theme = 'light';
  try {
    if (localStorage.getItem('theme') === 'dark') theme = 'dark';
  } catch {
    // Storage is blocked, so there is no choice to remember.
  }
  document.documentElement.dataset.theme = theme;
  if (theme === 'dark') {
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0c1914');
  }
})();
