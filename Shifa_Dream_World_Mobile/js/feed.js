(() => {
  'use strict';
  const URL='https://xarulqxfxyytusctiski.supabase.co';
  const KEY='sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const client=window.pvtSupabaseClient||(window.supabase?.createClient?window.supabase.createClient(URL,KEY):null);
  const $=id=>document.getElementById(id);
  const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fallback='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#39265b"/><circle cx="40" cy="30" r="13" fill="#d9c5ff"/><path d="M14 76c2-18 12-27 26-27s24 9 26 27" fill="#d9c5ff"/></svg>');
  let user=null,stories=[],activeStory=null,postCache=new Map();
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
    stories=data||[];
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
  async function renderPosts(targetId,isReel=false,hashtag=null){
    const target=$(targetId);if(!target)return;
    if(!user){target.innerHTML='<div class="pvt-feed-loading">Sign in to see posts.</div>';return;}
    target.innerHTML='<div class="pvt-feed-loading">Loading…</div>';
    let query=client.from('social_posts').select('id,user_id,caption,media_path,media_type,is_reel,visibility,created_at').eq('is_reel',isReel).order('created_at',{ascending:false}).limit(24);
    if(hashtag)query=query.ilike('caption','%#'+hashtag+'%');
    const {data:posts,error}=await query;
    if(error){target.innerHTML='<div class="pvt-feed-empty"><i class="fa-solid fa-sparkles"></i><strong>Posts and Reels could not be loaded. Please try again.</strong><span>Check your connection and try loading the feed again.</span></div>';return;}
    if(!posts?.length){target.innerHTML='<div class="pvt-feed-empty"><i class="fa-regular fa-images"></i><strong>'+(isReel?'No Reels yet':'No posts yet')+'</strong><span>'+(isReel?'Short videos shared by your community will appear here.':'Follow your community and share your first moment.')+'</span></div>';return;}
    const ids=[...new Set(posts.map(p=>p.user_id))],postIds=posts.map(p=>p.id);
    const [profilesResult,likesResult,savedResult]=await Promise.all([
      client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids),
      client.from('social_post_likes').select('post_id,user_id').in('post_id',postIds),
      client.from('social_saved_posts').select('post_id').eq('user_id',user.id).in('post_id',postIds)
    ]);
    const profileMap=new Map((profilesResult.data||[]).map(p=>[p.user_id,p]));
    const likes=likesResult.data||[],saved=new Set((savedResult.data||[]).map(x=>x.post_id));
    const cards=await Promise.all(posts.map(async post=>{
      const p=profileMap.get(post.user_id)||{},own=post.user_id===user.id,liked=likes.some(x=>x.post_id===post.id&&x.user_id===user.id);
      let media='';try{media=await signedUrl(post.media_path);}catch{}
      const mediaMarkup=media?(post.media_type==='video'?'<video class="pvt-post-media" src="'+safe(media)+'" controls playsinline preload="metadata"></video>':'<img class="pvt-post-media" src="'+safe(media)+'" alt="Post image" loading="lazy">'):'<div class="pvt-post-media-missing">Media unavailable</div>';
      postCache.set(post.id,post);
      return '<article class="pvt-post-card" data-post-card="'+safe(post.id)+'"><header class="pvt-post-author"><img src="'+safe(p.avatar_url||fallback)+'" alt=""><span><strong>'+safe(p.display_name||'Pvt App member')+'</strong><small>@'+safe(p.username||'member')+' · '+relativeTime(post.created_at)+'</small></span>'+(own?'<span class="pvt-post-own">You</span>':'')+'</header>'+mediaMarkup+(post.caption?'<p class="pvt-post-caption">'+renderCaption(post.caption)+'</p>':'')+'<div class="pvt-post-actions"><button type="button" class="'+(liked?'is-liked':'')+'" data-post-like="'+safe(post.id)+'"><i class="'+(liked?'fa-solid':'fa-regular')+' fa-heart"></i> '+likes.filter(x=>x.post_id===post.id).length+'</button><button type="button" data-post-comment="'+safe(post.id)+'"><i class="fa-regular fa-comment"></i> Comment</button><button type="button" data-post-share="'+safe(post.id)+'"><i class="fa-regular fa-paper-plane"></i> Share</button><button type="button" class="'+(saved.has(post.id)?'is-saved':'')+'" data-post-save="'+safe(post.id)+'" aria-label="Save post"><i class="'+(saved.has(post.id)?'fa-solid':'fa-regular')+' fa-bookmark"></i></button></div></article>';
    }));
    target.innerHTML=cards.join('');
  }
  async function loadProfileGrid(kind='posts'){
    const grid=$('social-profile-grid');if(!grid||!user)return;
    if(kind==='tagged'){grid.innerHTML='<div class="pvt-profile-empty"><i class="fa-solid fa-user-tag"></i><strong>No tagged posts</strong><span>Posts you are tagged in will appear here.</span></div>';return;}
    const {data,error}=await client.from('social_posts').select('id,media_path,media_type,is_reel,created_at').eq('user_id',user.id).eq('is_reel',kind==='reels').order('created_at',{ascending:false}).limit(30);
    if(error||!data?.length){grid.innerHTML='<div class="pvt-profile-empty"><i class="'+(kind==='reels'?'fa-solid fa-clapperboard':'fa-regular fa-images')+'"></i><strong>'+(kind==='reels'?'No reels yet':'No posts yet')+'</strong><span>'+(kind==='reels'?'Your short videos will appear here.':'Share a photo or video to start your profile grid.')+'</span></div>';return;}
    const items=await Promise.all(data.map(async post=>{let url='';try{url=await signedUrl(post.media_path);}catch{}return url?'<button type="button" class="pvt-profile-grid-item" data-profile-media="'+safe(post.id)+'">'+(post.media_type==='video'?'<video src="'+safe(url)+'" muted playsinline preload="metadata"></video>':'<img src="'+safe(url)+'" alt="Your post" loading="lazy">')+(post.media_type==='video'?'<i class="fa-solid fa-play"></i>':'')+'</button>':'';}));
    grid.innerHTML=items.filter(Boolean).join('')||'<div class="pvt-profile-empty"><strong>Media unavailable</strong></div>';
  }
  window.pvtSocialLoadProfileGrid=loadProfileGrid;
  async function loadFeed(){await Promise.all([loadStories(),renderPosts('feed-post-list',false)]);}
  async function loadReels(){await renderPosts('feed-reels-list',true);}
  async function createPost(event){
    event.preventDefault();if(!user)return;
    const form=event.currentTarget,button=form.querySelector('button[type=submit]'),file=form.elements.media.files?.[0];
    button.disabled=true;statusMessage('feed-create-status','Uploading…');
    let uploaded=null;
    try{
      uploaded=await uploadMedia(file);
      if(form.elements.is_reel.checked&&uploaded.type!=='video')throw new Error('Reel ke liye video file select karo.');
      const {error}=await client.from('social_posts').insert({user_id:user.id,caption:form.elements.caption.value.trim(),media_path:uploaded.path,media_type:uploaded.type,is_reel:form.elements.is_reel.checked,visibility:form.elements.visibility.value});
      if(error)throw error;
      form.reset();hideModal('feed-create-modal');notice('Post shared successfully.');await loadFeed();await loadReels();
    }catch(error){if(uploaded)await client.storage.from('social-media').remove([uploaded.path]);statusMessage('feed-create-status',error.message||'Post share nahi ho saki.');}
    finally{button.disabled=false;}
  }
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
      await client.from('social_story_views').insert({story_id:id,viewer_id:user.id});
    }catch(error){notice(error.message||'Story open nahi ho saki.');}
  }
  async function reactToStory(reaction){
    if(!activeStory||!user)return;
    const removed=await client.from('social_story_reactions').delete().eq('story_id',activeStory.id).eq('user_id',user.id);
    if(removed.error){notice(removed.error.message||'Reaction update nahi hui.');return;}
    const {error}=await client.from('social_story_reactions').insert({story_id:activeStory.id,user_id:user.id,reaction});
    if(error)notice(error.message||'Reaction send nahi hui.');else notice('Story reaction sent.');
  }
  async function toggleLike(id){
    const button=document.querySelector('[data-post-like="'+CSS.escape(id)+'"]');if(!button)return;
    const liked=button.classList.contains('is-liked');
    const result=liked?await client.from('social_post_likes').delete().eq('post_id',id).eq('user_id',user.id):await client.from('social_post_likes').insert({post_id:id,user_id:user.id});
    if(result.error){notice(result.error.message||'Like update nahi hua.');return;}
    await renderPosts('feed-post-list',false);await renderPosts('feed-reels-list',true);
  }
  let activeCommentPost=null,replyParentId=null;
  async function loadComments(){
    const modal=$('pvt-comments-modal'),list=$('pvt-comments-list');if(!modal||!list||!activeCommentPost)return;
    list.innerHTML='<p class="pvt-feed-loading">Loading comments…</p>';
    const {data:comments,error}=await client.from('social_post_comments').select('id,user_id,body,parent_comment_id,created_at').eq('post_id',activeCommentPost).order('created_at',{ascending:true}).limit(150);
    if(error){list.innerHTML='<p class="pvt-feed-loading">Comments could not be loaded.</p>';return;}
    if(!comments?.length){list.innerHTML='<p class="pvt-feed-loading">No comments yet. Start the conversation.</p>';return;}
    const ids=[...new Set(comments.map(x=>x.user_id))],{data:profiles}=await client.from('profiles').select('user_id,username,display_name,avatar_url').in('user_id',ids);
    const profileMap=new Map((profiles||[]).map(p=>[p.user_id,p]));
    const roots=comments.filter(x=>!x.parent_comment_id),children=new Map();
    comments.filter(x=>x.parent_comment_id).forEach(x=>{const arr=children.get(x.parent_comment_id)||[];arr.push(x);children.set(x.parent_comment_id,arr);});
    const renderOne=x=>{const p=profileMap.get(x.user_id)||{};return '<article class="pvt-comment-row"><div><strong>'+safe(p.display_name||'Pvt App member')+'</strong> <small>@'+safe(p.username||'member')+'</small></div><p>'+safe(x.body)+'</p><button type="button" class="social-action secondary" data-reply-comment="'+safe(x.id)+'">Reply</button></article>';};
    list.innerHTML=roots.map(root=>renderOne(root)+(children.get(root.id)||[]).map(reply=>'<div class="pvt-comment-reply">'+renderOne(reply)+'</div>').join('')).join('');
  }
  async function addComment(id,parentId=null){
    if(!user){notice('Pehle sign in karo.');return;}
    activeCommentPost=id;replyParentId=parentId;
    let modal=$('pvt-comments-modal');
    if(!modal){modal=document.createElement('section');modal.id='pvt-comments-modal';modal.className='social-panel';modal.style.cssText='position:fixed;inset:12px;z-index:10060;overflow:auto;max-width:620px;margin:auto;max-height:calc(100dvh - 24px);box-shadow:0 24px 80px #0009';document.body.appendChild(modal);}
    modal.classList.remove('hidden');
    modal.innerHTML='<div class="flex items-center justify-between"><strong class="text-lg">Comments</strong><button type="button" id="pvt-comments-close" class="social-action secondary">Close</button></div><div id="pvt-comments-list" class="space-y-3 py-4"></div><form id="pvt-comment-form" class="space-y-2"><p id="pvt-comment-reply-label" class="text-xs social-muted">'+(parentId?'Replying to a comment':'Add a comment')+'</p><textarea name="body" maxlength="1200" required placeholder="Write a comment…" class="w-full rounded-xl p-3 text-sm" rows="3"></textarea><div class="flex justify-end"><button type="submit" class="social-primary">Send comment</button></div></form>';
    $('pvt-comments-close')?.addEventListener('click',()=>modal.classList.add('hidden'),{once:true});
    $('pvt-comment-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type=submit]'),body=form.elements.body.value.trim();if(!body)return;
      button.disabled=true;
      const {error}=await client.from('social_post_comments').insert({post_id:activeCommentPost,user_id:user.id,body,parent_comment_id:replyParentId});
      button.disabled=false;
      if(error){notice(error.message||'Comment send nahi hua.');return;}
      replyParentId=null;form.reset();$('pvt-comment-reply-label').textContent='Add a comment';notice('Comment added.');await loadComments();
    });
    $('pvt-comments-list')?.addEventListener('click',event=>{const reply=event.target.closest('[data-reply-comment]');if(reply){replyParentId=reply.dataset.replyComment;$('pvt-comment-reply-label').textContent='Replying to a comment';$('pvt-comment-form textarea')?.focus();}});
    await loadComments();
  }
  async function toggleSave(id){
    const exists=await client.from('social_saved_posts').select('post_id').eq('post_id',id).eq('user_id',user.id).maybeSingle();
    if(exists.error){notice(exists.error.message);return;}
    const result=exists.data?await client.from('social_saved_posts').delete().eq('post_id',id).eq('user_id',user.id):await client.from('social_saved_posts').insert({post_id:id,user_id:user.id});
    if(result.error)notice(result.error.message);else{notice(exists.data?'Post removed from saved':'Post saved');await renderPosts('feed-post-list',false);}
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
  async function sharePost(id){
    const post=postCache.get(id);if(!post)return;
    const p=await client.from('profiles').select('username').eq('user_id',post.user_id).maybeSingle();
    const text='Check out this post on Pvt App'+(p.data?.username?' from @'+p.data.username:'')+'.';
    try{if(navigator.share)await navigator.share({title:'Pvt App post',text});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);notice('Post details copied.');}else notice(text);}catch(error){if(error?.name!=='AbortError')notice('Share nahi ho saka.');}
  }
  function bind(){
    document.querySelectorAll('[data-profile-follow-list]').forEach(button=>button.addEventListener('click',()=>{showModal('social-follow-list-modal');loadFollowList(button.dataset.profileFollowList);}));
    $('social-follow-list-close')?.addEventListener('click',()=>hideModal('social-follow-list-modal'));
    $('social-manage-close-friends')?.addEventListener('click',()=>{if(!user){notice('Pehle sign in karo.');return;}showModal('social-close-friends-modal');loadCloseFriends();});
    $('social-close-friends-close')?.addEventListener('click',()=>hideModal('social-close-friends-modal'));
    $('social-close-friends-save')?.addEventListener('click',saveCloseFriends);
    $('feed-create-post')?.addEventListener('click',()=>{if(!user){notice('Pehle account sign in karo.');return;}showModal('feed-create-modal');});
    $('social-profile-add-story')?.addEventListener('click',()=>{if(!user){notice('Pehle sign in karo.');return;}showModal('feed-story-modal');});
    $('feed-create-close')?.addEventListener('click',()=>hideModal('feed-create-modal'));
    $('feed-story-close')?.addEventListener('click',()=>hideModal('feed-story-modal'));
    $('feed-story-viewer-close')?.addEventListener('click',()=>{$('feed-story-viewer')?.classList.add('hidden');$('feed-story-viewer-content').innerHTML='';activeStory=null;});
    $('feed-create-form')?.addEventListener('submit',createPost);
    $('feed-story-form')?.addEventListener('submit',createStory);
    $('feed-story-viewer')?.addEventListener('click',e=>{const button=e.target.closest('[data-story-reaction]');if(button)reactToStory(button.dataset.storyReaction);});
    document.addEventListener('click',e=>{
      const story=e.target.closest('[data-open-story]');if(story)openStory(story.dataset.openStory);
      const gridItem=e.target.closest('[data-profile-media]');if(gridItem){const card=gridItem;const video=card.querySelector('video');if(video){video.controls=true;video.play().catch(()=>{});}else{const img=card.querySelector('img');if(img)window.open(img.src,'_blank','noopener');}}
      const hashtag=e.target.closest('[data-caption-hashtag]');if(hashtag){renderPosts('feed-post-list',false,hashtag.dataset.captionHashtag);return;}
      const mention=e.target.closest('[data-caption-mention]');if(mention){window.dispatchEvent(new CustomEvent('pvt:open-profile',{detail:{username:mention.dataset.captionMention}}));return;}
      const like=e.target.closest('[data-post-like]');if(like)toggleLike(like.dataset.postLike);
      const comment=e.target.closest('[data-post-comment]');if(comment)addComment(comment.dataset.postComment);
      const share=e.target.closest('[data-post-share]');if(share)sharePost(share.dataset.postShare);
      const save=e.target.closest('[data-post-save]');if(save)toggleSave(save.dataset.postSave);
    });
    document.addEventListener('pvt:tab-changed',e=>{if(e.detail.tab==='home')loadFeed();if(e.detail.tab==='reels')loadReels();});
  }
  async function onSession(session){user=session?.user||null;if(user){await loadFeed();await loadReels();}else{stories=[];postCache.clear();if($('feed-story-rail'))$('feed-story-rail').innerHTML='<p class="pvt-feed-loading">Sign in to see stories.</p>';if($('feed-post-list'))$('feed-post-list').innerHTML='<p class="pvt-feed-loading">Sign in to see your feed.</p>';}}
  function init(){if(!client)return;bind();client.auth.getSession().then(({data})=>onSession(data.session));client.auth.onAuthStateChange((_event,session)=>window.setTimeout(()=>onSession(session),0));}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();