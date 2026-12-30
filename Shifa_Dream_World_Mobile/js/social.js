(() => {
  'use strict';
  const URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const $ = id => document.getElementById(id);
  const client = window.supabase?.createClient ? (window.pvtSupabaseClient || (window.pvtSupabaseClient = window.supabase.createClient(URL, KEY, { auth: { storage: window.localStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }))) : null;
  let user = null;
  let profile = null;
  let searchTimer = null;
  let socialFriendRows = [];
  const socialPresenceChannels = new Map();
  const socialPresenceOnline = new Set();
  function stopSocialPresence(){for(const channel of socialPresenceChannels.values())client?.removeChannel(channel);socialPresenceChannels.clear();socialPresenceOnline.clear();}
  function lastSeenLabel(value){if(!value)return 'Offline';const date=new Date(value);if(Number.isNaN(date.getTime()))return 'Offline';const age=Date.now()-date.getTime();if(age<60000)return 'Active recently';if(age<3600000)return 'Last active '+Math.max(1,Math.floor(age/60000))+'m ago';if(age<86400000)return 'Last active '+Math.floor(age/3600000)+'h ago';return 'Last active '+new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(date);}
  function renderFriends(){
    const out=$('social-friends-list');if(!out)return;
    if(!socialFriendRows.length){out.innerHTML='<p class="social-empty">Abhi friends list empty hai.</p>';return;}
    out.innerHTML=socialFriendRows.map(p=>{
      const online=socialPresenceOnline.has(p.user_id)&&p.onlineAllowed;
      const status=online?'Active now':p.lastSeenAllowed?lastSeenLabel(p.last_seen_at):'Activity hidden';
      return '<article class="social-user-row social-friend-row"><div class="social-friend-avatar-wrap"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><span class="social-presence-dot '+(online?'is-online':'is-offline')+'" aria-label="'+(online?'Online':'Offline')+'"></span></div><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username||'unknown')+'</span><small class="social-friend-status '+(online?'is-online':'')+'">'+safe(status)+'</small></div><button class="social-action" data-chat-friend="'+safe(p.user_id)+'" data-chat-name="'+safe(p.display_name||p.username||'Friend')+'"><i class="fa-solid fa-message"></i> Chat</button><button class="social-action secondary" data-remove="'+safe(p.user_id)+'">Remove</button><button type="button" class="social-action secondary" data-report-user="'+safe(p.user_id)+'">Report</button><button type="button" class="social-action danger" data-block-user="'+safe(p.user_id)+'">Block</button></article>';
    }).join('');
  }
  function subscribeFriendPresence(){
    stopSocialPresence();
    socialFriendRows.filter(p=>p.onlineAllowed).slice(0,20).forEach(person=>{
      const channel=client.channel('pvt-presence:'+person.user_id,{config:{private:true,presence:{key:user.id}}});
      const sync=()=>{const online=Object.keys(channel.presenceState()).length>0;if(online)socialPresenceOnline.add(person.user_id);else socialPresenceOnline.delete(person.user_id);renderFriends();};
      channel.on('presence',{event:'sync'},sync).on('presence',{event:'join'},()=>{socialPresenceOnline.add(person.user_id);renderFriends();}).on('presence',{event:'leave'},()=>{socialPresenceOnline.delete(person.user_id);renderFriends();}).subscribe(status=>{if(status==='SUBSCRIBED')sync();});
      socialPresenceChannels.set(person.user_id,channel);
    });
  }
  const fallbackAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g"><stop stop-color="#f4a5c3"/><stop offset="1" stop-color="#b49be8"/></linearGradient></defs><rect width="80" height="80" rx="24" fill="url(#g)"/><circle cx="40" cy="30" r="13" fill="#fff" opacity=".9"/><path d="M15 75c2-17 12-25 25-25s23 8 25 25" fill="#fff" opacity=".9"/></svg>');
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function notice(message, error=false) {
    const el=$('social-notice'); if(!el) return;
    el.textContent=message; el.classList.toggle('error',error); el.classList.remove('hidden');
    clearTimeout(notice.timer); notice.timer=setTimeout(()=>el.classList.add('hidden'),4500);
  }
  function showAuth(){$('social-auth')?.classList.remove('hidden');$('social-workspace')?.classList.add('hidden');$('social-profile-card')?.classList.add('hidden');$('social-profile-auth')?.classList.remove('hidden');const badge=$('social-activity-badge');if(badge){badge.textContent='0';badge.classList.add('hidden');}}
  function showWorkspace(){$('social-auth')?.classList.add('hidden');$('social-workspace')?.classList.remove('hidden');$('social-profile-card')?.classList.remove('hidden');$('social-profile-auth')?.classList.add('hidden');}
  async function refreshActivityBadge(){
    if(!user)return;
    const {count,error}=await client.from('social_notifications').select('id',{count:'exact',head:true}).is('read_at',null);
    const badge=$('social-activity-badge');if(!badge||error)return;
    badge.textContent=String(count||0);badge.classList.toggle('hidden',!count);
  }
  async function loadActivity(){
    const out=$('social-activity-list');if(!out||!user)return;
    out.innerHTML='<p class="social-empty">Loading activity…</p>';
    const {data,error}=await client.rpc('list_social_notifications');
    if(error){out.innerHTML='<p class="social-empty">Activity load nahi hui. Dobara try karo.</p>';return;}
    const labels={follow:'started following you',follow_request:'requested to follow you',follow_accepted:'accepted your follow request',friend_request:'sent you a friend request',dm_request:'sent you a message request',story_reaction:'reacted to your story'};
    if(!data?.length){out.innerHTML='<p class="social-empty">No activity yet.</p>';return;}
    out.innerHTML=data.map(n=>'<article class="social-user-row"><img src="'+safe(n.actor_avatar_url||fallbackAvatar)+'" alt=""><div class="social-user-meta"><strong>'+safe(n.actor_display_name||'Pvt App member')+'</strong><span>@'+safe(n.actor_username||'member')+' '+safe(labels[n.kind]||'interacted with you')+'</span><small>'+safe(new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(n.created_at)))+'</small></div>'+(n.actor_username?'<button type="button" class="social-action secondary" data-open-profile="'+safe(n.actor_username)+'">View</button>':'')+(!n.read_at?'<span class="social-presence-dot is-online" aria-label="Unread"></span>':'')+'</article>').join('');
    await client.rpc('mark_social_notifications_read');
    await refreshActivityBadge();
  }
  function showView(name){
    ['search','requests','friends','activity'].forEach(v=>$('social-view-'+v)?.classList.toggle('hidden',v!==name));
    document.querySelectorAll('[data-social-view]').forEach(b=>b.classList.toggle('active',b.dataset.socialView===name));
    if(name==='requests'){loadRequests();loadFollowRequests();loadDMRequests();}
    if(name==='friends') loadFriends();
    if(name==='activity') loadActivity();
  }
  async function loadDMRequests(){
    const out=$('social-dm-request-list');if(!out||!user)return;
    const {data,error}=await client.rpc('list_chat_message_requests');
    if(error){out.innerHTML='<p class="social-empty">Message requests load nahi huin.</p>';return;}
    if(!data?.length){out.innerHTML='<p class="social-empty">No pending message requests.</p>';return;}
    out.innerHTML=data.map(r=>'<article class="social-user-row"><img src="'+safe(r.avatar_url||fallbackAvatar)+'" alt=""><div class="social-user-meta"><strong>'+safe(r.display_name||'Pvt App member')+'</strong><span>@'+safe(r.username||'member')+'</span><small>'+safe(r.initial_message)+'</small></div><button type="button" class="social-action" data-review-dm-request="'+safe(r.request_id)+'" data-accept-dm="true">Accept</button><button type="button" class="social-action danger" data-review-dm-request="'+safe(r.request_id)+'" data-accept-dm="false">Decline</button></article>').join('');
  }
  async function reviewDMRequest(id,accept){
    const {data,error}=await client.rpc('review_chat_message_request',{p_request_id:id,p_accept:accept});
    if(error){notice(error.message||'Message request update nahi hui.',true);return;}
    notice(accept?'Message request accepted. Chat open ho rahi hai.':'Message request declined.');
    await loadDMRequests();
    if(accept&&data)window.dispatchEvent(new CustomEvent('pvt:open-room',{detail:{roomId:data}}));
  }
  async function sendDMRequest(id){
    const message=(prompt('Send a short message request (up to 500 characters):')||'').trim();if(!message)return;
    const {data,error}=await client.rpc('send_chat_message_request',{p_recipient_id:id,p_message:message});
    if(error){notice(error.message||'Message request send nahi hui.',true);return;}
    window.pvtPush?.send('dm_request',{request_id:data});
    notice('Message request sent.');
  }
  async function loadProfile(){
    const {data,error}=await client.from('profiles').select('user_id,display_name,username,bio,avatar_url,is_private').eq('user_id',user.id).single();
    if(error) throw error; profile=data;
    const form=$('social-profile-form');
    form.elements.display_name.value=profile.display_name||'';
    form.elements.username.value=profile.username||'';
    form.elements.bio.value=profile.bio||'';
    form.elements.is_private.checked=profile.is_private!==false;
    $('social-avatar-preview').src=profile.avatar_url||fallbackAvatar;
    $('social-display-name').textContent=profile.display_name||'Your profile';
    if($('social-username-label'))$('social-username-label').textContent='@'+(profile.username||'username');
    if($('social-profile-handle'))$('social-profile-handle').textContent='@'+(profile.username||'username');
    if($('social-profile-bio'))$('social-profile-bio').textContent=profile.bio||'Add a little about yourself.';
    const [{count},{count:followerCount,error:followerError},{count:followingCount,error:followingError}]=await Promise.all([
      client.from('friendships').select('*',{count:'exact',head:true}).or('user_low.eq.'+user.id+',user_high.eq.'+user.id),
      client.from('social_follows').select('*',{count:'exact',head:true}).eq('following_id',user.id),
      client.from('social_follows').select('*',{count:'exact',head:true}).eq('follower_id',user.id)
    ]);
    $('social-friends-count').textContent=(count||0)+' friends';
    if($('social-followers-count'))$('social-followers-count').textContent=followerError?'—':String(followerCount||0);
    if($('social-following-count'))$('social-following-count').textContent=followingError?'—':String(followingCount||0);
    const privacy=$('social-profile-card')?.querySelector('.pvt-profile-private');
    if(privacy){privacy.innerHTML=profile.is_private?'<i class="fa-solid fa-lock"></i> Private':'<i class="fa-solid fa-earth-americas"></i> Public';}
  }
  async function saveProfile(event){
    event.preventDefault(); const form=event.currentTarget;
    const display_name=form.elements.display_name.value.trim();
    const username=form.elements.username.value.trim().toLowerCase();
    const bio=form.elements.bio.value.trim();
    if(!/^[a-z0-9_]{3,64}$/.test(username)){notice('Username 3–64 characters ka ho: letters, numbers ya underscore.',true);return;}
    if(!display_name){notice('Display name likho.',true);return;}
    const button=form.querySelector('button[type=submit]');button.disabled=true;
    try{
      let avatar_url=profile.avatar_url||null;
      const file=$('social-avatar-file').files?.[0];
      if(file){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024) throw new Error('Profile photo JPG, PNG ya WEBP ho aur 2 MB se chhoti ho.');
        const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type];
        const path=user.id+'/'+crypto.randomUUID()+'.'+ext;
        const {error:uploadError}=await client.storage.from('social-avatars').upload(path,file,{contentType:file.type,upsert:false});
        if(uploadError) throw uploadError;
        avatar_url=client.storage.from('social-avatars').getPublicUrl(path).data.publicUrl;
      }
      const {error}=await client.from('profiles').update({display_name,username,bio,avatar_url,is_private:form.elements.is_private.checked,updated_at:new Date().toISOString()}).eq('user_id',user.id);
      if(error) throw error;
      $('social-avatar-file').value=''; await loadProfile(); $('social-profile-editor')?.classList.add('hidden'); notice('Profile save ho gayi!');
    }catch(error){notice(error.code==='23505'?'Yeh username pehle se kisi aur ka hai. Koi doosra choose karo.':error.message||'Profile save nahi ho saki.',true);}
    finally{button.disabled=false;}
  }
  async function searchUsers(){
    const term=$('social-search-input').value.trim().replace(/[,%()]/g,'');
    const out=$('social-search-results');
    if(term.length<2){out.innerHTML='<p class="social-empty">Kam az kam 2 characters likho.</p>';return;}
    out.innerHTML='<p class="social-empty">Searching…</p>';
    try{
      const pattern='%'+term+'%';
      const {data: peopleData,error: searchError}=await client.rpc('search_social_profiles',{p_query:term});
      if(searchError) throw searchError;
      const people=peopleData||[];
      if(!people.length){out.innerHTML='<p class="social-empty">Koi user nahi mila. Username dobara check karo.</p>';return;}
      const ids=people.map(p=>p.user_id);
      const [requests,friends,privacyResult,followResult,followRequestResult]=await Promise.all([
        client.from('friend_requests').select('id,sender_id,receiver_id,status').eq('status','pending').or('sender_id.in.('+ids.join(',')+'),receiver_id.in.('+ids.join(',')+')'),
        client.from('friendships').select('user_low,user_high').or('user_low.in.('+ids.join(',')+'),user_high.in.('+ids.join(',')+')'),
        client.from('profiles').select('user_id,is_private').in('user_id',ids),
        client.from('social_follows').select('follower_id,following_id').eq('follower_id',user.id).in('following_id',ids),
        client.from('social_follow_requests').select('id,requester_id,target_id,status').or('requester_id.eq.'+user.id+',target_id.eq.'+user.id).eq('status','pending')
      ]);
      const privacyMap=new Map((privacyResult.data||[]).map(row=>[row.user_id,row.is_private]));
      const followed=new Set((followResult.data||[]).map(row=>row.following_id));
      const markup=people.map(p=>{
        const req=(requests.data||[]).find(r=>(r.sender_id===user.id&&r.receiver_id===p.user_id)||(r.receiver_id===user.id&&r.sender_id===p.user_id));
        const friend=(friends.data||[]).some(f=>(f.user_low===user.id&&f.user_high===p.user_id)||(f.user_high===user.id&&f.user_low===p.user_id));
        const isPublic=privacyMap.get(p.user_id)===false;
        const incoming=(followRequestResult.data||[]).find(r=>r.target_id===user.id&&r.requester_id===p.user_id);
        const outgoing=(followRequestResult.data||[]).find(r=>r.requester_id===user.id&&r.target_id===p.user_id);
        const action=friend?'<span class="social-action secondary">Friends ✓</span>':followed.has(p.user_id)?'<button class="social-action secondary" data-unfollow="'+safe(p.user_id)+'">Following</button>':req?.status==='pending'?(req.sender_id===user.id?'<span class="social-action secondary">Friend request sent</span>':'<button class="social-action" data-accept="'+safe(req.id)+'">Accept friend</button>'):isPublic?'<button class="social-action" data-follow="'+safe(p.user_id)+'">Follow</button>':outgoing?'<span class="social-action secondary">Follow requested</span>':incoming?'<button class="social-action" data-review-follow-request="'+safe(incoming.id)+'" data-accept-follow="true">Accept follow</button>':'<button class="social-action" data-follow-request="'+safe(p.user_id)+'">Request to follow</button>';
        return '<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username)+'</span></div><button type="button" class="social-action secondary" data-open-profile="'+safe(p.username)+'">View profile</button>'+action+'<button type="button" class="social-action secondary" data-report-user="'+safe(p.user_id)+'">Report</button><button type="button" class="social-action danger" data-block-user="'+safe(p.user_id)+'">Block</button></article>';
      }).join('');
      out.innerHTML=markup;
    }catch(error){out.innerHTML='<p class="social-empty">Search error: '+safe(error.message)+'</p>';}
  }
  async function requestFollow(id){
    try{const {error}=await client.rpc('request_social_follow',{p_target_id:id});if(error)throw error;notice('Follow request sent.');if(($('social-search-input')?.value.trim().length||0)>=2)await searchUsers();await loadFollowRequests();}
    catch(error){notice(error.message||'Follow request send nahi hui.',true);}
  }
  async function loadFollowRequests(){
    const out=$('social-follow-request-list');if(!out||!user)return;
    const {data,error}=await client.rpc('list_social_follow_requests');
    if(error){out.innerHTML='<p class="social-empty">Follow requests load nahi huin.</p>';return;}
    if(!data?.length){out.innerHTML='<p class="social-empty">No pending follow requests.</p>';return;}
    out.innerHTML=data.map(r=>'<article class="social-user-row"><img src="'+safe(r.avatar_url||fallbackAvatar)+'" alt=""><div class="social-user-meta"><strong>'+safe(r.display_name||'Pvt App member')+'</strong><span>@'+safe(r.username||'member')+'</span></div><button class="social-action" data-review-follow-request="'+safe(r.request_id)+'" data-accept-follow="true">Accept</button><button class="social-action danger" data-review-follow-request="'+safe(r.request_id)+'" data-accept-follow="false">Decline</button></article>').join('');
  }
  async function reviewFollowRequest(id,accept){
    const {error}=await client.rpc('review_social_follow_request',{p_request_id:id,p_accept:accept});
    if(error){notice(error.message||'Follow request update nahi hui.',true);return;}
    notice(accept?'Follow request accepted.':'Follow request declined.');await loadFollowRequests();await loadProfile();
  }
  async function openPublicProfile(username,updateUrl=true){
    if(!user){notice('Profile dekhne ke liye sign in karo.');return;}
    const modalId='social-public-profile-modal';let modal=$(modalId);
    if(!modal){modal=document.createElement('section');modal.id=modalId;modal.className='social-panel';modal.style.cssText='position:fixed;inset:12px;z-index:10050;overflow:auto;max-width:680px;margin:auto;max-height:calc(100dvh - 24px);box-shadow:0 24px 80px #0009';document.body.appendChild(modal);}
    modal.innerHTML='<div class="flex items-center justify-between gap-3"><strong>Profile</strong><button type="button" id="social-public-profile-close" class="social-action secondary">Close</button></div><div class="social-empty">Loading profile…</div>';
    modal.classList.remove('hidden');if(updateUrl){const url=new URL(location.href);url.searchParams.set('profile',username);history.pushState({pvtProfile:username},'',url);}
    $('social-public-profile-close')?.addEventListener('click',closePublicProfile,{once:true});
    try{
      const {data,error}=await client.rpc('get_social_profile_preview',{p_username:username});if(error)throw error;
      const p=Array.isArray(data)?data[0]:data;if(!p)throw new Error('Profile nahi mila.');
      const countsResult=await client.rpc('get_social_profile_counts',{p_user_id:p.user_id});
      const counts=Array.isArray(countsResult.data)?countsResult.data[0]:countsResult.data;
      const own=p.user_id===user.id,connected=!p.is_private||own;
      const [requestState,friendResult,dmRequestState,directRoomResult]=await Promise.all([
        !connected?client.from('social_follow_requests').select('id,status').eq('requester_id',user.id).eq('target_id',p.user_id).eq('status','pending').maybeSingle():Promise.resolve({data:null}),
        own?Promise.resolve({data:[]}):client.from('friendships').select('user_low,user_high').or('user_low.eq.'+user.id+',user_high.eq.'+user.id),
        own?Promise.resolve({data:null}):client.from('chat_message_requests').select('id,status').eq('sender_id',user.id).eq('recipient_id',p.user_id).eq('status','pending').maybeSingle(),
        own?Promise.resolve({data:null}):client.from('chat_rooms').select('id').eq('room_type','direct').eq('direct_user_low',user.id<p.user_id?user.id:p.user_id).eq('direct_user_high',user.id<p.user_id?p.user_id:user.id).maybeSingle()
      ]);
      const isFriend=(friendResult.data||[]).some(f=>(f.user_low===user.id&&f.user_high===p.user_id)||(f.user_high===user.id&&f.user_low===p.user_id));
      const existingRoomId=directRoomResult.data?.id||null;
      const avatar=connected?(p.avatar_url||fallbackAvatar):fallbackAvatar;
      modal.innerHTML='<div class="flex items-center justify-between gap-3"><strong>Profile</strong><button type="button" id="social-public-profile-close" class="social-action secondary">Close</button></div><div class="flex items-center gap-4 py-5"><img src="'+safe(avatar)+'" alt="" style="width:76px;height:76px;border-radius:50%;object-fit:cover"><div><h3 class="text-xl font-bold">'+safe(connected?(p.display_name||p.username):'Private account')+'</h3><p class="social-muted">@'+safe(p.username)+'</p><p class="social-muted">'+(connected?safe(p.bio||''): 'Follow to see profile details.')+'</p></div></div><div class="flex gap-5 py-3"><span><strong>'+ (connected?(counts?.follower_count??0):'—')+'</strong> Followers</span><span><strong>'+(connected?(counts?.following_count??0):'—')+'</strong> Following</span></div>'+(own?'<button type="button" class="social-primary" id="social-public-own-profile">Open my profile</button>':(p.is_private?(requestState.data?'<span class="social-action secondary">Follow request pending</span>':'<button type="button" class="social-primary" id="social-public-follow-request">Request to follow</button>'):'<button type="button" class="social-primary" id="social-public-follow">Follow</button>')+(isFriend||existingRoomId?'<button type="button" class="social-action secondary" id="social-public-message">Message</button>':dmRequestState.data?'<span class="social-action secondary">Message request pending</span>':'<button type="button" class="social-action secondary" id="social-public-message-request"><i class="fa-solid fa-message"></i> Message</button>'))+(connected?'<div class="pvt-profile-grid mt-4">'+(media||'<p class="social-empty">No posts yet.</p>')+'</div>':'');
      $('social-public-profile-close')?.addEventListener('click',closePublicProfile,{once:true});
      $('social-public-follow-request')?.addEventListener('click',async()=>{await requestFollow(p.user_id);await openPublicProfile(username,false);});
      $('social-public-follow')?.addEventListener('click',async()=>{await followUser(p.user_id);await openPublicProfile(username,false);});
      $('social-public-own-profile')?.addEventListener('click',()=>{closePublicProfile();window.switchTab?.('profile');});
      $('social-public-message')?.addEventListener('click',()=>{if(existingRoomId)window.dispatchEvent(new CustomEvent('pvt:open-room',{detail:{roomId:existingRoomId}}));else window.dispatchEvent(new CustomEvent('pvt:open-friend-chat',{detail:{userId:p.user_id,name:p.display_name||p.username}}));});
      $('social-public-message-request')?.addEventListener('click',async()=>{await sendDMRequest(p.user_id);await openPublicProfile(username,false);});
    }catch(error){modal.innerHTML='<div class="flex justify-between"><strong>Profile</strong><button id="social-public-profile-close" class="social-action secondary">Close</button></div><p class="social-empty">'+safe(error.message||'Profile load nahi ho saka.')+'</p>';$('social-public-profile-close')?.addEventListener('click',closePublicProfile,{once:true});}
  }
  function closePublicProfile(){const modal=$('social-public-profile-modal');modal?.classList.add('hidden');const url=new URL(location.href);url.searchParams.delete('profile');history.replaceState({},'',url);}
  async function loadFollowList(type){
    if(!user)return;
    const modal=$('social-follow-list-modal'),out=$('social-follow-list'),heading=$('social-follow-list-title');
    if(!modal||!out)return;
    const following=type==='following';
    modal.dataset.followListType=following?'following':'followers';
    heading.textContent=following?'Following':'Followers';
    out.innerHTML='<p class="pvt-feed-loading">Loading…</p>';
    modal.classList.remove('hidden');
    try{
      const {data:rows,error}=await client.rpc('list_my_social_follow_list',{p_type:following?'following':'followers'});
      if(error)throw error;
      if(!rows?.length){out.innerHTML='<p class="social-empty">No '+(following?'following':'followers')+' yet.</p>';return;}
      out.innerHTML=rows.map(person=>'<article class="social-user-row"><img src="'+safe(person.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async"><div class="social-user-meta"><strong>'+safe(person.display_name||'Pvt App member')+'</strong><span>@'+safe(person.username||'member')+(person.is_private?' · Private':'')+'</span></div><button type="button" class="social-action" data-follow-list-message="'+safe(person.user_id)+'" data-follow-list-name="'+safe(person.display_name||person.username||'Friend')+'">Message</button>'+(following?'<button type="button" class="social-action secondary" data-follow-list-unfollow="'+safe(person.user_id)+'">Unfollow</button>':'')+'</article>').join('');
    }catch(error){out.innerHTML='<p class="social-empty">List load nahi ho saki: '+safe(error.message||'Please try again.')+'</p>';}
  }
  async function openFollowListMessage(id,name){
    const low=user.id<id?user.id:id,high=user.id<id?id:user.id;
    const [friendResult,roomResult,requestResult]=await Promise.all([
      client.from('friendships').select('user_low,user_high').or('user_low.eq.'+user.id+',user_high.eq.'+user.id),
      client.from('chat_rooms').select('id').eq('room_type','direct').eq('direct_user_low',low).eq('direct_user_high',high).maybeSingle(),
      client.from('chat_message_requests').select('id').eq('sender_id',user.id).eq('recipient_id',id).eq('status','pending').maybeSingle()
    ]);
    if(friendResult.error||roomResult.error||requestResult.error){notice(friendResult.error?.message||roomResult.error?.message||requestResult.error?.message||'Connection check nahi ho saka.',true);return;}
    const isFriend=(friendResult.data||[]).some(row=>(row.user_low===user.id&&row.user_high===id)||(row.user_high===user.id&&row.user_low===id));
    if(roomResult.data?.id){
      $('social-follow-list-modal')?.classList.add('hidden');
      window.dispatchEvent(new CustomEvent('pvt:open-room',{detail:{roomId:roomResult.data.id}}));
      return;
    }
    if(isFriend){
      $('social-follow-list-modal')?.classList.add('hidden');
      window.dispatchEvent(new CustomEvent('pvt:open-friend-chat',{detail:{userId:id,name:name||'Friend'}}));
      return;
    }
    if(requestResult.data){notice('Message request pehle se pending hai.');return;}
    await sendDMRequest(id);
    await loadFollowList($('social-follow-list-modal')?.dataset.followListType||'following');
  }
  async function followUser(id){try{const {error}=await client.from('social_follows').insert({follower_id:user.id,following_id:id});if(error)throw error;notice('Following!');await searchUsers();await loadProfile();}catch(error){notice(error.message||'Follow nahi ho saka.',true);}}
  async function unfollowUser(id){if(!confirm('Unfollow this account?'))return;try{const {error}=await client.from('social_follows').delete().eq('follower_id',user.id).eq('following_id',id);if(error)throw error;notice('Unfollowed.');await searchUsers();await loadProfile();}catch(error){notice(error.message||'Unfollow nahi ho saka.',true);}}
  async function sendRequest(username){
    try{const {error}=await client.rpc('send_friend_request',{p_username:username});if(error)throw error;window.pvtPush?.send('friend_request',{recipient_username:username});notice('Friend request send ho gayi.');await searchUsers();}
    catch(error){notice(error.message||'Request send nahi hui.',true);}
  }
  async function acceptRequest(id){
    try{const {error}=await client.from('friend_requests').update({status:'accepted',updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;notice('Request accept ho gayi. Ab aap friends hain!');await loadRequests();await loadProfile();}
    catch(error){notice(error.message,true);}
  }
  async function rejectRequest(id){
    try{const {error}=await client.from('friend_requests').update({status:'rejected',updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;notice('Request reject kar di gayi.');await loadRequests();}
    catch(error){notice(error.message,true);}
  }
  async function loadRequests(){
    const out=$('social-request-list');
    try{
      const {data,error}=await client.from('friend_requests').select('id,sender_id,receiver_id,status,created_at').eq('receiver_id',user.id).eq('status','pending').order('created_at',{ascending:false});
      if(error)throw error;
      $('social-request-badge').textContent=(data||[]).length;
      if(!data?.length){out.innerHTML='<p class="social-empty">No pending requests. Jab koi request bhejega yahan nazar aayegi.</p>';return;}
      const ids=data.map(r=>r.sender_id);
      const {data:people,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
      if(profileError)throw profileError;
      out.innerHTML=data.map(r=>{const p=people.find(x=>x.user_id===r.sender_id)||{};return '<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username||'unknown')+'</span></div><button class="social-action" data-accept="'+safe(r.id)+'">Accept</button><button class="social-action danger" data-reject="'+safe(r.id)+'">Decline</button></article>';}).join('');
    }catch(error){out.innerHTML='<p class="social-empty">Requests load nahi huin: '+safe(error.message)+'</p>';}
  }
  async function loadFriends(){
    const out=$('social-friends-list');
    try{
      const {data,error}=await client.from('friendships').select('user_low,user_high,created_at').or('user_low.eq.'+user.id+',user_high.eq.'+user.id);
      if(error)throw error;
      if(!data?.length){socialFriendRows=[];stopSocialPresence();renderFriends();return;}
      const ids=data.map(f=>f.user_low===user.id?f.user_high:f.user_low);
      const [profilesResult,settingsResult,lastSeenResult]=await Promise.all([
        client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids),
        client.from('user_privacy_settings').select('user_id,online_status_visibility,last_seen_visibility').in('user_id',ids),
        client.from('user_last_seen').select('user_id,last_seen_at').in('user_id',ids)
      ]);
      if(profilesResult.error)throw profilesResult.error;
      const settings=new Map((settingsResult.data||[]).map(row=>[row.user_id,row]));
      const lastSeen=new Map((lastSeenResult.data||[]).map(row=>[row.user_id,row.last_seen_at]));
      socialFriendRows=(profilesResult.data||[]).map(p=>{
        const privacy=settings.get(p.user_id);
        return {...p,onlineAllowed:!!privacy&&privacy.online_status_visibility!=='nobody',lastSeenAllowed:!!privacy&&privacy.last_seen_visibility!=='nobody',last_seen_at:lastSeen.get(p.user_id)||null};
      });
      renderFriends();subscribeFriendPresence();
    }catch(error){out.innerHTML='<p class="social-empty">Friends load nahi huay: '+safe(error.message)+'</p>';}
  }
  async function reportUser(id){
    const category=(prompt('Report category: spam, harassment, impersonation, inappropriate, other','spam')||'').trim().toLowerCase();
    if(!['spam','harassment','impersonation','inappropriate','other'].includes(category)){notice('Valid category select karo.',true);return;}
    const details=(prompt('Optional details (max 1000 characters):')||'').trim();
    const {error}=await client.rpc('report_social_user',{p_user_id:id,p_category:category,p_details:details});
    if(error)notice(error.message||'Report submit nahi hui.',true);else notice('Report submit ho gayi. Safety team review karegi.');
  }
  async function blockUser(id){
    if(!confirm('Is user ko block karna hai? Friendship aur pending requests remove ho jayengi, aur direct messages band ho jayenge.'))return;
    const {error}=await client.rpc('block_social_user',{p_user_id:id});
    if(error){notice(error.message||'User block nahi hua.',true);return;}
    notice('User block ho gaya.');await loadFriends();await loadBlockedUsers();
    document.dispatchEvent(new CustomEvent('pvt:user-blocked',{detail:{userId:id}}));
  }
  async function unblockUser(id){
    if(!confirm('Is user ko unblock karna hai?'))return;
    const {error}=await client.rpc('unblock_social_user',{p_user_id:id});
    if(error){notice(error.message||'Unblock nahi hua.',true);return;}
    notice('User unblock ho gaya.');await loadBlockedUsers();
  }
  async function loadBlockedUsers(){
    const out=$('social-blocked-list');if(!out||!user)return;
    const {data,error}=await client.from('user_blocks').select('blocked_id,created_at').eq('blocker_id',user.id).order('created_at',{ascending:false});
    if(error){out.innerHTML='<p class="social-empty">Blocked users load nahi huay.</p>';return;}
    if(!data?.length){out.innerHTML='<p class="social-empty">Aapki blocked list empty hai.</p>';return;}
    const ids=data.map(x=>x.blocked_id);
    const {data:profiles}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    out.innerHTML=data.map(x=>{const p=(profiles||[]).find(y=>y.user_id===x.blocked_id)||{};return '<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username||'unknown')+'</span></div><button type="button" class="social-action" data-unblock-user="'+safe(x.blocked_id)+'">Unblock</button></article>';}).join('');
  }
  async function removeFriend(id){
    if(!confirm('Is friend ko remove karna hai?'))return;
    const {error}=await client.rpc('remove_friend',{p_user_id:id});
    if(error)notice(error.message,true);else{window.dispatchEvent(new CustomEvent('pvt:friend-removed',{detail:{userId:id}}));notice('Friend remove ho gaya. Chat access bhi band kar diya gaya.');await loadFriends();await loadProfile();}
  }
  async function authSubmit(event){
    event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button[type=submit]');button.disabled=true;
    try{
      const email=form.elements.email.value.trim(),password=form.elements.password.value;
      const result=form.id==='social-signup-form'
        ? await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}})
        : await client.auth.signInWithPassword({email,password});
      if(result.error)throw result.error;
      if(form.id==='social-signup-form'&&!result.data.session)notice('Account request ho gayi. Email confirmation complete karke login karo.');
      else notice('Welcome to Pvt App!');
      form.reset();
    }catch(error){notice(error.message,true);}
    finally{button.disabled=false;}
  }
  async function onSession(session){
    user=session?.user||null;
    if(!user){profile=null;stopSocialPresence();socialFriendRows=[];showAuth();return;}
    try{
      const {data:aal,error:aalError}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if(aalError) throw aalError;
      if(aal?.nextLevel==='aal2'&&aal?.currentLevel!=='aal2'){
        profile=null;showAuth();
        const gate=$('social-notice');
        if(gate){
          gate.textContent='Two-factor verification required. Open the Chats tab and complete the 6-digit verification code to continue.';
          gate.classList.remove('hidden','error');
          clearTimeout(notice.timer);
        }
        return;
      }
      showWorkspace();
      await loadProfile();await loadRequests();await loadFollowRequests();await loadDMRequests();await refreshActivityBadge();
      const params=new URLSearchParams(location.search);
      if(params.get('view')==='requests') showView('requests');
      if(params.get('profile')) await openPublicProfile(params.get('profile'),false);
    }
    catch(error){
      profile=null;showAuth();
      notice(error.message+' — agar naya account hai to email confirmation ke baad dobara sign in karo.',true);
    }
  }
  function init(){
    if(!client){notice('Supabase load nahi hui. Internet check karo.',true);return;}
    $('social-signin-form').addEventListener('submit',authSubmit);
    $('social-signup-form').addEventListener('submit',authSubmit);
    $('social-show-signup').addEventListener('click',()=>{$('social-signin-form').classList.add('hidden');$('social-signup-form').classList.remove('hidden');});
    $('social-show-signin').addEventListener('click',()=>{$('social-signup-form').classList.add('hidden');$('social-signin-form').classList.remove('hidden');});
    $('social-profile-form').addEventListener('submit',saveProfile);
    $('social-edit-profile-toggle')?.addEventListener('click',()=>{$('social-profile-editor')?.classList.remove('hidden');$('social-profile-editor')?.scrollIntoView({behavior:'smooth',block:'start'});});
    $('social-edit-profile-close')?.addEventListener('click',()=>$('social-profile-editor')?.classList.add('hidden'));
    $('social-share-profile')?.addEventListener('click',async()=>{
      const username=profile?.username||'';if(!username)return;
      const profileUrl=new URL(location.href);profileUrl.searchParams.set('profile',username);
      const textToShare='Find me on Pvt App: @'+username;
      try{if(navigator.share)await navigator.share({title:'Pvt App profile',text:textToShare,url:profileUrl.toString()});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(profileUrl.toString());notice('Profile link copied.');}else notice(profileUrl.toString());}
      catch(error){if(error?.name!=='AbortError')notice('Profile share nahi ho saka.',true);}
    });
    $('social-search-btn').addEventListener('click',searchUsers);
    $('social-load-blocked')?.addEventListener('click',loadBlockedUsers);
    $('social-search-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchUsers();}});
    $('social-search-input').addEventListener('input',()=>{clearTimeout(searchTimer);if($('social-search-input').value.trim().length>=3)searchTimer=setTimeout(searchUsers,450);});
    document.querySelectorAll('[data-social-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.socialView)));
    $('social-signout').addEventListener('click',async()=>{await client.auth.signOut();notice('Sign out ho gaye.');});
    document.querySelectorAll('[data-profile-follow-list]').forEach(button=>button.addEventListener('click',()=>loadFollowList(button.dataset.profileFollowList)));
    $('social-follow-list-close')?.addEventListener('click',()=>$('social-follow-list-modal')?.classList.add('hidden'));
    document.addEventListener('click',async e=>{
      const add=e.target.closest('[data-add]');if(add)sendRequest(add.dataset.add);
      const profileLink=e.target.closest('[data-open-profile]');if(profileLink)openPublicProfile(profileLink.dataset.openProfile);
      const followRequest=e.target.closest('[data-follow-request]');if(followRequest)requestFollow(followRequest.dataset.followRequest);
      const reviewFollow=e.target.closest('[data-review-follow-request]');if(reviewFollow)reviewFollowRequest(reviewFollow.dataset.reviewFollowRequest,reviewFollow.dataset.acceptFollow==='true');
      const reviewDM=e.target.closest('[data-review-dm-request]');if(reviewDM)reviewDMRequest(reviewDM.dataset.reviewDmRequest,reviewDM.dataset.acceptDm==='true');
      const followListMessage=e.target.closest('[data-follow-list-message]');if(followListMessage){await openFollowListMessage(followListMessage.dataset.followListMessage,followListMessage.dataset.followListName||'Friend');return;}
      const followListUnfollow=e.target.closest('[data-follow-list-unfollow]');if(followListUnfollow){await unfollowUser(followListUnfollow.dataset.followListUnfollow);await loadFollowList('following');return;}
      const follow=e.target.closest('[data-follow]');if(follow)followUser(follow.dataset.follow);
      const unfollow=e.target.closest('[data-unfollow]');if(unfollow)unfollowUser(unfollow.dataset.unfollow);
      const accept=e.target.closest('[data-accept]');if(accept)acceptRequest(accept.dataset.accept);
      const reject=e.target.closest('[data-reject]');if(reject)rejectRequest(reject.dataset.reject);
      const chatFriend=e.target.closest('[data-chat-friend]');if(chatFriend)window.dispatchEvent(new CustomEvent('pvt:open-friend-chat',{detail:{userId:chatFriend.dataset.chatFriend,name:chatFriend.dataset.chatName||'Friend'}}));
      const remove=e.target.closest('[data-remove]');if(remove)removeFriend(remove.dataset.remove);
      const report=e.target.closest('[data-report-user]');if(report)reportUser(report.dataset.reportUser);
      const block=e.target.closest('[data-block-user]');if(block)blockUser(block.dataset.blockUser);
      const unblock=e.target.closest('[data-unblock-user]');if(unblock)unblockUser(unblock.dataset.unblockUser);
    });
    document.addEventListener('pvt:tab-changed',event=>{
      if(event.detail.tab==='social'&&user){loadFriends();loadRequests();loadFollowRequests();loadDMRequests();refreshActivityBadge();}
      else if(event.detail.previous==='social')stopSocialPresence();
    });
    window.addEventListener('popstate',()=>{const username=new URLSearchParams(location.search).get('profile');if(username)openPublicProfile(username,false);else $('social-public-profile-modal')?.classList.add('hidden');});
    window.addEventListener('pvt:open-profile',event=>{if(event.detail?.username)openPublicProfile(event.detail.username);});
    client.auth.getSession().then(({data})=>onSession(data.session));
    client.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>onSession(session),0);});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();