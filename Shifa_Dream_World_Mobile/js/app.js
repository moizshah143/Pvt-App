(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const welcome = $('welcome-screen');
  const main = $('main-app');
  function switchTab(tab) {
    const allowed = ['home', 'social', 'chat', 'profile'];
    if (!allowed.includes(tab)) return;
    document.querySelectorAll('.app-tab').forEach(section => section.classList.add('hidden'));
    $('tab-' + tab)?.classList.remove('hidden');
    document.querySelectorAll('.bnav-btn').forEach(button => {
      const active = button.dataset.tab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
    });
    $('header-title').textContent = ({home:'Pvt App',social:'Friends',chat:'Chats',profile:'Profile'})[tab];
    window.scrollTo({top:0,behavior:'smooth'});
  }
  window.switchTab = switchTab;
  $('btn-enter')?.addEventListener('click', () => {
    welcome?.classList.add('hidden');
    main?.classList.remove('hidden');
    switchTab('home');
  });
  document.querySelectorAll('.bnav-btn').forEach(button => button.addEventListener('click', () => switchTab(button.dataset.tab)));
  const launchParams = new URLSearchParams(location.search);
  const launchTab = launchParams.get('tab');
  if (allowedLaunchTab(launchTab)) {
    welcome?.classList.add('hidden');
    main?.classList.remove('hidden');
    switchTab(launchTab);
  }
  function allowedLaunchTab(tab) { return ['home', 'social', 'chat', 'profile'].includes(tab); }
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); installPrompt = event; $('btn-install-app')?.classList.remove('hidden');
  });
  $('btn-install-app')?.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null;
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
  }
})();
