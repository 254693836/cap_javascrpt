(() => {
  'use strict';
  let dialog, image, zoom = 1;
  function open(url, label) {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'problem-image-zoom';
      dialog.setAttribute('aria-label', '写真の拡大');
      dialog.innerHTML = '<div class="problem-image-zoom-toolbar"><button type="button" data-zoom="out" aria-label="縮小">－</button><button type="button" data-zoom="in" aria-label="拡大">＋</button><button type="button" data-zoom="close">閉じる</button></div><div class="problem-image-zoom-content"><img alt=""></div>';
      document.body.appendChild(dialog);
      image = dialog.querySelector('img');
      dialog.addEventListener('click', event => {
        const action = event.target.dataset.zoom;
        if (action === 'close') dialog.close();
        if (action === 'in' || action === 'out') {
          zoom = Math.min(4, Math.max(0.5, zoom * (action === 'in' ? 1.25 : 0.8)));
          image.style.width = `${zoom * 100}%`;
        }
      });
    }
    zoom = 1;
    image.style.width = '100%';
    image.src = url;
    image.alt = label;
    if (!dialog.open) dialog.showModal();
  }
  document.addEventListener('click', event => {
    const avatar = event.target.closest('.sapFAvatar');
    if (!avatar) return;
    const field = avatar.closest('[id*="problemImageUrl"], [id*="answerImageUrl"]');
    if (!field) return;
    let match;
    try { match = decodeURIComponent(location.hash).match(/Problems\('([^']+)'\)/); } catch { return; }
    if (!match) return;
    const kind = field.id.includes('answerImageUrl') ? 'answer' : 'problem';
    event.preventDefault();
    event.stopPropagation();
    open('/api/problems/' + encodeURIComponent(match[1]) + '/image/' + kind, kind === 'problem' ? '問題写真' : '回答写真');
  }, true);
})();
