(() => {
  'use strict';
  const URL='https://xarulqxfxyytusctiski.supabase.co';
  const KEY='sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client=window.pvtSupabaseClient||(window.supabase?.createClient?window.supabase.createClient(URL,KEY):null);
  const $=id=>document.getElementById(id);
  const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fallback='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#39265b"/><circle cx="40" cy="30" r="13" fill="#d9c5ff"/><path d="M14 76c2-18 12-27 26-27s24 9 26 27" fill="#d9c5ff"/></svg>');
  let user=null,stories=[],activeStory=null;
  const mutedStoryIds=()=>{try{return new Set(JSON.parse(localStorage.getItem('pvt-muted-stories:'+user.id)||'[]'));}catch{return new Set();}};
  function saveMutedStoryIds(ids){localStorage.setItem('pvt-muted-stories:'+user.id,JSON.stringify([...ids]));}
  const notice=message=>{const el=$('social-notice');if(!el)return;el.textContent=message;el.classList.remove('hidden','error');clearTimeout(notice.timer);notice.timer=setTimeout(()=>el.classList.add('hidden'),4000);};
  const showModal=id=>$(id)?.classList.remove('hidden');
  const hideModal=id=>$(id)?.classList.add('hidden');
  async function signedUrl(path){const {data,error}=await client.storage.from('social-media').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;}
  function statusMessage(id,message){const el=$(id);if(el)el.textContent=message;}
  async function uploadMedia(file){
    const allowed=['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'];
    if(!file||!allowed.includes(file.type))throw new Error('JPG, PNG, WEBP, GIF, MP4 ya WEBM file select karo.');
    if(file.size>50*1024*1024)throw new Error('Media file 50 MB se chhoti honi chahiye.');
    const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm'})[file.type];
    const path=user.id+'/'+crypto.randomUUID()+'.'+ext;
    const {error}=await client.storage.from('social-media').upload(path,file,{contentType:file.type,upsert:false});
    if(error)throw error;
    return {path,type:file.type.startsWith('video/')?'video':'image'};
  }
  function renderCaption(value){
    return safe(value).replace(/(^|\s)(#[a-z0-9_]{2,30}|@[a-z0-9_]{3,24})/gi,(match,space,token)=>space+(token[0]==='#'?'<button type="button" class="pvt-caption-tag" data-caption-hashtag="'+token.slice(1)+'">'+token+'</button>':'<button type="button" class="pvt-caption-mention" data-caption-mention="'+token.slice(1)+'">'+token+'</button>'));
  }
  function relativeTime(value){
    const seconds=Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/1000));
    if(seconds<60)return 'now';if(seconds<3600)return Math.floor(seconds/60)+'m';if(seconds<86400)return Math.floor(seconds/3600)+'h';return Math.floor(seconds/86400)+'d';
  }
  async function loadStories(){
    const rail=$('feed-story-rail');if(!rail)return;
    if(!user){rail.innerHTML='<p class="pvt-feed-loading">Sign in to see stories.</p>';return;}
    const {data,error}=await client.from('social_stories').select('id,user_id,media_path,media_type,caption,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(30);
    if(error){rail.innerHTML='<p class="pvt-feed-loading">Stories could not be loaded. Check your connection and try again.</p>';return;}
    const muted=mutedStoryIds();
    stories=(data||[]).filter(story=>story.user_id===user.id||!muted.has(story.user_id));
    const ids=[...new Set(stories.map(s=>s.user_id))];
    const {data:profiles}=ids.length?await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids):{data:[]};
    const map=new Map((profiles||[]).map(p=>[p.user_id,p]));
    const mine=stories.some(s=>s.user_id===user.id);
    rail.innerHTML='<button type="button" class="pvt-story-add" id="feed-add-story"><span class="pvt-story-avatar"><img src="'+safe(map.get(user.id)?.avatar_url||fallback)+'" alt=""><i>＋</i></span><small>Your story</small></button>'+stories.map(s=>{
      const p=map.get(s.user_id)||{},own=s.user_id===user.id;
      return '<button type="button" class="pvt-story-person" data-open-story="'+safe(s.id)+'"><span class="pvt-story-avatar '+(own?'is-own':'')+'"><img src="'+safe(p.avatar_url||fallback)+'" alt=""></span><small>'+safe(own?'Your story':p.username||p.display_name||'Member')+'</small></button>';
    }).join('');
    $('feed-add-story')?.addEventListener('click',()=>showModal('feed-story-modal'));
    const profileRail=$('social-profile-highlights');
    if(profileRail){
      const ownStories=stories.filter(s=>s.user_id===user?.id);
      profileRail.innerHTML='<button type="button" class="pvt-highlight-empty" id="social-profile-add-story"><span>＋</span><small>New story</small></button>'+ownStories.map(s=>'<button type="button" class="pvt-highlight-empty pvt-highlight-story" data-open-story="'+safe(s.id)+'"><span><i class="fa-regular fa-clock"></i></span><small>'+relativeTime(s.created_at)+'</small></button>').join('');
      $('social-profile-add-story')?.addEventListener('click',()=>showModal('feed-story-modal'));
    }
  }
  async function loadFeed(){await loadStories();}
  async function createStory(event){
    event.preventDefault();if(!user)return;
    const form=event.currentTarget,button=form.querySelector('button[type=submit]');button.disabled=true;statusMessage('feed-story-status','Uploading…');
    let uploaded=null;
    try{
      uploaded=await uploadMedia(form.elements.media.files?.[0]);
      if(uploaded.type==='video'&&!['video/mp4','video/webm'].includes(form.elements.media.files[0].type))throw new Error('Story video format supported nahi hai.');
      const {error}=await client.from('social_stories').insert({user_id:user.id,media_path:uploaded.path,media_type:uploaded.type,caption:form.elements.caption.value.trim(),audience:form.elements.audience.value,expires_at:new Date(Date.now()+24*60*60*1000).toISOString()});
      if(error)throw error;
      form.reset();hideModal('feed-story-modal');notice('Your story is live for 24 hours.');await loadStories();
    }catch(error){if(uploaded)await client.storage.from('social-media').remove([uploaded.path]);statusMessage('feed-story-status',error.message||'Story share nahi ho saki.');}
    finally{button.disabled=false;}
  }
  async function openStory(id){
    const story=stories.find(s=>s.id===id);if(!story)return;activeStory=story;
    const view=$('feed-story-viewer'),content=$('feed-story-viewer-content');
    try{
      const media=await signedUrl(story.media_path);
      content.innerHTML=story.media_type==='video'?'<video src="'+safe(media)+'" autoplay controls playsinline></video>':'<img src="'+safe(media)+'" alt="Story">';
      view.classList.remove('hidden');
      const replyForm=$('feed-story-reply-form');
      if(replyForm)replyForm.classList.toggle('hidden',story.user_id===user.id);
      statusMessage('feed-story-reply-status','');
      await loadStoryReplies();
      const muteButton=$('feed-story-mute-toggle');
      if(muteButton){const muted=mutedStoryIds().has(story.user_id);muteButton.classList.toggle('hidden',story.user_id===user.id);muteButton.textContent=muted?'Unmute stories':'Mute stories';}
      await loadStoryViewers();
      const {error:viewError}=await client.from('social_story_views').insert({story_id:id,viewer_id:user.id});
      if(viewError&&viewError.code!=='23505')console.warn('Story view could not be saved:',viewError.message);
    }catch(error){notice(error.message||'Story open nahi ho saki.');}
  }

  async function loadStoryReplies(){
    const list=$('feed-story-replies');if(!list||!activeStory||!user)return;
    list.innerHTML='<p class="pvt-feed-loading">Loading replies…</p>';
    const {data,error}=await client.from('social_story_replies').select('id,sender_id,body,created_at').eq('story_id',activeStory.id).order('created_at',{ascending:true}).limit(50);
    if(error){list.innerHTML='<p class="pvt-feed-loading">Replies are unavailable right now.</p>';statusMessage('feed-story-reply-status',error.message);return;}
    const rows=data||[];$('feed-story-reply-count').textContent=rows.length+' replies';
    if(!rows.length){list.innerHTML='<p class="pvt-feed-loading">No replies yet. Send a private reply.</p>';return;}
    const ids=[...new Set(rows.map(row=>row.sender_id))];
    const {data:profiles}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    const map=new Map((profiles||[]).map(profile=>[profile.user_id,profile]));
    list.innerHTML=rows.map(row=>{const profile=map.get(row.sender_id)||{};const own=row.sender_id===user.id;return '<article class="pvt-story-reply '+(own?'is-mine':'')+'"><strong>'+safe(own?'You':profile.display_name||profile.username||'Pvt App member')+'</strong><p>'+safe(row.body)+'</p><time>'+safe(relativeTime(row.created_at))+'</time></article>';}).join('');
    list.scrollTop=list.scrollHeight;
  }
  async function loadStoryViewers(){
    const box=$('feed-story-viewers');if(!box||!activeStory||activeStory.user_id!==user.id){box?.classList.add('hidden');return;}
    box.classList.remove('hidden');box.innerHTML='<p class="pvt-feed-loading">Loading viewers…</p>';
    const {data,error}=await client.from('social_story_views').select('viewer_id,created_at').eq('story_id',activeStory.id).order('created_at',{ascending:false}).limit(100);
    if(error){box.innerHTML='<p class="pvt-feed-loading">Viewer list unavailable.</p>';return;}
    const ids=[...new Set((data||[]).map(row=>row.viewer_id).filter(id=>id!==user.id))];
    if(!ids.length){box.innerHTML='<p class="pvt-feed-loading">No viewers yet.</p>';return;}
    const {data:people}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    const map=new Map((people||[]).map(person=>[person.user_id,person]));
    box.innerHTML=ids.map(id=>{const p=map.get(id)||{};return '<article class="pvt-close-friend-row"><img src="'+safe(p.avatar_url||fallback)+'" alt=""><span><strong>'+safe(p.display_name||'Pvt App member')+'</strong><small>@'+safe(p.username||'member')+'</small></span></article>';}).join('');
  }
  async function openMutedStories(){
    const list=$('feed-muted-stories-list');if(!list||!user)return;
    const ids=[...mutedStoryIds()];list.innerHTML='<p class="pvt-feed-loading">Loading…</p>';
    if(!ids.length){list.innerHTML='<p class="pvt-feed-loading">You have not muted any stories.</p>';return;}
    const {data,error}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    if(error){list.innerHTML='<p class="pvt-feed-loading">Muted list unavailable.</p>';return;}
    list.innerHTML=(data||[]).map(p=>'<article class="pvt-close-friend-row"><img src="'+safe(p.avatar_url||fallback)+'" alt=""><span><strong>'+safe(p.display_name||'Pvt App member')+'</strong><small>@'+safe(p.username||'member')+'</small></span><button type="button" class="social-action secondary" data-story-unmute="'+safe(p.user_id)+'">Unmute</button></article>').join('')||'<p class="pvt-feed-loading">No muted accounts.</p>';
  }
  function toggleStoryMute(){
    if(!activeStory||activeStory.user_id===user.id)return;
    const ids=mutedStoryIds(),isMuted=ids.has(activeStory.user_id);
    if(isMuted)ids.delete(activeStory.user_id);else ids.add(activeStory.user_id);
    saveMutedStoryIds(ids);
    notice(isMuted?'Stories unmuted.':'Stories muted.');
    if(!isMuted){$('feed-story-viewer')?.classList.add('hidden');activeStory=null;}
    loadStories();openMutedStories();
  }
  async function sendStoryReply(event){
    event.preventDefault();if(!activeStory||!user)return;
    const form=event.currentTarget,button=form.querySelector('button[type=submit]'),input=form.elements.reply,body=input.value.trim();
    if(!body)return;
    button.disabled=true;statusMessage('feed-story-reply-status','Sending…');
    try{
      const {error}=await client.from('social_story_replies').insert({story_id:activeStory.id,sender_id:user.id,body});
      if(error)throw error;
      form.reset();statusMessage('feed-story-reply-status','Reply sent.');await loadStoryReplies();
    }catch(error){statusMessage('feed-story-reply-status',error.message||'Reply could not be sent.');}
    finally{button.disabled=false;}
  }

  async function reactToStory(reaction){
    if(!activeStory||!user)return;
    const removed=await client.from('social_story_reactions').delete().eq('story_id',activeStory.id).eq('user_id',user.id);
    if(removed.error){notice(removed.error.message||'Reaction update nahi hui.');return;}
    const {error}=await client.from('social_story_reactions').insert({story_id:activeStory.id,user_id:user.id,reaction});
    if(error)notice(error.message||'Reaction send nahi hui.');else notice('Story reaction sent.');
  }
  async function loadFollowList(kind){
    const list=$('social-follow-list');if(!list||!user)return;
    $('social-follow-list-title').textContent=kind==='followers'?'Followers':'Following';
    list.innerHTML='<p class="pvt-feed-loading">Loading…</p>';
    const field=kind==='followers'?'following_id':'follower_id',target=kind==='followers'?'follower_id':'following_id';
    const {data:links,error}=await client.from('social_follows').select('follower_id,following_id').eq(field,user.id).order('created_at',{ascending:false});
    if(error){list.innerHTML='<p class="pvt-feed-loading">Your follow list could not be loaded. Please try again.</p>';return;}
    const ids=(links||[]).map(row=>row[target]);
    if(!ids.length){list.innerHTML='<p class="pvt-feed-loading">No '+kind+' yet.</p>';return;}
    const [profilesResult,followingResult]=await Promise.all([
      client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids),
      client.from('social_follows').select('following_id').eq('follower_id',user.id).in('following_id',ids)
    ]);
    const followed=new Set((followingResult.data||[]).map(x=>x.following_id));
    list.innerHTML=(profilesResult.data||[]).map(p=>'<article class="pvt-close-friend-row"><img src="'+safe(p.avatar_url||fallback)+'" alt=""><span><strong>'+safe(p.display_name||'Pvt App member')+'</strong><small>@'+safe(p.username||'member')+'</small></span>'+(p.user_id===user.id?'<small>You</small>':followed.has(p.user_id)?'<small>Following</small>':'')+'</article>').join('')||'<p class="pvt-feed-loading">No visible accounts in this list.</p>';
  }
  async function loadCloseFriends(){
    const list=$('social-close-friends-list');if(!list||!user)return;
    list.innerHTML='<p class="pvt-feed-loading">Loading friends…</p>';
    const {data:links,error}=await client.from('friendships').select('user_low,user_high').or('user_low.eq.'+user.id+',user_high.eq.'+user.id);
    if(error){list.innerHTML='<p class="pvt-feed-loading">Friends could not be loaded.</p>';return;}
    const ids=(links||[]).map(f=>f.user_low===user.id?f.user_high:f.user_low);
    if(!ids.length){list.innerHTML='<p class="pvt-feed-loading">Add friends first, then choose your Close Friends.</p>';return;}
    const [profilesResult,selectedResult]=await Promise.all([
      client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids),
      client.from('social_close_friends').select('member_id').eq('owner_id',user.id)
    ]);
    if(profilesResult.error||selectedResult.error){list.innerHTML='<p class="pvt-feed-loading">Close Friends could not be loaded. Please try again.</p>';return;}
    const selected=new Set((selectedResult.data||[]).map(x=>x.member_id));
    list.innerHTML=(profilesResult.data||[]).map(p=>'<label class="pvt-close-friend-row"><img src="'+safe(p.avatar_url||fallback)+'" alt=""><span><strong>'+safe(p.display_name||'Pvt App member')+'</strong><small>@'+safe(p.username||'member')+'</small></span><input type="checkbox" data-close-friend="'+safe(p.user_id)+'" '+(selected.has(p.user_id)?'checked':'')+'></label>').join('')||'<p class="pvt-feed-loading">No friends found.</p>';
  }
  async function saveCloseFriends(){
    const button=$('social-close-friends-save');if(!button||!user)return;
    const selected=[...document.querySelectorAll('[data-close-friend]:checked')].map(el=>el.dataset.closeFriend);
    button.disabled=true;statusMessage('social-close-friends-status','Saving…');
    try{
      const {data:current,error}=await client.from('social_close_friends').select('member_id').eq('owner_id',user.id);
      if(error)throw error;
      const existing=new Set((current||[]).map(x=>x.member_id));
      const add=selected.filter(id=>!existing.has(id)),remove=[...existing].filter(id=>!selected.includes(id));
      if(add.length){const {error:insertError}=await client.from('social_close_friends').insert(add.map(member_id=>({owner_id:user.id,member_id})));if(insertError)throw insertError;}
      if(remove.length){const {error:deleteError}=await client.from('social_close_friends').delete().eq('owner_id',user.id).in('member_id',remove);if(deleteError)throw deleteError;}
      statusMessage('social-close-friends-status','Close Friends list saved.');notice('Close Friends updated.');
    }catch(error){statusMessage('social-close-friends-status',error.message||'Could not save Close Friends.');}
    finally{button.disabled=false;}
  }
  function bind(){
    // Follow-list modal is wired by social.js to keep Message and Unfollow actions available.
    $('social-manage-close-friends')?.addEventListener('click',()=>{if(!user){notice('Pehle sign in karo.');return;}showModal('social-close-friends-modal');loadCloseFriends();});
    $('social-close-friends-close')?.addEventListener('click',()=>hideModal('social-close-friends-modal'));
    $('social-close-friends-save')?.addEventListener('click',saveCloseFriends);
    $('feed-add-story-shortcut')?.addEventListener('click',()=>{if(!user){notice('Pehle account sign in karo.');return;}showModal('feed-story-modal');});
    $('social-profile-add-story')?.addEventListener('click',()=>{if(!user){notice('Pehle sign in karo.');return;}showModal('feed-story-modal');});
    $('feed-story-close')?.addEventListener('click',()=>hideModal('feed-story-modal'));
    $('feed-story-viewer-close')?.addEventListener('click',()=>{$('feed-story-viewer')?.classList.add('hidden');$('feed-story-viewer-content').innerHTML='';activeStory=null;});
    $('feed-story-form')?.addEventListener('submit',createStory);
    $('feed-manage-muted-stories')?.addEventListener('click',()=>{showModal('feed-muted-stories-modal');openMutedStories();});
    $('feed-muted-stories-close')?.addEventListener('click',()=>hideModal('feed-muted-stories-modal'));
    $('feed-story-mute-toggle')?.addEventListener('click',toggleStoryMute);
    $('feed-muted-stories-list')?.addEventListener('click',event=>{const button=event.target.closest('[data-story-unmute]');if(!button)return;const ids=mutedStoryIds();ids.delete(button.dataset.storyUnmute);saveMutedStoryIds(ids);openMutedStories();loadStories();notice('Stories unmuted.');});
    $('feed-story-reply-form')?.addEventListener('submit',sendStoryReply);
    $('feed-story-viewer')?.addEventListener('click',e=>{const button=e.target.closest('[data-story-reaction]');if(button)reactToStory(button.dataset.storyReaction);});
    $('feed-story-viewer')?.addEventListener('click',e=>{const button=e.target.closest('[data-story-reaction]');if(button)reactToStory(button.dataset.storyReaction);});
    document.addEventListener('click',e=>{
      const story=e.target.closest('[data-open-story]');if(story)openStory(story.dataset.openStory);
    });
    document.addEventListener('pvt:tab-changed',e=>{if(e.detail.tab==='home')loadFeed();});
  }
  async function onSession(session){user=session?.user||null;if(user){await loadFeed();}else{stories=[];if($('feed-story-rail'))$('feed-story-rail').innerHTML='<p class="pvt-feed-loading">Sign in to see updates.</p>';}}
  function init(){if(!client)return;bind();client.auth.getSession().then(({data})=>onSession(data.session));client.auth.onAuthStateChange((_event,session)=>window.setTimeout(()=>onSession(session),0));}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();