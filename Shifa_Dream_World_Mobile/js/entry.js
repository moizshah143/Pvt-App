(() => {
  'use strict';
  const enter = () => {
    const button = document.getElementById('btn-enter');
    const screen = document.getElementById('entry-screen');
    const app = document.getElementById('main-app');
    if (!screen || !app) return;
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
    }
    screen.classList.add('hidden');
    screen.hidden = true;
    screen.style.setProperty('display', 'none', 'important');
    app.hidden = false;
    app.classList.remove('hidden');
    app.style.removeProperty('display');
    app.style.display = 'flex';
    const tabs = [...document.querySelectorAll('.app-tab')];
    tabs.forEach(tab => tab.classList.toggle('hidden', tab.id !== 'tab-home'));
    document.querySelectorAll('.bnav-btn').forEach(tab => {
      const active = tab.dataset.tab === 'home';
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-current', active ? 'page' : 'false');
    });
    const title = document.getElementById('header-title');
    if (title) title.textContent = 'Pvt App';
    if (typeof window.switchTab === 'function') {
      try { window.switchTab('home'); } catch (_) {}
    }
    window.scrollTo({top:0, behavior:'instant'});
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  };
  const bind = () => {
    const button = document.getElementById('btn-enter');
    if (!button || button.dataset.entryBound === 'true') return;
    button.dataset.entryBound = 'true';
    button.addEventListener('click', enter, {capture:true});
    button.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        enter();
      }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, {once:true});
  else bind();
})();