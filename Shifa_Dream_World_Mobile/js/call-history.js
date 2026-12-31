(() => {
  'use strict';
  const URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client = window.pvtSupabaseClient || (window.supabase?.createClient
    ? (window.pvtSupabaseClient = window.supabase.createClient(URL, KEY)) : null);
  const $ = id => document.getElementById(id);
  const list = $('call-history-list');
  const status = $('call-history-status');
  if (!list || !client) return;

  const safeText = (value, fallback='') => String(value || fallback);
  const formatTime = value => {
    if (!value) return 'Time unavailable';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
  };
  const formatDuration = seconds => {
    const n = Math.max(0, Number(seconds) || 0);
    return n < 60 ? n + ' sec' : Math.floor(n/60) + ':' + String(n%60).padStart(2,'0');
  };
  function renderEmpty(message) {
    list.replaceChildren();
    const p = document.createElement('p');
    p.className = 'social-empty';
    p.textContent = message;
    list.append(p);
  }
  async function load() {
    status.textContent = 'Loading recent calls…';
    const {data:sessionData,error:sessionError} = await client.auth.getSession();
    if (sessionError) { status.textContent = 'Could not check your sign-in.'; renderEmpty('Please try again.'); return; }
    const user = sessionData.session?.user;
    if (!user) { status.textContent = 'Sign in to load your call history.'; renderEmpty('Your recent calls will appear here.'); return; }

    const {data:rows,error} = await client.from('chat_call_logs')
      .select('id,room_id,caller_id,callee_id,call_type,status,started_at,ended_at,duration_seconds')
      .or('caller_id.eq.'+user.id+',callee_id.eq.'+user.id)
      .order('created_at',{ascending:false}).limit(50);
    if (error) {
      console.warn('Call history:',error.message);
      status.textContent = 'Call history setup is awaiting its database migration.';
      renderEmpty('Recent calls will appear after the call-history database update is applied.');
      return;
    }
    if (!rows?.length) { status.textContent = 'No recent calls yet.'; renderEmpty('Your audio and video calls will appear here.'); return; }

    const peerIds = [...new Set(rows.map(row => row.caller_id===user.id ? row.callee_id : row.caller_id))];
    const {data:profiles} = await client.from('profiles').select('user_id,display_name,username').in('user_id',peerIds);
    const profileMap = new Map((profiles||[]).map(profile => [profile.user_id,profile]));
    list.replaceChildren();
    for (const row of rows) {
      const peerId = row.caller_id===user.id ? row.callee_id : row.caller_id;
      const profile = profileMap.get(peerId);
      const name = profile?.display_name || profile?.username || 'Private contact';
      const outgoing = row.caller_id===user.id;
      const missed = ['missed','declined','failed'].includes(row.status);
      const item = document.createElement('article');
      item.className = 'social-list-item call-history-item';
      const icon = document.createElement('span');
      icon.className = 'social-avatar-mark';
      icon.innerHTML = row.call_type==='video' ? '<i class="fa-solid fa-video"></i>' : '<i class="fa-solid fa-phone"></i>';
      const details = document.createElement('div');
      details.className = 'min-w-0 flex-1';
      const title = document.createElement('strong');
      title.className = 'block truncate';
      title.textContent = name;
      const meta = document.createElement('p');
      meta.className = 'text-xs social-muted';
      meta.textContent = (outgoing ? 'Outgoing' : 'Incoming')+' · '+(row.call_type==='video'?'Video':'Audio')+' · '+formatTime(row.started_at);
      const result = document.createElement('p');
      result.className = 'text-xs '+(missed?'call-history-missed':'social-muted');
      result.textContent = row.status.charAt(0).toUpperCase()+row.status.slice(1)+' · '+formatDuration(row.duration_seconds);
      details.append(title,meta,result);
      item.append(icon,details);
      list.append(item);
    }
    status.textContent = rows.length+' recent call'+(rows.length===1?'':'s');
  }

  $('call-history-refresh')?.addEventListener('click',load);
  document.querySelectorAll('.bnav-btn[data-tab="calls"]').forEach(button=>button.addEventListener('click',load));
  window.addEventListener('focus',()=>{if(!document.hidden)load().catch(error=>console.warn('Call history refresh:',error));});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load().catch(error=>console.warn('Call history refresh:',error));});
  client.auth.onAuthStateChange(()=>{load().catch(error=>{status.textContent='Could not load call history.';console.warn(error);});});
  load().catch(error=>{status.textContent='Could not load call history.';console.warn(error);});
})();
