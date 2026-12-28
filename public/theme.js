// Before the first drawing, so that the page never flashes in the other colours. Same key as src/ui/theme.ts.
try { if (localStorage.getItem('polis.theme') === 'light') document.documentElement.dataset.theme = 'light'; } catch { /* no storage: dark */ }
