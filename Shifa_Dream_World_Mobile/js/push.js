(() => {
  'use strict';
  const SUPABASE_URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client = window.supabase?.createClient
    ? (window.pvtSupabaseClient || (window.pvtSupabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)))
    : null;
  const button = () => document.getElementById('btn-enable-notifications');
  const setLabel = (text) => { if (button()) button().innerHTML = '<i class="fa-solid fa-bell mr-2"></i>' + text; };
  const toUint8 = (value) => {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    return Uint8Array.from(raw, char => char.charCodeAt(0));
  };

  async function enable() {
    if (!client) throw new Error('Supabase abhi load nahi hui.');
    if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('Is browser mein web push available nahi. App ko supported browser mein open karo.');
    }
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData.session?.user;
    if (!user) throw new Error('Pehle Pvt App mein sign in karo.');

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notifications permission allow nahi hui.');

    const registration = await navigator.serviceWorker.ready;
    const { data: keyData, error: keyError } = await client.functions.invoke('push-notify', { method: 'GET' });
    if (keyError) throw new Error('Push server setup abhi complete nahi. VAPID keys configure karni hain.');
    if (!keyData?.publicKey) throw new Error('Push public key available nahi.');

    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const { data: owner } = await client.from('push_subscriptions').select('user_id').eq('endpoint', subscription.endpoint).maybeSingle();
      if (owner?.user_id && owner.user_id !== user.id) {
        await subscription.unsubscribe();
        subscription = null;
      }
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toUint8(keyData.publicKey)
      });
    }
    const json = subscription.toJSON();
    const { error } = await client.from('push_subscriptions').upsert({
      user_id: user.id,
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth
    }, { onConflict: 'endpoint' });
    if (error) throw error;
    setLabel('Notifications enabled');
    return true;
  }

  async function send(type, details = {}) {
    if (!client) return;
    try {
      const { error } = await client.functions.invoke('push-notify', { body: { type, ...details } });
      if (error) console.warn('Push notification:', error.message);
    } catch (error) {
      console.warn('Push notification:', error?.message || error);
    }
  }

  // Foreground push events are forwarded by the service worker so they are not silently dropped.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
      const data = event.data;
      if (data?.type !== 'pvt-push-message') return;
      const body = String(data.payload?.body || 'You have a new update.').slice(0, 180);
      if (typeof window.toast === 'function') window.toast(body);
      else window.dispatchEvent(new CustomEvent('pvt:push-message', { detail: { title: String(data.payload?.title || 'Pvt App').slice(0, 80), body } }));
    });
  }

  function init() {
    button()?.addEventListener('click', async () => {
      const target = button();
      if (target) target.disabled = true;
      try {
        await enable();
        if (typeof window.toast === 'function') window.toast('Push notifications enabled.');
      } catch (error) {
        if (typeof window.toast === 'function') window.toast(error.message || 'Notifications enable nahi huin.');
        else window.alert(error.message || 'Notifications enable nahi huin.');
      } finally {
        if (target) target.disabled = false;
      }
    });
    if ('Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker?.ready.then(async registration => {
        const active = await registration.pushManager.getSubscription();
        if (active) setLabel('Notifications enabled');
      }).catch(() => {});
    }
  }

  window.pvtPush = { enable, send };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
