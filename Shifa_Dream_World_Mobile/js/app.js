(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const main = $('main-app');
  // Apply native lazy loading to static and dynamically-rendered images.
  const prepareImage = image => {
    if (!image.hasAttribute('loading')) image.setAttribute('loading', 'lazy');
    if (!image.hasAttribute('decoding')) image.setAttribute('decoding', 'async');
    if (!image.hasAttribute('fetchpriority')) image.setAttribute('fetchpriority', 'low');
  };
  document.querySelectorAll('img').forEach(prepareImage);
  const imageMutationObserver = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'IMG') prepareImage(node);
        node.querySelectorAll?.('img').forEach(prepareImage);
      }
    }
  });
  imageMutationObserver.observe(document.documentElement, {childList:true,subtree:true});
  const brandLogo = document.querySelector('.pvt-brand-logo');
  if (brandLogo) {
    brandLogo.setAttribute('loading', 'eager');
    brandLogo.setAttribute('fetchpriority', 'high');
  }
  function switchTab(tab) {
    const allowed = ['home', 'social', 'chat', 'profile', 'updates', 'calls'];
    if (!allowed.includes(tab)) return;
    const renderTab = () => {
      document.querySelectorAll('.app-tab').forEach(section => section.classList.add('hidden'));
      $('tab-' + tab)?.classList.remove('hidden');
      document.querySelectorAll('.bnav-btn').forEach(button => {
        const active = button.dataset.tab === tab;
        button.classList.toggle('active', active);
        button.setAttribute('aria-current', active ? 'page' : 'false');
        // Give the selected destination a shared snapshot name for native tab morphing.
        button.style.setProperty('view-transition-name', active ? 'pvt-active-nav' : 'none');
      });
      $('header-title').textContent = ({home:'Pvt App',social:'Friends',chat:'Chats',profile:'Settings',updates:'Updates',calls:'Calls'})[tab];
      window.scrollTo({top:0,behavior:'auto'});
    };
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion && typeof document.startViewTransition === 'function') {
      try { document.startViewTransition(renderTab); }
      catch { renderTab(); }
    } else {
      renderTab();
    }
  }
  window.switchTab = switchTab;
  $('btn-enter')?.addEventListener('click', () => {
    $('entry-screen')?.classList.add('hidden');
    main?.classList.remove('hidden');
    switchTab('chat');
  });
  document.querySelectorAll('.bnav-btn').forEach(button => button.addEventListener('click', () => switchTab(button.dataset.tab)));
  const launchParams = new URLSearchParams(location.search);
  const launchTab = launchParams.get('tab');
  if (allowedLaunchTab(launchTab)) {
    $('entry-screen')?.classList.add('hidden');
    main?.classList.remove('hidden');
    switchTab(launchTab);
  }
  function allowedLaunchTab(tab) { return ['home', 'social', 'chat', 'profile', 'updates', 'calls'].includes(tab); }
  // Lightweight liquid ripple feedback for touch and pointer input.
  document.addEventListener('pointerdown', event => {
    const button = event.target.closest('button, .bnav-btn, [role=button]');
    if (!button || button.disabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'pvt-ripple';
    ripple.style.left = `${event.clientX - rect.left}px`;
    ripple.style.top = `${event.clientY - rect.top}px`;
    button.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), {once:true});
  }, {passive:true});
  // Keep popover menus predictable on touch devices: close them when the user taps elsewhere or chooses an action.
  document.addEventListener('click', event => {
    const currentDetails = event.target.closest('details');
    document.querySelectorAll('details[open]').forEach(item => {
      if (!currentDetails || item !== currentDetails) item.open = false;
    });
    if (event.target.closest('.chat-inbox-more-menu button, .chat-more-menu-panel button')) {
      currentDetails?.removeAttribute('open');
    }
  });

  let installPrompt = null;
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !window.navigator.standalone) {
    const installButton = $('btn-install-app');
    if (installButton) {
      installButton.classList.remove('hidden');
      installButton.innerHTML = '<i class="fa-solid fa-share-from-square mr-2"></i>Add Pvt App to Home Screen';
    }
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); installPrompt = event; $('btn-install-app')?.classList.remove('hidden');
  });
  $('btn-install-app')?.addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }
    if (isIOS) {
      window.alert('Safari mein Share button dabayein, phir “Add to Home Screen” select karein.');
    }
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
  }
})();
