const paths = {
  save: '<path d="M4 3h12l5 5v13H3V3zM7 3v6h9V3M7 21v-8h10v8"/>',
  map: '<path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17"/>',
  file: '<path d="M5 2h9l5 5v15H5zM14 2v6h5M9 15h6m-3-3v6"/>',
  open: '<path d="M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  undo: '<path d="M9 5 3 11l6 6M4 11h10q7 0 7 8"/>',
  redo: '<path d="m15 5 6 6-6 6m5-6H10q-7 0-7 8"/>',
  play: '<path d="M6 4v16l13-8Z" fill="currentColor"/>',
  select: '<path d="M4 3l16 8-7 2-3 7z"/>',
  erase: '<path d="M3 14 14 3l7 7-10 10H9zM8 9l8 8M9 20h12"/>',
  edit: '<path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/>',
  dice: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 14v1m8 1v1m1-5v1M12 6v1"/>',
  blast:
    '<path d="m4 20 9-9m-3-3L2 16m6 6 8-8m0-12 1.6 4.4L22 8l-4.4 1.6L16 14l-1.6-4.4L10 8l4.4-1.6z"/>',
  reset: '<path d="M3 4v6h6M4 10a8.5 8.5 0 1 1 1 7"/>',
  book: '<path d="M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15M5 9h4m-4 4h4m6-4h4m-4 4h4"/>',
  cross: '<path d="m6 6 12 12m0-12L6 18"/>',
  pin: '<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  check: '<path d="m4 12 5 5 11-11"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.5"/>',
  party: '<path d="M12 2Q8 6 3 6v6q0 5 9 10 9-5 9-10V6q-5 0-9-4Z"/><path d="m12 7 2 4-2 5-2-5Z"/>',
  skull:
    '<path d="M8 20v-3a8 8 0 1 1 8 0v3H8ZM12 18v2"/><circle cx="8.5" cy="11" r="1.2"/><circle cx="15.5" cy="11" r="1.2"/>',
  move: '<path d="M4 14Q2 9 3 6t4-3q4 0 3 6l-1 4-5 1ZM5 17l4-1v2q-2 3-4-1ZM15 16l-1-4q-1-6 3-6t4 6l-1 5-5-1ZM15 19l4 1q-3 4-4-1Z"/>',
  heart: '<path fill="currentColor" d="M12 21 3 12C-3 4 7 0 12 7 17 0 27 4 21 12Z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h1"/>',
  log: '<path d="M6 17V6a3 3 0 1 1 6 0h9a3 3 0 0 0-3-3H9m9 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-4h10a3 3 0 0 0 3 4M9 10h6m-6 3h4"/>',
}
export const icon = (name: keyof typeof paths) =>
  `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${paths[name]}</svg>`
