(() => {
  'use strict';
  const URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client = window.pvtSupabaseClient || (window.supabase?.createClient ? (window.pvtSupabaseClient = window.supabase.createClient(URL, KEY)) : null);
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let user = null, stories = [], activeStory = null, busy = false, loadRevision = 0;

  function status(message, error=false) {
    const el=$('story-status');
    if(!el)return;
    el.textContent=message;
    el.classList.toggle('is-error',error);
  }
  function closeViewer() {
    const video=$('story-video');
    if(video){video.pause();video.removeAttribute('src');video.load();video.classList.add('hidden');}
    const image=$('story-image');
    if(image){image.removeAttribute('src');image.classList.add('hidden');}
    $('story-viewer')?.classList.add('hidden');
    activeStory=null;
  }
  async function loadReplies(currentUserId, revision) {
    const out=$('story-replies-list');
    if(!out)return;
    const ownStories=stories.filter(s=>s.user_id===currentUserId).map(s=>s.id);
    if(!ownStories.length){out.innerHTML='<p class="story-empty">Your story replies will appear here.</p>';return;}
    const {data,error}=await client.from('social_story_replies').select('id,story_id,sender_id,body,created_at').in('story_id',ownStories).order('created_at',{ascending:false}).limit(20);
    if(revision!==loadRevision||user?.id!==currentUserId)return;
    if(error){out.innerHTML='<p class="story-empty">Replies could not be loaded.</p>';return;}
    if(!data?.length){out.innerHTML='<p class="story-empty">No story replies yet.</p>';return;}
    const senderIds=[...new Set(data.map(r=>r.sender_id))];
    const {data:profiles}=await client.from('profiles').select('user_id,display_name,username').in('user_id',senderIds);
    if(revision!==loadRevision||user?.id!==currentUserId)return;
    const map=new Map((profiles||[]).map(p=>[p.user_id,p]));
    out.innerHTML=data.map(reply=>{
      const p=map.get(reply.sender_id);
      return '<button type="button" class="story-reply-row" data-story-open="'+safe(reply.story_id)+'"><span class="story-reply-avatar">'+safe((p?.display_name||p?.username||'P').slice(0,1).toUpperCase())+'</span><span class="story-reply-copy"><strong>'+safe(p?.display_name||p?.username||'Pvt App member')+'</strong><span>'+safe(reply.body)+'</span><small>'+safe(new Date(reply.created_at).toLocaleString())+'</small></span><i class="fa-solid fa-chevron-right"></i></button>';
    }).join('');
  }
  async function loadStories() {
    const revision=++loadRevision;
    const accountId=user?.id;
    const out=$('story-list');
    const replies=$('story-replies-list');
    if(!out)return;
    if(!accountId){out.innerHTML='<p class="story-empty">Sign in to see private stories.</p>';if(replies)replies.innerHTML='<p class="story-empty">Sign in to view replies.</p>';return;}
    out.innerHTML='<p class="story-empty">Loading stories…</p>';
    const {data,error}=await client.from('social_stories')
      .select('id,user_id,media_path,media_type,caption,audience,created_at,expires_at')
      .gt('expires_at',new Date().toISOString())
      .order('created_at',{ascending:false}).limit(60);
    if(revision!==loadRevision||user?.id!==accountId)return;
    if(error){out.innerHTML='<p class="story-empty">Stories could not be loaded. '+safe(error.message)+'</p>';return;}
    stories=data||[];
    if(!stories.length){out.innerHTML='<p class="story-empty">No active stories yet. Share the first one.</p>';await loadReplies(accountId,revision);return;}
    const ids=[...new Set(stories.map(s=>s.user_id))];
    const {data:profiles}=await client.from('profiles').select('user_id,display_name,username').in('user_id',ids);
    if(revision!==loadRevision||user?.id!==accountId)return;
    const map=new Map((profiles||[]).map(p=>[p.user_id,p]));
    out.innerHTML=stories.map(story=>{
      const p=map.get(story.user_id),own=story.user_id===user.id;
      const name=own?'Your story':(p?.display_name||p?.username||'Pvt App member');
      const initial=(p?.display_name||p?.username||'P').slice(0,1).toUpperCase();
      return '<button type="button" class="story-bubble '+(own?'is-own':'')+'" data-story-id="'+safe(story.id)+'"><span class="story-ring"><span>'+safe(initial)+'</span></span><small>'+safe(name)+'</small></button>';
    }).join('');
    await loadReplies(accountId,revision);
  }
  async function uploadStory() {
    if(busy)return;
    const input=$('story-file-input'),file=input?.files?.[0];
    if(!file)return;
    const accountId=user?.id;
    if(!accountId){status('Sign in before sharing a story.',true);input.value='';return;}
    const imageTypes=['image/jpeg','image/png','image/webp','image/gif'];
    const videoTypes=['video/mp4','video/webm'];
    if(!imageTypes.includes(file.type)&&!videoTypes.includes(file.type)){status('Choose a JPG, PNG, WEBP, GIF, MP4 or WEBM file.',true);input.value='';return;}
    if(file.size>50*1024*1024){status('Story file must be 50 MB or smaller.',true);input.value='';return;}
    busy=true;
    const button=$('story-add-button');if(button)button.disabled=true;
    status('Uploading your story…');
    const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm'})[file.type];
    const path=accountId+'/'+crypto.randomUUID()+'.'+ext;
    let uploaded=false;
    try{
      const {error:uploadError}=await client.storage.from('social-media').upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError)throw uploadError;
      uploaded=true;
      if(user?.id!==accountId)throw new Error('Account changed during upload. Please try again.');
      const caption=$('story-caption-input')?.value.trim()||'';
      const audience=$('story-audience')?.value||'friends';
      const {error}=await client.from('social_stories').insert({user_id:accountId,media_path:path,media_type:file.type.startsWith('video/')?'video':'image',caption,audience});
      if(error)throw error;
      if(user?.id!==accountId)return;
      if($('story-caption-input'))$('story-caption-input').value='';
      status('Story shared. It will expire automatically after 24 hours.');
      await loadStories();
    }catch(error){
      if(uploaded)await client.storage.from('social-media').remove([path]);
      status(error.message||'Story upload failed.',true);
    }finally{
      input.value='';busy=false;if(button)button.disabled=false;
    }
  }

  async function loadStoryViews(story,accountId){
    const heading=$('story-views-heading'),out=$('story-views-list');
    if(!heading||!out)return;
    heading.textContent='Loading viewers…';out.innerHTML='';
    const {data,error}=await client.from('social_story_views').select('viewer_id,viewed_at').eq('story_id',story.id);
    if(user?.id!==accountId||activeStory?.id!==story.id)return;
    if(error){heading.textContent='Viewers unavailable';out.innerHTML='<p class="story-empty">Story viewers could not be loaded.</p>';return;}
    const uniqueRows=[...new Map((data||[]).filter(row=>row.viewer_id!==accountId).map(row=>[row.viewer_id,row])).values()];
    const ids=uniqueRows.map(row=>row.viewer_id);
    heading.textContent='Seen by '+ids.length;
    if(!ids.length){out.innerHTML='<p class="story-empty">Abhi kisi ne story nahi dekhi.</p>';return;}
    const {data:profiles,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    if(user?.id!==accountId||activeStory?.id!==story.id)return;
    if(profileError){out.innerHTML='<p class="story-empty">Viewer names could not be loaded.</p>';return;}
    const map=new Map((profiles||[]).map(p=>[p.user_id,p]));
    out.innerHTML=uniqueRows.map(row=>{const p=map.get(row.viewer_id);const name=p?.display_name||p?.username||'Pvt App member';const avatar=p?.avatar_url||'';const viewed=row.viewed_at?new Date(row.viewed_at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';return '<div class="story-viewer-row">'+(avatar?'<img src="'+safe(avatar)+'" alt="" loading="lazy">':'<span class="story-viewer-initial">'+safe(name.slice(0,1).toUpperCase())+'</span>')+'<span><strong>'+safe(name)+'</strong><small>@'+safe(p?.username||'member')+(viewed?' · '+safe(viewed):'')+'</small></span></div>';}).join('');
  }
  async function openStory(story) {
    if(!story||!user)return;
    const accountId=user.id;
    activeStory=story;
    const viewer=$('story-viewer');
    const owner=story.user_id===accountId;
    const {data,error}=await client.storage.from('social-media').createSignedUrl(story.media_path,600);
    if(user?.id!==accountId||activeStory?.id!==story.id)return;
    if(error){status('Story media could not be opened.',true);return;}
    $('story-owner').textContent=owner?'Your story':'Private story';
    $('story-caption').textContent=story.caption||'';
    $('story-delete').classList.toggle('hidden',!owner);
    const viewsPanel=$('story-views-panel');
    if(viewsPanel){
      viewsPanel.classList.toggle('hidden',!owner);
      if(owner)await loadStoryViews(story,accountId);
    }
    $('story-reply-form').classList.toggle('hidden',owner);
    $('story-reactions').classList.toggle('hidden',owner);
    const image=$('story-image'),video=$('story-video');
    if(story.media_type==='video'){
      image.classList.add('hidden');
      video.src=data.signedUrl;video.classList.remove('hidden');video.load();
      try{await video.play();}catch(_){}
    }else{
      video.pause();video.removeAttribute('src');video.load();video.classList.add('hidden');
      image.src=data.signedUrl;image.classList.remove('hidden');
    }
    viewer.classList.remove('hidden');
    if(!owner){
      const {error:viewError}=await client.from('social_story_views').insert({story_id:story.id,viewer_id:user.id});
      if(viewError&&viewError.code!=='23505')console.warn('Story view:',viewError.message);
    }
  }
  async function sendReply(event) {
    event.preventDefault();
    const accountId=user?.id;
    if(!activeStory||!accountId||activeStory.user_id===accountId)return;
    const storyId=activeStory.id;
    const input=$('story-reply-input'),body=input.value.trim();
    if(!body||body.length>500)return;
    const button=$('story-reply-send');button.disabled=true;
    const {error}=await client.from('social_story_replies').insert({story_id:storyId,sender_id:accountId,body});
    if(user?.id!==accountId)return;
    if(error)status(error.message||'Reply could not be sent.',true);
    else{input.value='';status('Reply sent privately to the story owner.');}
    button.disabled=false;
  }
  async function reactToStory(reaction) {
    const accountId=user?.id,storyId=activeStory?.id;
    if(!storyId||!accountId)return;
    const {error:removeError}=await client.from('social_story_reactions').delete().eq('story_id',storyId).eq('user_id',accountId);
    if(user?.id!==accountId||activeStory?.id!==storyId)return;
    if(removeError){status(removeError.message,true);return;}
    const {error}=await client.from('social_story_reactions').insert({story_id:storyId,user_id:accountId,reaction});
    if(user?.id!==accountId||activeStory?.id!==storyId)return;
    if(error)status(error.message||'Reaction could not be sent.',true);
    else status('Reaction sent.');
  }
  async function deleteStory() {
    const accountId=user?.id;
    if(!activeStory||activeStory.user_id!==accountId)return;
    if(!window.confirm('Delete this story?'))return;
    const story=activeStory;
    const {error}=await client.from('social_stories').delete().eq('id',story.id).eq('user_id',user.id);
    if(error){if(user?.id===accountId)status(error.message||'Story could not be deleted.',true);return;}
    if(user?.id!==accountId)return;
    await client.storage.from('social-media').remove([story.media_path]);
    closeViewer();status('Story deleted.');await loadStories();
  }
  function init() {
    if(!client||!$('story-list'))return;
    $('story-add-button')?.addEventListener('click',()=>{if(!user){status('Sign in to share a story.',true);return;}$('story-file-input')?.click();});
    $('story-file-input')?.addEventListener('change',uploadStory);
    $('story-reply-form')?.addEventListener('submit',sendReply);
    $('story-close')?.addEventListener('click',closeViewer);
    $('story-delete')?.addEventListener('click',deleteStory);
    $('story-reactions')?.addEventListener('click',event=>{
      const button=event.target.closest('[data-story-reaction]');
      if(button)reactToStory(button.dataset.storyReaction);
    });
    $('story-list')?.addEventListener('click',event=>{
      const button=event.target.closest('[data-story-id]');
      if(button)openStory(stories.find(s=>s.id===button.dataset.storyId));
    });
    $('story-replies-list')?.addEventListener('click',event=>{
      const button=event.target.closest('[data-story-open]');
      if(button)openStory(stories.find(s=>s.id===button.dataset.storyOpen));
    });
    $('story-viewer')?.addEventListener('click',event=>{if(event.target.id==='story-viewer')closeViewer();});
    let authEventReceived=false;
    client.auth.onAuthStateChange((_event,session)=>{
      authEventReceived=true;
      const nextUser=session?.user||null;
      if(user?.id!==nextUser?.id)closeViewer();
      user=nextUser;
      window.setTimeout(loadStories,0);
    });
    client.auth.getSession().then(({data,error})=>{
      if(error){status('Could not read sign-in state.',true);return;}
      // An auth event is authoritative; do not let a slower initial session read overwrite it.
      if(!authEventReceived){user=data.session?.user||null;loadStories();}
    });
    window.addEventListener('pvt:friend-removed',loadStories);
    window.addEventListener('focus',loadStories);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadStories();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();