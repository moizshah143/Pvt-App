(() => {
  'use strict';
  const input = document.getElementById('chat-message-input');
  const composer = input?.closest('.chat-composer');
  if (!input || !composer) return;

  input.readOnly = true;
  input.setAttribute('inputmode', 'none');
  input.setAttribute('aria-haspopup', 'dialog');
  input.setAttribute('aria-controls', 'pvt-custom-keyboard');

  const panel = document.createElement('section');
  panel.id = 'pvt-custom-keyboard';
  panel.className = 'pvt-keyboard';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Pvt App on-screen keyboard');
  panel.innerHTML = `
    <div class="pvt-keyboard-head"><span>Pvt Keyboard</span><button type="button" data-kb-hide aria-label="Hide keyboard">Done <i class="fa-solid fa-chevron-down"></i></button></div>
    <div class="pvt-keyboard-rows">
      <div class="pvt-keyboard-row" data-kb-row="1"></div>
      <div class="pvt-keyboard-row" data-kb-row="2"></div>
      <div class="pvt-keyboard-row" data-kb-row="3"></div>
      <div class="pvt-keyboard-row pvt-keyboard-bottom">
        <button type="button" data-kb-key="shift" class="pvt-key-wide" aria-label="Shift"><i class="fa-solid fa-arrow-up"></i></button>
        <button type="button" data-kb-key=" " class="pvt-key-space" aria-label="Space">English · Space</button>
        <button type="button" data-kb-key="backspace" class="pvt-key-wide" aria-label="Backspace"><i class="fa-solid fa-delete-left"></i></button>
        <button type="button" data-kb-key="enter" class="pvt-key-wide pvt-key-enter" aria-label="New line"><i class="fa-solid fa-turn-down"></i></button>
      </div>
    </div>`;
  composer.insertAdjacentElement('afterend', panel);

  const layouts = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  let shifted = false;
  let lastInput = input;
  function buildKeys() {
    layouts.forEach((letters, index) => {
      const row = panel.querySelector('[data-kb-row="' + (index + 1) + '"]');
      row.replaceChildren();
      [...letters].forEach(letter => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pvt-key';
        button.dataset.kbKey = letter;
        button.textContent = shifted ? letter.toUpperCase() : letter;
        row.append(button);
      });
    });
  }
  function openKeyboard() {
    panel.hidden = false;
    panel.classList.add('is-open');
    document.body.classList.add('pvt-keyboard-open');
    lastInput = input;
    input.setAttribute('aria-expanded', 'true');
  }
  function closeKeyboard() {
    panel.classList.remove('is-open');
    panel.hidden = true;
    document.body.classList.remove('pvt-keyboard-open');
    input.setAttribute('aria-expanded', 'false');
  }
  function insertText(value) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const next = input.value.slice(0, start) + value + input.value.slice(end);
    if (next.length > Number(input.maxLength || 4000)) return;
    input.value = next;
    const caret = start + value.length;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('keyup', { bubbles: true }));
    input.focus({ preventScroll: true });
  }
  function backspace() {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (start === end && start > 0) {
      const previous = [...input.value.slice(0, start)].pop() || '';
      input.setRangeText('', start - previous.length, start, 'end');
    } else input.setRangeText('', start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus({ preventScroll: true });
  }

  buildKeys();
  panel.addEventListener('click', event => {
    const button = event.target.closest('button[data-kb-key],button[data-kb-hide]');
    if (!button) return;
    if (button.hasAttribute('data-kb-hide')) { closeKeyboard(); return; }
    const key = button.dataset.kbKey;
    if (key === 'shift') { shifted = !shifted; buildKeys(); return; }
    if (key === 'backspace') { backspace(); return; }
    if (key === 'enter') { insertText('\n'); return; }
    insertText(shifted ? key.toUpperCase() : key);
    if (shifted && key.length === 1) { shifted = false; buildKeys(); }
  });
  input.addEventListener('focus', openKeyboard);
  input.addEventListener('click', openKeyboard);
  document.addEventListener('pointerdown', event => {
    if (panel.hidden) return;
    if (panel.contains(event.target) || composer.contains(event.target)) return;
    if (event.target.closest('#pvt-call-overlay')) closeKeyboard();
  });
  document.addEventListener('keydown', event => {
    if (panel.hidden || event.target === input) return;
    if (event.key === 'Escape') closeKeyboard();
  });
  window.pvtCustomKeyboard = { open: openKeyboard, close: closeKeyboard };
})();