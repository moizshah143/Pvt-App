(() => {
  'use strict';
  const input = document.getElementById('chat-message-input');
  const composer = input?.closest('.chat-composer');
  if (!input || !composer || document.getElementById('pvt-custom-keyboard')) return;

  input.readOnly = true;
  input.setAttribute('inputmode', 'none');
  input.setAttribute('aria-haspopup', 'dialog');
  input.setAttribute('aria-controls', 'pvt-custom-keyboard');

  const panel = document.createElement('section');
  panel.id = 'pvt-custom-keyboard';
  panel.className = 'pvt-keyboard';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Pvt App keyboard');
  panel.innerHTML = `
    <div class="pvt-kb-top"><span class="pvt-kb-brand"><i class="fa-solid fa-keyboard"></i> PVT KEYBOARD</span><button type="button" data-kb-action="hide" class="pvt-kb-done">Done <i class="fa-solid fa-chevron-down"></i></button></div>
    <div class="pvt-kb-rows">
      <div class="pvt-kb-row pvt-kb-numbers" data-kb-row="numbers"></div>
      <div class="pvt-kb-row" data-kb-row="1"></div>
      <div class="pvt-kb-row pvt-kb-row-inset" data-kb-row="2"></div>
      <div class="pvt-kb-row" data-kb-row="3"></div>
      <div class="pvt-kb-row pvt-kb-actions">
        <button type="button" class="pvt-kb-special" data-kb-action="symbols">?123</button>
        <button type="button" class="pvt-kb-special pvt-kb-emoji" data-kb-action="emoji" aria-label="Open emoji picker"><i class="fa-regular fa-face-smile"></i></button>
        <button type="button" class="pvt-kb-space" data-kb-key=" ">English</button>
        <button type="button" class="pvt-kb-special" data-kb-key=",">,</button>
        <button type="button" class="pvt-kb-special" data-kb-key=".">.</button>
        <button type="button" class="pvt-kb-send" data-kb-action="send" aria-label="Send message"><i class="fa-solid fa-paper-plane"></i></button>
      </div>
    </div>`;
  composer.insertAdjacentElement('afterend', panel);

  const rows = {
    numbers: '1234567890',
    letters: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    symbols: ['@#$%&-*+()', '!?/\\:;\'"', '[]{}<>_=']
  };
  let shifted = false;
  let symbolMode = false;
  let lastInput = input;
  const nav = document.querySelector('.bnav-btn')?.parentElement;

  function makeKey(label, key, className = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pvt-kb-key ' + className;
    button.dataset.kbKey = key;
    button.textContent = label;
    button.setAttribute('aria-label', key === ' ' ? 'Space' : label);
    return button;
  }
  function buildKeys() {
    const numberRow = panel.querySelector('[data-kb-row="numbers"]');
    numberRow.replaceChildren(...[...rows.numbers].map(ch => makeKey(ch, ch, 'pvt-kb-number')));
    rows.letters.forEach((letters, index) => {
      const row = panel.querySelector('[data-kb-row="' + (index + 1) + '"]');
      const values = symbolMode ? rows.symbols[index] : letters;
      const keys=[...values].map(ch => makeKey(shifted && !symbolMode ? ch.toUpperCase() : ch, shifted && !symbolMode ? ch.toUpperCase() : ch));
      if(index===2){
        const shift=makeKey('⇧','shift','pvt-kb-special');
        const backspace=makeKey('⌫','backspace','pvt-kb-special');
        shift.setAttribute('aria-label','Shift');backspace.setAttribute('aria-label','Backspace');
        keys.unshift(shift);keys.push(backspace);
      }
      row.replaceChildren(...keys);
    });
    panel.querySelector('[data-kb-action="symbols"]').textContent = symbolMode ? 'ABC' : '?123';
    panel.querySelector('[data-kb-row="numbers"]').hidden = symbolMode;
    panel.querySelector('[data-kb-row="1"]').hidden = false;
  }
  let viewportFrame = 0;
  function syncKeyboardViewport() {
    if (panel.hidden) return;
    cancelAnimationFrame(viewportFrame);
    viewportFrame = requestAnimationFrame(() => {
      const visual = window.visualViewport;
      const visibleHeight = Math.round(visual?.height || window.innerHeight || document.documentElement.clientHeight);
      const panelHeight = Math.ceil(panel.getBoundingClientRect().height);
      const composerHeight = Math.ceil(composer.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--pvt-keyboard-height', panelHeight + 'px');
      document.documentElement.style.setProperty('--pvt-visual-height', visibleHeight + 'px');
      document.documentElement.style.setProperty('--pvt-composer-height', Math.max(58, composerHeight) + 'px');
      const messages = document.getElementById('chat-messages');
      if (messages) messages.scrollTop = messages.scrollHeight;
    });
  }
  function openKeyboard() {
    panel.hidden = false;
    panel.classList.add('is-open');
    document.body.classList.add('pvt-keyboard-open');
    nav?.classList.add('pvt-kb-nav-hidden');
    lastInput = input;
    input.setAttribute('aria-expanded', 'true');
    syncKeyboardViewport();
    requestAnimationFrame(() => requestAnimationFrame(syncKeyboardViewport));
  }
  function closeKeyboard() {
    panel.classList.remove('is-open');
    panel.hidden = true;
    document.body.classList.remove('pvt-keyboard-open');
    nav?.classList.remove('pvt-kb-nav-hidden');
    document.documentElement.style.removeProperty('--pvt-keyboard-height');
    document.documentElement.style.removeProperty('--pvt-visual-height');
    document.documentElement.style.removeProperty('--pvt-composer-height');
    input.setAttribute('aria-expanded', 'false');
  }
  window.visualViewport?.addEventListener('resize', syncKeyboardViewport);
  window.addEventListener('resize', syncKeyboardViewport);
  function insertText(value) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const next = input.value.slice(0, start) + value + input.value.slice(end);
    if (next.length > Number(input.maxLength || 4000)) return;
    input.value = next;
    const caret = start + value.length;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function backspace() {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (start === end && start > 0) {
      const chars = [...input.value.slice(0, start)];
      const previous = chars.pop() || '';
      input.setRangeText('', start - previous.length, start, 'end');
    } else input.setRangeText('', start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  buildKeys();
  panel.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) event.preventDefault();
  });
  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.kbAction;
    const key = button.dataset.kbKey;
    if (action === 'hide') { closeKeyboard(); return; }
    if (action === 'send') { document.getElementById('chat-send-btn')?.click(); return; }
    if (action === 'emoji') { document.querySelector('.pvt-emoji-toggle')?.click(); return; }
    if (action === 'symbols') { symbolMode = !symbolMode; shifted = false; buildKeys(); return; }
    if (key === 'shift') { shifted = !shifted; buildKeys(); return; }
    if (key === 'backspace') { backspace(); return; }
    if (key === 'enter') { insertText('\n'); return; }
    if (key) insertText(shifted && !symbolMode ? key.toUpperCase() : key);
    if (shifted && !symbolMode && key?.length === 1) { shifted = false; buildKeys(); }
  });
  input.addEventListener('focus', openKeyboard);
  input.addEventListener('click', openKeyboard);
  document.addEventListener('pointerdown', event => {
    if (panel.hidden || panel.contains(event.target) || composer.contains(event.target)) return;
    if (event.target.closest('#pvt-call-overlay')) closeKeyboard();
  });
  document.addEventListener('keydown', event => {
    if (panel.hidden || event.target === input) return;
    if (event.key === 'Escape') closeKeyboard();
  });
  window.pvtCustomKeyboard = { open: openKeyboard, close: closeKeyboard };
})();