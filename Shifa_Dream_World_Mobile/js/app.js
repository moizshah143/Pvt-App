(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const main = $('main-app');
  const tabs = ['home','social','reels','chat','profile'];
  let activeTab = 'home';
  let transitionPending = false;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prepareImage = image => {
    if (!image.hasAttribute('loading')) image.setAttribute('loading', 'lazy');
    if (!image.hasAttribute('decoding')) image.setAttribute('decoding', 'async');
    if (!image.hasAttribute('fetchpriority')) image.setAttribute('fetchpriority', 'low');
  };
  document.querySelectorAll('img').forEach(prepareImage);
  const imageMutationObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.tagName === 'IMG') prepareImage(node);
      node.querySelectorAll?.('img').forEach(prepareImage);
    }
  });
  imageMutationObserver.observe(document.documentElement, {childList:true,subtree:true});
  const brandLogo = document.querySelector('.pvt-brand-logo');
  if (brandLogo) { brandLogo.setAttribute('loading','eager'); brandLogo.setAttribute('fetchpriority','high'); }

  function renderTab(tab) {
    if (!tabs.includes(tab)) return;
    const previous = activeTab;
    activeTab = tab;
    document.querySelectorAll('.app-tab').forEach(section => {
      const selected = section.id === 'tab-' + tab;
      section.classList.toggle('hidden', !selected);
      section.classList.toggle('is-active-tab', selected);
      section.setAttribute('aria-hidden', selected ? 'false' : 'true');
    });
    document.querySelectorAll('.bnav-btn').forEach(button => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-current', selected ? 'page' : 'false');
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      button.style.setProperty('view-transition-name', selected ? 'pvt-active-nav' : 'none');
    });
    const titles = {home:'Pvt App',social:'Explore',reels:'Reels',chat:'Messages',profile:'Profile'};
    const title = $('header-title');
    if (title) title.textContent = titles[tab] || 'Pvt App';
    document.documentElement.dataset.activeTab = tab;
    if (previous !== tab) window.scrollTo({top:0,behavior:reduceMotion()?'auto':'smooth'});
    document.dispatchEvent(new CustomEvent('pvt:tab-changed',{detail:{tab,previous}}));
  }

  function switchTab(tab, options={}) {
    if (!tabs.includes(tab) || (transitionPending && !options.fromHistory)) return;
    const run = () => renderTab(tab);
    if (!reduceMotion() && typeof document.startViewTransition === 'function' && activeTab !== tab) {
      try {
        transitionPending = true;
        const transition = document.startViewTransition(run);
        transition.finished.then(() => { transitionPending = false; }, () => { transitionPending = false; });
      } catch { transitionPending = false; run(); }
    } else run();
    if (options.history !== false && !options.fromHistory) {
      const url = new URL(location.href);
      url.searchParams.set('tab',tab);
      history.pushState({pvtTab:tab},'',url);
    }
  }
  window.switchTab = switchTab;
  const welcomeGate = $('welcome-gate');
  const openAuth = mode => {
    welcomeGate?.classList.add('is-leaving');
    window.setTimeout(() => {
      welcomeGate?.classList.add('hidden');
      main?.classList.remove('hidden');
      switchTab('chat');
      const signIn=$('chat-signin-form'), signUp=$('chat-signup-form');
      if(mode==='signup'){$('chat-show-signup')?.click();}
      else {$('chat-show-signin')?.click();}
      (mode==='signup'?signUp:signIn)?.querySelector('input')?.focus({preventScroll:true});
    }, reduceMotion()?0:220);
  };
  $('welcome-create-account')?.addEventListener('click',()=>openAuth('signup'));
  $('welcome-sign-in')?.addEventListener('click',()=>openAuth('signin'));
  window.addEventListener('pvt:auth-state',event=>{
    if(event.detail?.signedIn){
      welcomeGate?.classList.add('hidden');
      main?.classList.remove('hidden');
    } else {
      main?.classList.add('hidden');
      welcomeGate?.classList.remove('hidden','is-leaving');
    }
  });
  document.querySelectorAll('.bnav-btn').forEach(button => {
    button.addEventListener('click',()=>switchTab(button.dataset.tab));
  });
  window.addEventListener('popstate',event=>{
    const tab=event.state?.pvtTab||new URLSearchParams(location.search).get('tab')||'home';
    switchTab(tab,{fromHistory:true,history:false});
  });
  const launchTab = new URLSearchParams(location.search).get('tab');
  renderTab(tabs.includes(launchTab)?launchTab:'home');
  history.replaceState({pvtTab:tabs.includes(launchTab)?launchTab:'home'},'',location.href);

  // Small liquid ripple feedback, disabled for reduced-motion users.
  document.addEventListener('pointerdown',event=>{
    const button=event.target.closest('button,.bnav-btn,[role=button]');
    if(!button||button.disabled||reduceMotion())return;
    const rect=button.getBoundingClientRect(),ripple=document.createElement('span');
    ripple.className='pvt-ripple';ripple.style.left=(event.clientX-rect.left)+'px';ripple.style.top=(event.clientY-rect.top)+'px';
    button.appendChild(ripple);ripple.addEventListener('animationend',()=>ripple.remove(),{once:true});
  },{passive:true});

  let installPrompt=null;
  const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(isIOS&&!window.navigator.standalone){
    const installButton=$('btn-install-app');
    if(installButton){installButton.classList.remove('hidden');installButton.innerHTML='<i class="fa-solid fa-share-from-square mr-2"></i>Add Pvt App to Home Screen';}
  }
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('btn-install-app')?.classList.remove('hidden');});
  $('btn-install-app')?.addEventListener('click',async()=>{
    if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return;}
    if(isIOS)window.alert('Safari mein Share button dabayein, phir “Add to Home Screen” select karein.');
  });
  if('serviceWorker'in navigator&&location.protocol!=='file:'){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
  }
})();