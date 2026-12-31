(() => {
  'use strict';
  const URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const $ = id => document.getElementById(id);
  const client = window.supabase?.createClient ? (window.pvtSupabaseClient || (window.pvtSupabaseClient = window.supabase.createClient(URL, KEY))) : null;
  let user = null;
  let sessionRevision = 0;
  let profile = null;
  let searchTimer = null;
  const fallbackAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g"><stop stop-color="#f4a5c3"/><stop offset="1" stop-color="#b49be8"/></linearGradient></defs><rect width="80" height="80" rx="24" fill="url(#g)"/><circle cx="40" cy="30" r="13" fill="#fff" opacity=".9"/><path d="M15 75c2-17 12-25 25-25s23 8 25 25" fill="#fff" opacity=".9"/></svg>');
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function notice(message, error=false) {
    const el=$('social-notice'); if(!el) return;
    el.textContent=message; el.classList.toggle('error',error); el.classList.remove('hidden');
    clearTimeout(notice.timer); notice.timer=setTimeout(()=>el.classList.add('hidden'),4500);
  }
  function showAuth(){$('social-auth')?.classList.remove('hidden');$('social-workspace')?.classList.add('hidden');$('social-profile-card')?.classList.add('hidden');$('social-profile-auth')?.classList.remove('hidden');}
  function showWorkspace(){$('social-auth')?.classList.add('hidden');$('social-workspace')?.classList.remove('hidden');$('social-profile-card')?.classList.remove('hidden');$('social-profile-auth')?.classList.add('hidden');}
  function showView(name){
    ['search','requests','friends'].forEach(v=>$('social-view-'+v)?.classList.toggle('hidden',v!==name));
    document.querySelectorAll('[data-social-view]').forEach(b=>b.classList.toggle('active',b.dataset.socialView===name));
    if(name==='requests') loadRequests();
    if(name==='friends') loadFriends();
  }
  async function loadProfile(){
    const accountId=user?.id;
    if(!accountId)return;
    const {data,error}=await client.from('profiles').select('user_id,display_name,username,bio,avatar_url,is_private').eq('user_id',accountId).single();
    if(user?.id!==accountId)return;
    if(error) throw error; profile=data;
    const form=$('social-profile-form');
    form.elements.display_name.value=profile.display_name||'';
    form.elements.username.value=profile.username||'';
    form.elements.bio.value=profile.bio||'';
    form.elements.is_private.checked=profile.is_private!==false;
    $('social-avatar-preview').src=profile.avatar_url||fallbackAvatar;
    $('social-display-name').textContent=profile.display_name||'Your profile';
    $('social-username-label').textContent='@'+(profile.username||'username');
    const {count}=await client.from('friendships').select('*',{count:'exact',head:true}).or('user_low.eq.'+accountId+',user_high.eq.'+accountId);
    if(user?.id!==accountId)return;
    $('social-friends-count').textContent=(count||0)+' friends';
  }

  function previewAvatarFile(){
    const file=$('social-avatar-file')?.files?.[0];if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){notice('Profile photo JPG, PNG ya WEBP ho aur 2 MB se chhoti ho.',true);$('social-avatar-file').value='';return;}
    const url=URL.createObjectURL(file),image=$('social-avatar-preview');if(image){image.src=url;image.onload=()=>URL.revokeObjectURL(url);}
  }
  async function removeAvatar(){
    if(!user||!profile)return;
    if(!window.confirm('Profile photo remove karni hai?'))return;
    const {error}=await client.from('profiles').update({avatar_url:null,updated_at:new Date().toISOString()}).eq('user_id',user.id);
    if(error){notice(error.message||'Photo remove nahi hui.',true);return;}
    $('social-avatar-file').value='';await loadProfile();notice('Profile photo remove ho gayi.');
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
      $('social-avatar-file').value=''; await loadProfile(); notice('Profile save ho gayi!');
    }catch(error){notice(error.message||'Profile save nahi ho saki.',true);}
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
      const [requests,friends]=await Promise.all([
        client.from('friend_requests').select('sender_id,receiver_id,status').eq('status','pending').or('sender_id.in.('+ids.join(',')+'),receiver_id.in.('+ids.join(',')+')'),
        client.from('friendships').select('user_low,user_high').or('user_low.in.('+ids.join(',')+'),user_high.in.('+ids.join(',')+')')
      ]);
      const markup=people.map(p=>{
        const req=(requests.data||[]).find(r=>(r.sender_id===user.id&&r.receiver_id===p.user_id)||(r.receiver_id===user.id&&r.sender_id===p.user_id));
        const friend=(friends.data||[]).some(f=>(f.user_low===user.id&&f.user_high===p.user_id)||(f.user_high===user.id&&f.user_low===p.user_id));
        const action=friend?'<span class="social-action secondary">Friends ✓</span>':req?.status==='pending'?(req.sender_id===user.id?'<span class="social-action secondary">Requested</span>':'<button class="social-action" data-accept="'+safe(req.id)+'">Accept</button>'):'<button class="social-action" data-add="'+safe(p.username)+'">Add friend</button>';
        return '<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username)+'</span></div>'+action+'<button type="button" class="social-action secondary" data-report-user="'+safe(p.user_id)+'">Report</button><button type="button" class="social-action danger" data-block-user="'+safe(p.user_id)+'">Block</button></article>';
      }).join('');
      out.innerHTML=markup;
    }catch(error){out.innerHTML='<p class="social-empty">Search error: '+safe(error.message)+'</p>';}
  }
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
    const accountId=user?.id;
    if(!accountId)return;
    const out=$('social-request-list');
    try{
      const {data,error}=await client.from('friend_requests').select('id,sender_id,receiver_id,status,created_at').eq('receiver_id',accountId).eq('status','pending').order('created_at',{ascending:false});
      if(user?.id!==accountId)return;
      if(error)throw error;
      $('social-request-badge').textContent=(data||[]).length;
      if(!data?.length){out.innerHTML='<p class="social-empty">No pending requests. Jab koi request bhejega yahan nazar aayegi.</p>';return;}
      const ids=data.map(r=>r.sender_id);
      const {data:people,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
      if(user?.id!==accountId)return;
      if(profileError)throw profileError;
      out.innerHTML=data.map(r=>{const p=people.find(x=>x.user_id===r.sender_id)||{};return '<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username||'unknown')+'</span></div><button class="social-action" data-accept="'+safe(r.id)+'">Accept</button><button class="social-action danger" data-reject="'+safe(r.id)+'">Decline</button></article>';}).join('');
    }catch(error){if(user?.id===accountId)out.innerHTML='<p class="social-empty">Requests load nahi huin: '+safe(error.message)+'</p>';}
  }
  async function loadFriends(){
    const out=$('social-friends-list');
    try{
      const {data,error}=await client.from('friendships').select('user_low,user_high,created_at').or('user_low.eq.'+user.id+',user_high.eq.'+user.id);
      if(error)throw error;
      if(!data?.length){out.innerHTML='<p class="social-empty">Abhi friends list empty hai.</p>';return;}
      const ids=data.map(f=>f.user_low===user.id?f.user_high:f.user_low);
      const {data:people,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
      if(profileError)throw profileError;
      out.innerHTML=people.map(p=>'<article class="social-user-row"><img src="'+safe(p.avatar_url||fallbackAvatar)+'" alt="" loading="lazy" decoding="async" fetchpriority="low"><div class="social-user-meta"><strong>'+safe(p.display_name||'Pvt App member')+'</strong><span>@'+safe(p.username||'unknown')+'</span></div><button class="social-action" data-chat-friend="'+safe(p.user_id)+'" data-chat-name="'+safe(p.display_name||p.username||'Friend')+'"><i class="fa-solid fa-message"></i> Chat</button><button class="social-action secondary" data-remove="'+safe(p.user_id)+'">Remove</button><button type="button" class="social-action secondary" data-report-user="'+safe(p.user_id)+'">Report</button><button type="button" class="social-action danger" data-block-user="'+safe(p.user_id)+'">Block</button></article>').join('');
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
    const revision=++sessionRevision;
    const nextUser=session?.user||null;
    const nextUserId=nextUser?.id||null;
    user=nextUser;
    profile=null;
    const isCurrent=()=>revision===sessionRevision&&((user?.id||null)===nextUserId);
    if(!nextUser){showAuth();return;}
    showAuth();
    try{
      const {data:aal,error:aalError}=await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if(!isCurrent())return;
      if(aalError) throw aalError;
      if(aal?.nextLevel==='aal2'&&aal?.currentLevel!=='aal2'){
        const gate=$('social-notice');
        if(gate){
          gate.textContent='Two-factor verification required. Open the Chats tab and complete the 6-digit verification code to continue.';
          gate.classList.remove('hidden','error');
          clearTimeout(notice.timer);
        }
        return;
      }
      showWorkspace();
      await loadProfile();
      if(!isCurrent())return;
      await loadRequests();
      if(!isCurrent())return;
      const params=new URLSearchParams(location.search);
      if(params.get('view')==='requests') showView('requests');
    }
    catch(error){
      if(!isCurrent())return;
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
    $('social-avatar-file')?.addEventListener('change',previewAvatarFile);
    $('social-avatar-trigger')?.addEventListener('click',()=>$('social-avatar-file')?.click());
    $('social-avatar-remove')?.addEventListener('click',removeAvatar);
    $('social-search-btn').addEventListener('click',searchUsers);
    $('social-load-blocked')?.addEventListener('click',loadBlockedUsers);
    $('social-search-input').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchUsers();}});
    $('social-search-input').addEventListener('input',()=>{clearTimeout(searchTimer);if($('social-search-input').value.trim().length>=3)searchTimer=setTimeout(searchUsers,450);});
    document.querySelectorAll('[data-social-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.socialView)));
    $('social-signout').addEventListener('click',async()=>{await client.auth.signOut();notice('Sign out ho gaye.');});
    document.addEventListener('click',e=>{
      const add=e.target.closest('[data-add]');if(add)sendRequest(add.dataset.add);
      const accept=e.target.closest('[data-accept]');if(accept)acceptRequest(accept.dataset.accept);
      const reject=e.target.closest('[data-reject]');if(reject)rejectRequest(reject.dataset.reject);
      const chatFriend=e.target.closest('[data-chat-friend]');if(chatFriend)window.dispatchEvent(new CustomEvent('pvt:open-friend-chat',{detail:{userId:chatFriend.dataset.chatFriend,name:chatFriend.dataset.chatName||'Friend'}}));
      const remove=e.target.closest('[data-remove]');if(remove)removeFriend(remove.dataset.remove);
      const report=e.target.closest('[data-report-user]');if(report)reportUser(report.dataset.reportUser);
      const block=e.target.closest('[data-block-user]');if(block)blockUser(block.dataset.blockUser);
      const unblock=e.target.closest('[data-unblock-user]');if(unblock)unblockUser(unblock.dataset.unblockUser);
    });
    let authEventReceived=false;
    client.auth.onAuthStateChange((event,session)=>{
      authEventReceived=true;
      // Token rotation does not change identity; avoid reloading profile and requests.
      if(event==='TOKEN_REFRESHED'&&(session?.user?.id||null)===(user?.id||null))return;
      setTimeout(()=>onSession(session),0);
    });
    client.auth.getSession().then(({data,error})=>{
      if(error){notice(error.message||'Session load nahi ho saka.',true);return;}
      if(!authEventReceived)onSession(data.session);
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();