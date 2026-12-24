// Apply the saved theme before first paint so the preloader matches (no white flash in dark mode).
try {
  if (localStorage.getItem('structura_theme_mode') === 'dark') document.documentElement.classList.add('dark');
} catch (e) {
  /* storage blocked: stay light */
}
