// The page without the 3D world: only the detail sheets and full-size pictures need a script.
const box = document.querySelector('.lightbox');
document.addEventListener('click', e => {
  const open = e.target.closest('[data-open]'), zoom = e.target.closest('.zoom');
  if (open) document.getElementById(open.dataset.open).showModal();
  if (zoom) { const i = zoom.querySelector('img'), o = box.querySelector('img'); o.src = i.currentSrc || i.src; o.alt = i.alt; box.showModal(); }
  if (e.target === box || e.target.closest('.lb-close, .lightbox img')) box.close();
  if (e.target.matches('dialog.sheet') || e.target.closest('.sheet-close, dialog a[href^="#"]')) e.target.closest('dialog').close();
});
