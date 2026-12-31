(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const conversation = $('chat-conversation');
  const backButton = $('chat-inbox-back');
  const header = conversation?.querySelector('.chat-conversation-head');
  if (!conversation || !header) return;

  // Put secondary conversation actions in one predictable overflow menu.
  const menu = document.createElement('details');
  menu.className = 'chat-header-more';
  menu.innerHTML = '<summary aria-label="More chat actions" title="More chat actions"><i class="fa-solid fa-ellipsis-vertical"></i></summary><div class="chat-header-more-menu"></div>';
  const menuItems = ['chat-mute-room-btn','chat-e2ee-btn','chat-retention-btn','chat-clear-history','chat-group-manage'];
  const menuPanel = menu.querySelector('.chat-header-more-menu');
  for (const id of menuItems) {
    const control = $(id);
    if (!control) continue;
    control.classList.remove('chat-clear-btn');
    control.classList.add('chat-menu-action');
    const icon = control.querySelector('i');
    const label = control.getAttribute('title') || control.getAttribute('aria-label') || control.textContent.trim() || 'Action';
    control.setAttribute('aria-label', label);
    control.setAttribute('title', label);
    if (icon && !control.textContent.trim()) control.append(document.createTextNode(' ' + label));
    menuPanel.append(control);
  }
  header.append(menu);

  const syncState = () => {
    const open = !conversation.classList.contains('hidden');
    document.body.classList.toggle('pvt-chat-open', open);
    if (open && !history.state?.pvtConversation) {
      history.pushState({...history.state,pvtConversation:true}, '', location.href);
    }
    if (!open && history.state?.pvtConversation) {
      history.replaceState({...history.state,pvtConversation:false}, '', location.href);
    }
  };
  new MutationObserver(syncState).observe(conversation, {attributes:true,attributeFilter:['class']});
  syncState();

  menu.addEventListener('click', event => {
    if (event.target.closest('button')) menu.open = false;
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.chat-header-more')) menu.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !conversation.classList.contains('hidden')) {
      event.preventDefault();
      backButton?.click();
    }
  });
  window.addEventListener('popstate', () => {
    if (!conversation.classList.contains('hidden')) backButton?.click();
  });
  backButton?.addEventListener('click', () => {
    if (history.state?.pvtConversation) history.replaceState({...history.state,pvtConversation:false}, '', location.href);
  });
})();