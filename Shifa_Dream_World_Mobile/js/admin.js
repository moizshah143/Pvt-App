(() => {
  'use strict';
  const URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client = window.pvtSupabaseClient || (window.supabase?.createClient && (window.pvtSupabaseClient = window.supabase.createClient(URL, KEY)));
  if (!client) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const date = value => value ? new Date(value).toLocaleString() : '—';
  let overlay, content, adminButton;
  function mount() {
    if (overlay) return;
    adminButton = document.createElement('button');
    adminButton.type = 'button';
    adminButton.id = 'pvt-admin-open';
    adminButton.className = 'pvt-admin-open';
    adminButton.style.display = 'inline-flex';
    adminButton.innerHTML = '<i class="fa-solid fa-shield-halved"></i><span>Admin</span>';
    adminButton.addEventListener('click', openDashboard);
    document.querySelector('header')?.append(adminButton);
    overlay = document.createElement('section');
    overlay.id = 'pvt-admin-overlay';
    overlay.className = 'pvt-admin-overlay hidden';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-labelledby','pvt-admin-title');
    overlay.innerHTML = '<div class="pvt-admin-shell"><div class="pvt-admin-top"><div><p class="pvt-admin-kicker">PVT APP · CONTROL CENTER</p><h2 id="pvt-admin-title">Admin Dashboard</h2><p class="pvt-admin-subtitle">Reports, feedback and account requests</p></div><button type="button" id="pvt-admin-close" aria-label="Close admin dashboard"><i class="fa-solid fa-xmark"></i></button></div><div id="pvt-admin-content" aria-live="polite"><p class="pvt-admin-loading">Loading secure admin data…</p></div></div>';
    document.body.append(overlay);
    content = overlay.querySelector('#pvt-admin-content');
    overlay.querySelector('#pvt-admin-close').addEventListener('click', closeDashboard);
    overlay.addEventListener('click', event => { if (event.target === overlay) closeDashboard(); });
    content.addEventListener('click', handleAction);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !overlay.classList.contains('hidden')) closeDashboard(); });
  }
  async function checkAdmin(session) {
    if (!session?.user) { adminButton?.remove(); adminButton = null; return; }
    const { data, error } = await client.rpc('pvt_admin_dashboard_data');
    if (!error && data && typeof data === 'object') {
      mount();
      return true;
    }
    adminButton?.remove(); adminButton = null;
    return false;
  }
  async function openDashboard() {
    overlay?.classList.remove('hidden');
    content.innerHTML = '<p class="pvt-admin-loading">Loading secure admin data…</p>';
    await refresh();
  }
  function closeDashboard() { overlay?.classList.add('hidden'); }
  async function refresh() {
    const { data, error } = await client.rpc('pvt_admin_dashboard_data');
    if (error) {
      content.innerHTML = '<div class="pvt-admin-error">Admin access could not be verified. Please sign in again.</div>';
      return;
    }
    render(data || {});
  }
  function section(title, kind, rows) {
    const descriptions = {report:'User safety reports',feedback:'Suggestions and bug reports',deletion:'Account deletion requests'};
    let body = '';
    if (!rows.length) body = '<p class="pvt-admin-empty">Nothing in this queue yet.</p>';
    for (const row of rows) {
      const id = kind === 'deletion' ? row.user_id : row.id;
      const status = row.status || 'pending';
      const heading = kind === 'report' ? (row.category || 'Report') : kind === 'feedback' ? (row.subject || row.category || 'Feedback') : 'Account deletion request';
      const detail = kind === 'report' ? row.details : kind === 'feedback' ? row.message : 'User requested account deletion. Review identity and policy before any manual action.';
      const meta = kind === 'report' ? 'Reporter: ' + row.reporter_id + ' · Reported: ' + row.reported_user_id : kind === 'feedback' ? 'User: ' + row.user_id : 'User: ' + row.user_id;
      const actions = kind === 'deletion'
        ? (status === 'pending' ? '<button data-kind="deletion" data-id="'+esc(id)+'" data-status="processing">Mark processing</button>' : '')
        : (kind === 'report'
          ? '<button data-kind="report" data-id="'+esc(id)+'" data-status="reviewing">Review</button><button data-kind="report" data-id="'+esc(id)+'" data-status="resolved">Resolve</button><button data-kind="report" data-id="'+esc(id)+'" data-status="dismissed">Dismiss</button>'
          : '<button data-kind="feedback" data-id="'+esc(id)+'" data-status="reviewing">Review</button><button data-kind="feedback" data-id="'+esc(id)+'" data-status="resolved">Resolve</button><button data-kind="feedback" data-id="'+esc(id)+'" data-status="closed">Close</button>');
      body += '<article class="pvt-admin-item"><div class="pvt-admin-item-head"><strong>'+esc(heading)+'</strong><span class="pvt-admin-status">'+esc(status)+'</span></div><p>'+esc(detail || 'No additional details provided.')+'</p><small>'+esc(meta)+' · '+esc(date(row.created_at || row.requested_at))+'</small><div class="pvt-admin-actions">'+actions+'</div></article>';
    }
    return '<section class="pvt-admin-section"><div class="pvt-admin-section-head"><div><h3>'+esc(title)+'</h3><p>'+esc(descriptions[kind])+'</p></div><span>'+rows.length+'</span></div>'+body+'</section>';
  }
  function render(data) {
    const reports = Array.isArray(data.reports) ? data.reports : [];
    const feedback = Array.isArray(data.feedback) ? data.feedback : [];
    const deletions = Array.isArray(data.deletions) ? data.deletions : [];
    const pending = [...reports,...feedback,...deletions].filter(item => ['open','received','pending'].includes(item.status)).length;
    content.innerHTML = '<div class="pvt-admin-stats"><div><strong>'+reports.length+'</strong><span>Reports</span></div><div><strong>'+feedback.length+'</strong><span>Feedback</span></div><div><strong>'+deletions.length+'</strong><span>Deletion requests</span></div><div><strong>'+pending+'</strong><span>Pending</span></div></div><div class="pvt-admin-note"><i class="fa-solid fa-lock"></i> Admin actions are checked by the database. Deletion requests are only marked for processing here; accounts are never deleted automatically.</div>'+section('Safety reports','report',reports)+section('User feedback','feedback',feedback)+section('Account requests','deletion',deletions);
  }
  async function handleAction(event) {
    const button = event.target.closest('button[data-kind]');
    if (!button) return;
    button.disabled = true;
    const { error } = await client.rpc('pvt_admin_update_queue', {p_kind:button.dataset.kind,p_id:button.dataset.id,p_status:button.dataset.status});
    if (error) {
      button.disabled = false;
      window.alert('Action failed: ' + error.message);
      return;
    }
    await refresh();
  }
  client.auth.onAuthStateChange((_event, session) => { window.setTimeout(() => checkAdmin(session), 0); });
  client.auth.getSession().then(({data}) => checkAdmin(data.session));
})();