if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/student/service-worker.js', { scope: '/student/' })
      .catch(error => console.warn('PWAの登録に失敗しました。', error));
  });
}
