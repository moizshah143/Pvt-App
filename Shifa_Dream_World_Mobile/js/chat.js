(() => {
  'use strict';
  const SUPABASE_URL = 'https://xarulqxfxyytusctiski.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_FRIEND_PRESENCE_CHANNELS = 20;
  const $ = (id) => document.getElementById(id);
  const client = window.supabase?.createClient
    ? (window.pvtSupabaseClient || (window.pvtSupabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)))
    : null;

  let user = null;
  let sessionRevision = 0;
  let activeRoom = null;
  let roomList = [];
  let messageChannel = null;
  let presenceChannel = null;
  let typingTimer = null;
  let typingStopTimer = null;
  let draftSaveTimer = null;
  let typingUsers = new Set();
  let roomMessages = [];
  let messageRenderVersion = 0;
  let messageFetchVersion = 0;
  let roomReactions = [];
  let roomAttachments = [];
  let roomBookmarks = [];
  let roomPins = [];
  let roomMessageViews = [];
  let roomReceipts = [];
  let messageExpiryTimer = null;
  let realtimeRefreshTimer = null;
  let realtimeReconnectTimer = null;
  let realtimeReconnectAttempts = 0;
  let viewOnceNextImage = false;
  let viewOnceCloseTimer = null;
  let groupItems = [];
  let groupVotes = [];
  let activeThreadId = null;
  let selectedMessageIds = new Set();
  let senderProfiles = new Map();
  let groupMemberRoles = new Map();
  let sending = false;
  let imageSending = false;
  let searchTerm = '';
  let searchFilter = 'all';
  let searchDateFilter = 'any';
  let inboxFilter = 'all';
  let pinnedRoomIds = new Set();
  let replyingTo = null;
  let passwordRecovery = false;
  let mediaRecorder = null;
  let audioStream = null;
  let voiceChunks = [];
  let voiceStartedAt = 0;
  let voiceTimer = null;
  let pendingVoiceBlob = null;
  let pendingVoiceDuration = 0;
  let pendingVoiceMime = '';
  let discardCurrentRecording = false;
  let pendingVoiceUrl = '';
  let notificationSettings = null;
  let vipContacts = [];
  let vipProfiles = [];
  let privacySettings = null;
  let ownPrivacyPresenceChannel = null;
  let privacyChangesChannel = null;
  let friendPrivacyPresenceChannels = new Map();
  const signedMediaUrlCache = new Map();

  const authPanel = $('chat-auth');
  const roomPanel = $('chat-room-panel');
  const messagesEl = $('chat-messages');
  const chatStatus = $('chat-status');
  const chatError = $('chat-error');
  const chatRoomList = $('chat-room-list');

  function safe(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    })[ch]);
  }
  function notify(message, error = false) {
    if (chatError) {
      chatError.textContent = message;
      chatError.classList.toggle('is-error', error);
      chatError.classList.remove('hidden');
      window.clearTimeout(notify.timer);
      notify.timer = window.setTimeout(() => chatError.classList.add('hidden'), 4500);
    }
    if (typeof window.toast === 'function') window.toast(message);
  }
  function setStatus(message) {
    if (!chatStatus) return;
    const text = String(message ?? '').trim();
    chatStatus.textContent = text;
    const informational = text.startsWith('Connected') || text.startsWith('Messages are private') || text.startsWith('Group messages are private');
    chatStatus.classList.toggle('is-visible', Boolean(text) && !informational);
    chatStatus.setAttribute('aria-live', informational ? 'off' : 'polite');
  }
  function showAuth() {
    authPanel?.classList.remove('hidden');
    roomPanel?.classList.add('hidden');
    $('chat-user-bar')?.classList.add('hidden');
    if (chatRoomList) chatRoomList.innerHTML = '';
    disconnectChannels();
  }
  function showApp() {
    authPanel?.classList.add('hidden');
    roomPanel?.classList.remove('hidden');
    $('chat-user-bar')?.classList.remove('hidden');
    $('chat-user-email').textContent = user?.email || '';
  }
  function disconnectChannels() {
    if(messageExpiryTimer)window.clearTimeout(messageExpiryTimer);
    messageExpiryTimer=null;
    if(realtimeRefreshTimer)window.clearTimeout(realtimeRefreshTimer);
    if(realtimeReconnectTimer)window.clearTimeout(realtimeReconnectTimer);
    realtimeRefreshTimer=null;realtimeReconnectTimer=null;
    if (messageChannel) client?.removeChannel(messageChannel);
    if (presenceChannel) client?.removeChannel(presenceChannel);
    messageChannel = null;
    presenceChannel = null;
    typingUsers.clear();
  }
  function stopPrivacyPresence(){
    if(ownPrivacyPresenceChannel)client?.removeChannel(ownPrivacyPresenceChannel);
    ownPrivacyPresenceChannel=null;
    for(const channel of friendPrivacyPresenceChannels.values())client?.removeChannel(channel);
    friendPrivacyPresenceChannels.clear();
    if(privacyChangesChannel)client?.removeChannel(privacyChangesChannel);
    privacyChangesChannel=null;
  }
  function formatLastSeen(value){
    if(!value)return '';
    const date=new Date(value);
    if(Number.isNaN(date.getTime()))return '';
    const today=new Date().toDateString()===date.toDateString();
    return today?'Last seen '+formatTime(date):'Last seen '+new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(date);
  }
  function updateConversationPresence(){
    const el=$('chat-presence');if(!el||!activeRoom)return;
    if(activeRoom.roomType==='group'){el.textContent='Private to group members';return;}
    if(!activeRoom.peerId||(!activeRoom.presenceAllowed&&!activeRoom.lastSeenAllowed)){el.textContent='Private status';return;}
    if(activeRoom.presenceAllowed&&activeRoom.presenceOnline){el.textContent='Active now';return;}
    el.textContent=activeRoom.lastSeenAllowed?(formatLastSeen(activeRoom.lastSeenAt)||'Offline'):'Private status';
  }
  async function saveLastSeen(){
    if(!user||!client)return;
    const {error}=await client.from('user_last_seen').upsert({user_id:user.id,last_seen_at:new Date().toISOString()},{onConflict:'user_id'});
    if(error)console.warn('Last seen update:',error.message);
  }
  async function startOwnPrivacyPresence(){
    if(ownPrivacyPresenceChannel)client.removeChannel(ownPrivacyPresenceChannel);
    ownPrivacyPresenceChannel=null;
    if(!user||!privacySettings||privacySettings.online_status_visibility==='nobody')return;
    ownPrivacyPresenceChannel=client.channel('pvt-presence:'+user.id,{config:{private:true,presence:{key:user.id}}});
    ownPrivacyPresenceChannel.subscribe(async status=>{
      if(status==='SUBSCRIBED'){
        const {error}=await ownPrivacyPresenceChannel.track({online:true,online_at:new Date().toISOString()});
        if(error)console.warn('Presence track:',error.message);
      }
    });
  }
  async function refreshFriendPresence(){
    const peerIds=[...new Set(roomList.filter(r=>r.roomType==='direct'&&r.peerId).map(r=>r.peerId))];
    for(const channel of friendPrivacyPresenceChannels.values())client.removeChannel(channel);
    friendPrivacyPresenceChannels.clear();
    if(!peerIds.length){return;}
    const [settingsResult,lastSeenResult,friendResult]=await Promise.all([
      client.from('user_privacy_settings').select('user_id,online_status_visibility,last_seen_visibility').in('user_id',peerIds),
      client.from('user_last_seen').select('user_id,last_seen_at').in('user_id',peerIds),
      client.from('friendships').select('user_low,user_high').or('user_low.eq.'+user.id+',user_high.eq.'+user.id)
    ]);
    if(settingsResult.error)console.warn('Friend privacy settings:',settingsResult.error.message);
    if(lastSeenResult.error)console.warn('Friend last seen:',lastSeenResult.error.message);
    if(friendResult.error)console.warn('Friend presence access check:',friendResult.error.message);
    const settingsMap=new Map((settingsResult.data||[]).map(row=>[row.user_id,row]));
    const lastSeenMap=new Map((lastSeenResult.data||[]).map(row=>[row.user_id,row.last_seen_at]));
    const acceptedFriendIds=new Set((friendResult.data||[]).map(row=>row.user_low===user.id?row.user_high:row.user_low));
    const presencePriority=[...new Set(roomList.filter(r=>r.roomType==='direct'&&r.peerId).map(r=>r.peerId))];
    const prioritizedPeers=new Set(presencePriority.slice(0,MAX_FRIEND_PRESENCE_CHANNELS));
    if(activeRoom?.peerId)prioritizedPeers.add(activeRoom.peerId);
    for(const room of roomList){
      if(room.roomType!=='direct'||!room.peerId)continue;
      const settings=settingsMap.get(room.peerId);
      room.presenceAllowed=!!settings&&(settings.online_status_visibility==='everyone'||(settings.online_status_visibility==='friends'&&acceptedFriendIds.has(room.peerId)));
      room.presenceOnline=false;
      room.lastSeenAllowed=!!settings&&settings.last_seen_visibility!=='nobody';
      room.lastSeenAt=room.lastSeenAllowed?lastSeenMap.get(room.peerId)||null:null;
      if(!room.presenceAllowed||!prioritizedPeers.has(room.peerId))continue;
      if(friendPrivacyPresenceChannels.has(room.peerId))continue;
      const channel=client.channel('pvt-presence:'+room.peerId,{config:{private:true,presence:{key:user.id}}});
      channel.on('presence',{event:'sync'},()=>{
        const state=channel.presenceState();
        const online=Object.keys(state).length>0;
        roomList.filter(item=>item.peerId===room.peerId).forEach(item=>item.presenceOnline=online);
        if(activeRoom?.peerId===room.peerId)updateConversationPresence();
        renderRooms();
      }).on('presence',{event:'join'},()=>{
        roomList.filter(item=>item.peerId===room.peerId).forEach(item=>item.presenceOnline=true);
        if(activeRoom?.peerId===room.peerId)updateConversationPresence();renderRooms();
      }).on('presence',{event:'leave'},()=>{
        roomList.filter(item=>item.peerId===room.peerId).forEach(item=>{item.presenceOnline=false;if(item.lastSeenAllowed)item.lastSeenAt=new Date().toISOString();});
        if(activeRoom?.peerId===room.peerId)updateConversationPresence();renderRooms();
      }).subscribe(status=>{
        if(status==='SUBSCRIBED'){
          const online=Object.keys(channel.presenceState()).length>0;
          roomList.filter(item=>item.peerId===room.peerId).forEach(item=>item.presenceOnline=online);
          if(activeRoom?.peerId===room.peerId)updateConversationPresence();renderRooms();
        }
      });
      friendPrivacyPresenceChannels.set(room.peerId,channel);
    }
    if(!privacyChangesChannel){
      privacyChangesChannel=client.channel('privacy-settings:'+user.id)
        .on('postgres_changes',{event:'*',schema:'public',table:'user_privacy_settings'},payload=>{
          const changedId=payload.new?.user_id||payload.old?.user_id;
          if(roomList.some(item=>item.peerId===changedId))refreshFriendPresence();
        }).subscribe();
    }
  }
  async function loadPrivacySettings(){
    let {data,error}=await client.from('user_privacy_settings').select('*').eq('user_id',user.id).maybeSingle();
    if(error)throw error;
    if(!data){
      const created=await client.from('user_privacy_settings').insert({user_id:user.id}).select('*').single();
      if(created.error)throw created.error;
      data=created.data;
    }
    privacySettings=data;
    const last=await client.from('user_last_seen').upsert({user_id:user.id,last_seen_at:new Date().toISOString()},{onConflict:'user_id'});
    if(last.error)console.warn('Last seen init:',last.error.message);
    $('chat-online-visibility').value=data.online_status_visibility||'friends';
    $('chat-lastseen-visibility').value=data.last_seen_visibility||'friends';
    $('chat-read-receipts-enabled').value=data.read_receipts_enabled===false?'off':'on';
    $('chat-typing-enabled').value=data.typing_indicators_enabled===false?'off':'on';
    await startOwnPrivacyPresence();
  }
  async function savePrivacySettings(){
    await saveLastSeen();
    const typingWasEnabled=privacySettings?.typing_indicators_enabled!==false;
    const payload={user_id:user.id,online_status_visibility:$('chat-online-visibility').value,last_seen_visibility:$('chat-lastseen-visibility').value,read_receipts_enabled:$('chat-read-receipts-enabled').value==='on',typing_indicators_enabled:$('chat-typing-enabled').value==='on',updated_at:new Date().toISOString()};
    const {data,error}=await client.from('user_privacy_settings').upsert(payload,{onConflict:'user_id'}).select('*').single();
    if(error){notify(error.message||'Privacy settings save nahi huin.',true);return;}
    privacySettings=data;
    if(typingWasEnabled&&!data.typing_indicators_enabled&&messageChannel)await messageChannel.send({type:'broadcast',event:'typing',payload:{user_id:user.id,stopped:true}});
    if(!data.typing_indicators_enabled){typingUsers.clear();$('chat-typing').textContent='';}
    if(activeRoom)await markRead();
    await startOwnPrivacyPresence();
    await refreshFriendPresence();
    if(activeRoom)await loadRoomReadState();
    notify('Privacy settings save ho gayin.');
  }
  function formatTime(value) {
    return new Intl.DateTimeFormat(window.pvtI18n?.getLanguage()==='ur'?'ur-PK':'en-PK', {hour:'numeric', minute:'2-digit'}).format(new Date(value));
  }
  function formatDay(value) {
    return new Intl.DateTimeFormat(window.pvtI18n?.getLanguage()==='ur'?'ur-PK':'en-PK', {day:'numeric',month:'short',year:'numeric'}).format(new Date(value));
  }
  function loadPinnedRooms(){
    if(!user){pinnedRoomIds=new Set();return;}
    try{const saved=JSON.parse(localStorage.getItem('pvt-app-pinned-rooms:'+user.id)||'[]');pinnedRoomIds=new Set(Array.isArray(saved)?saved.filter(id=>typeof id==='string'):[]);}
    catch(_){pinnedRoomIds=new Set();}
  }
  function savePinnedRooms(){
    if(!user)return;
    try{localStorage.setItem('pvt-app-pinned-rooms:'+user.id,JSON.stringify([...pinnedRoomIds]));}
    catch(_){notify('Pinned chats device storage mein save nahi ho sake.',true);}
  }
  function setInboxFilter(filter){
    inboxFilter=['all','unread','pinned'].includes(filter)?filter:'all';
    document.querySelectorAll('[data-inbox-filter]').forEach(button=>{
      const active=button.dataset.inboxFilter===inboxFilter;
      button.classList.toggle('is-active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    renderRooms();
  }
  function togglePinnedRoom(roomId){
    if(!roomId)return;
    if(pinnedRoomIds.has(roomId))pinnedRoomIds.delete(roomId);else pinnedRoomIds.add(roomId);
    savePinnedRooms();renderRooms();
    notify(pinnedRoomIds.has(roomId)?'Chat pinned on this device.':'Chat unpinned.');
  }
  function renderRooms() {
    if (!chatRoomList) return;
    const term=($('chat-inbox-search')?.value||'').trim().toLowerCase();
    const visible=roomList.filter(room=>{
      const matchesTerm=[room.displayName,room.username,room.groupName,room.lastMessage].join(' ').toLowerCase().includes(term);
      if(!matchesTerm)return false;
      if(inboxFilter==='unread'&&!room.unreadCount)return false;
      if(inboxFilter==='pinned'&&!pinnedRoomIds.has(room.id))return false;
      return true;
    }).sort((a,b)=>{
      const pinDiff=Number(pinnedRoomIds.has(b.id))-Number(pinnedRoomIds.has(a.id));
      return pinDiff||new Date(b.lastMessageAt||b.createdAt||0)-new Date(a.lastMessageAt||a.createdAt||0);
    });
    chatRoomList.innerHTML=visible.length?visible.map(room=>{
      const label=room.roomType==='group'?(room.groupName||'Group chat'):room.displayName||room.username||'Friend';
      const preview=room.lastMessage||'Send a message';
      const groupAvatar=room.roomType==='group'&&room.groupAvatarPath?'<img src="'+safe(SUPABASE_URL+'/storage/v1/object/public/social-avatars/'+room.groupAvatarPath)+'" alt="" loading="lazy" decoding="async" fetchpriority="low">':'';
      const avatar=room.avatarUrl&&/^https:\/\//i.test(room.avatarUrl)?'<img src="'+safe(room.avatarUrl)+'" alt="" loading="lazy" decoding="async" fetchpriority="low">':groupAvatar|| (room.roomType==='group'?'<i class="fa-solid fa-user-group"></i>':safe((label.trim()[0]||'F').toUpperCase()));
      const presenceText=room.roomType==='direct'?(room.presenceAllowed&&room.presenceOnline?'Active now':formatLastSeen(room.lastSeenAt)):'';
      const onlineDot=room.roomType==='direct'&&room.presenceAllowed&&room.presenceOnline?'<i class="chat-online-dot" aria-label="Online"></i>':'';
      const isPinned=pinnedRoomIds.has(room.id);
      return '<div class="chat-inbox-row '+(activeRoom?.id===room.id?'selected':'')+'" data-room="'+safe(room.id)+'" role="group" tabindex="0" aria-label="Chat with '+safe(label)+'"><span class="chat-inbox-avatar">'+avatar+onlineDot+'</span><span class="chat-inbox-copy"><strong>'+safe(label)+'</strong><small>'+safe(preview)+'</small>'+(presenceText?'<small class="chat-presence-label '+(room.presenceOnline?'is-online':'')+'">'+safe(presenceText)+'</small>':'')+'</span><span class="chat-inbox-meta">'+(room.lastMessageAt?'<time>'+safe(formatTime(room.lastMessageAt))+'</time>':'')+(room.unreadCount?'<b class="chat-unread-count">'+(room.unreadCount>99?'99+':room.unreadCount)+'</b>':'')+'<button type="button" class="chat-room-pin '+(isPinned?'is-pinned':'')+'" data-pin-room="'+safe(room.id)+'" aria-label="'+(isPinned?'Unpin':'Pin')+' '+safe(label)+'" aria-pressed="'+String(isPinned)+'"><i class="fa-solid fa-thumbtack"></i></button></span></div>';
    }).join(''):'<p class="chat-inbox-no-results">'+(roomList.length?(inboxFilter==='unread'?'No unread chats.':inboxFilter==='pinned'?'No pinned chats yet.':'No conversations found.'):'No conversations yet.')+'</p>';
    $('chat-no-room')?.classList.toggle('hidden',roomList.length>0);
  }
  async function loadRooms() {
    const accountId=user?.id;
    if(!accountId)return;
    const isCurrent=()=>user?.id===accountId;
    const {data, error} = await client.from('room_members')
      .select('room_id, role, last_read_at, hidden_before, chat_rooms(id, created_at, invite_code, room_type, group_name, group_avatar_path, message_retention_seconds, slow_mode_seconds, require_approval, invite_ttl_hours)')
      .eq('user_id', accountId).order('joined_at', {ascending:false});
    if(!isCurrent())return;
    if (error) throw error;
    const valid=(data||[]).filter(row=>row.chat_rooms);
    const ids=valid.map(row=>row.room_id);
    // Inbox sync means incoming messages have reached this signed-in device, without marking them read.
    await markRoomMessagesDelivered(ids);
    if(!isCurrent())return;
    const memberRows=ids.length?(await client.from('room_members').select('room_id,user_id').in('room_id',ids).neq('user_id',accountId)).data||[]:[];
    if(!isCurrent())return;
    const friendIds=[...new Set(memberRows.map(m=>m.user_id))];
    const profiles=friendIds.length?(await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',friendIds)).data||[]:[];
    if(!isCurrent())return;
    const profileMap=new Map(profiles.map(p=>[p.user_id,p]));
    const nextRooms=await Promise.all(valid.map(async row=>{
      const isGroup=row.chat_rooms.room_type==='group';
      let unreadQuery=client.from('chat_messages').select('id',{count:'exact',head:true})
        .eq('room_id',row.room_id).neq('sender_id',accountId).is('deleted_at',null)
        .gt('created_at',row.last_read_at||row.chat_rooms.created_at)
        .or('expires_at.is.null,expires_at.gt.'+new Date().toISOString());
      if(row.hidden_before)unreadQuery=unreadQuery.gt('created_at',row.hidden_before);
      const [countResult,messageResult,unreadResult]=await Promise.all([
        isGroup?client.from('room_members').select('*',{count:'exact',head:true}).eq('room_id',row.room_id):Promise.resolve({count:2}),
        client.from('chat_messages').select('body,caption,created_at,deleted_at,expires_at,encryption_version').eq('room_id',row.room_id).is('thread_id',null).or('expires_at.is.null,expires_at.gt.'+new Date().toISOString()).order('created_at',{ascending:false}).limit(1).maybeSingle(),
        unreadQuery
      ]);
      const peer=profileMap.get(memberRows.find(m=>m.room_id===row.room_id)?.user_id);
      const last=messageResult.data;
      return {id:row.room_id,peerId:peer?.user_id||null,role:row.role,lastReadAt:row.last_read_at,createdAt:row.chat_rooms.created_at,inviteCode:row.chat_rooms.invite_code,roomType:row.chat_rooms.room_type||'invite',groupName:row.chat_rooms.group_name||'',groupAvatarPath:row.chat_rooms.group_avatar_path||null,messageRetentionSeconds:row.chat_rooms.message_retention_seconds||0,slowModeSeconds:row.chat_rooms.slow_mode_seconds||0,requireApproval:!!row.chat_rooms.require_approval,inviteTtlHours:row.chat_rooms.invite_ttl_hours||168,memberCount:isGroup?(countResult.count||1):2,displayName:peer?.display_name||peer?.username||'',username:peer?.username||'',avatarUrl:peer?.avatar_url||'',lastMessage:last?(last.deleted_at?'Message deleted':last.encryption_version===1?'🔒 Encrypted message':last.caption||last.body||'Sent an attachment'):'',lastMessageAt:last?.created_at||null,unreadCount:unreadResult.count||0};
    }));
    if(!isCurrent())return;
    roomList=nextRooms;
    if(activeRoom&&!roomList.some(r=>r.id===activeRoom.id)){activeRoom=null;disconnectChannels();}
    await refreshFriendPresence();
    if(!isCurrent())return;
    renderRooms();
    if(!activeRoom){$('chat-inbox-panel')?.classList.remove('hidden');$('chat-conversation')?.classList.add('hidden');}
    if(!roomList.length){activeRoom=null;disconnectChannels();$('chat-conversation')?.classList.add('hidden');}
  }
  async function openFriendChat(friendId) {
    if(!user){notify('Pehle Friends tab se sign in karo.',true);return;}
    if(!friendId){notify('Friend details nahi milin.',true);return;}
    try{
      const {data:roomId,error}=await client.rpc('create_or_get_friend_chat',{p_friend_id:friendId});
      if(error) throw error;
      await loadRooms();
      await flushOfflineTextQueue();
      await openRoom(roomId);
      if(typeof window.switchTab==='function') window.switchTab('chat');
      notify('Friend chat ready hai.');
    }catch(error){notify(error.message||'Friend chat open nahi hui.',true);}
  }
  let groupModalMode='create';
  async function getFriendProfiles(){
    const {data:links,error}=await client.from('friendships').select('user_low,user_high').or('user_low.eq.'+user.id+',user_high.eq.'+user.id);
    if(error) throw error;
    const ids=(links||[]).map(f=>f.user_low===user.id?f.user_high:f.user_low);
    if(!ids.length) return [];
    const {data,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    if(profileError) throw profileError;
    return data||[];
  }
  async function openGroupModal(mode='create'){
    if(!user) return;
    groupModalMode=mode;
    const modal=$('chat-group-modal');
    const nameWrap=$('chat-group-name-wrap');
    const title=$('chat-group-modal-title');
    const save=$('chat-group-save');
    const name=$('chat-group-name');
    if(!modal) return;
    const friends=await getFriendProfiles();
    let current=[];
    if(mode==='add' && activeRoom){
      const {data,error}=await client.from('room_members').select('user_id').eq('room_id',activeRoom.id);
      if(error) throw error;
      current=(data||[]).map(x=>x.user_id);
    }
    const available=friends.filter(p=>!current.includes(p.user_id));
    $('chat-group-friends').innerHTML=available.length?available.map(p=>'<label class="chat-group-option"><input type="checkbox" value="'+safe(p.user_id)+'"><span><strong>'+safe(p.display_name||p.username)+'</strong><small>@'+safe(p.username)+'</small></span></label>').join(''):'<p class="chat-empty-hint">Add karne ke liye koi available friend nahi.</p>';
    nameWrap.classList.toggle('hidden',mode!=='create');
    title.textContent=mode==='create'?'Create a group':'Add friends to group';
    save.textContent=mode==='create'?'Create group':'Add selected friends';
    name.value='';
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden','false');
  }
  function closeGroupModal(){
    $('chat-group-modal')?.classList.add('hidden');
    $('chat-group-modal')?.setAttribute('aria-hidden','true');
  }
  async function saveGroupModal(){
    const ids=Array.from($('chat-group-friends')?.querySelectorAll('input:checked')||[]).map(x=>x.value);
    if(groupModalMode==='create' && $('chat-group-name').value.trim().length<2){notify('Group ka naam kam az kam 2 characters ka rakho.',true);return;}
    if(!ids.length){notify('Kam az kam friends select karo.',true);return;}
    const button=$('chat-group-save');button.disabled=true;
    try{
      if(groupModalMode==='create'){
        const {data,error}=await client.rpc('create_group_chat',{p_name:$('chat-group-name').value.trim(),p_friend_ids:ids});
        if(error) throw error;
        await loadRooms();await openRoom(data);
        notify('Group create ho gaya!');
      }else{
        const {data,error}=await client.rpc('add_group_chat_members',{p_room_id:activeRoom.id,p_friend_ids:ids});
        if(error) throw error;
        await loadGroupDetails();await loadRooms();
        notify((data||0)+' friend(s) group mein add ho gaye.');
      }
      closeGroupModal();
    }catch(error){notify(error.message||'Group update nahi hua.',true);}
    finally{button.disabled=false;}
  }
  async function loadGroupDetails(){
    if(!activeRoom||activeRoom.roomType!=='group') return;
    const {data,error}=await client.from('room_members').select('user_id,role,joined_at').eq('room_id',activeRoom.id).order('joined_at',{ascending:true});
    if(error) throw error;
    const ids=(data||[]).map(m=>m.user_id);
    const {data:profiles,error:profileError}=await client.from('profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids);
    if(profileError) throw profileError;
    const owner=activeRoom.role==='owner';
    const manager=owner||activeRoom.role==='admin';
    groupMemberRoles=new Map((data||[]).map(m=>[m.user_id,m.role]));
    const {data:rolePermissions}=await client.from('chat_group_role_permissions').select('admin_remove_members,admin_moderate_messages').eq('room_id',activeRoom.id).maybeSingle();
    const canRemove=owner||(activeRoom.role==='admin'&&!!rolePermissions?.admin_remove_members);
    activeRoom.canModerateMessages=owner||(activeRoom.role==='admin'&&!!rolePermissions?.admin_moderate_messages);
    $('chat-group-members').innerHTML=(data||[]).map(m=>{
      const p=(profiles||[]).find(x=>x.user_id===m.user_id)||{};
      const remove=canRemove&&m.user_id!==user.id&&m.role!=='owner'?'<button type="button" class="chat-group-remove" data-group-remove="'+safe(m.user_id)+'">Remove</button>':'';
      const roleLabel=m.role==='owner'?'Owner':m.role==='admin'?'Admin':'Member';
      const roleControl=owner&&m.user_id!==user.id&&m.role!=='owner'?'<button type="button" class="chat-group-role" data-role-user="'+safe(m.user_id)+'" data-role-current="'+safe(m.role)+'">'+(m.role==='admin'?'Remove admin':'Make admin')+'</button>':'';
      const transferControl=owner&&m.user_id!==user.id&&m.role==='member'?'<button type="button" class="chat-group-transfer" data-transfer-owner="'+safe(m.user_id)+'">Make owner</button>':'';
      return '<div class="chat-group-member"><span class="chat-group-member-avatar">'+safe((p.display_name||p.username||'U').slice(0,1).toUpperCase())+'</span><span class="chat-group-member-name"><strong>'+safe(p.display_name||p.username||'Member')+'</strong><small>@'+safe(p.username||'member')+' · '+roleLabel+'</small></span>'+roleControl+transferControl+remove+'</div>';
    }).join('');
    $('chat-group-add')?.classList.toggle('hidden',!owner);
    $('chat-group-avatar-trigger')?.classList.toggle('hidden',!owner);
    $('chat-group-rename')?.classList.toggle('hidden',!owner);
    $('chat-group-delete')?.classList.toggle('hidden',!owner);
    $('chat-group-leave')?.classList.toggle('hidden',owner);
    $('chat-group-settings')?.classList.toggle('hidden',!manager);
    $('chat-group-invite-create')?.classList.toggle('hidden',!manager);
    await loadGroupAdminPanel();
    const photo=$('chat-group-photo-preview');
    if(photo){if(activeRoom.groupAvatarPath){photo.src=SUPABASE_URL+'/storage/v1/object/public/social-avatars/'+activeRoom.groupAvatarPath;photo.classList.remove('hidden');}else{photo.removeAttribute('src');photo.classList.add('hidden');}}
    $('chat-group-info')?.classList.remove('hidden');
  }
  async function loadGroupBoard(){
    if(!activeRoom||activeRoom.roomType!=='group')return;
    const {data,error}=await client.from('chat_group_items').select('*').eq('room_id',activeRoom.id).order('created_at',{ascending:false}).limit(100);
    if(error){console.warn('Group board:',error.message);return;}
    groupItems=data||[];
    const pollIds=groupItems.filter(x=>x.item_type==='poll').map(x=>x.id);
    if(pollIds.length){
      const {data:votes,error:voteError}=await client.from('chat_group_item_votes').select('id,item_id,user_id,choice').in('item_id',pollIds);
      if(voteError)console.warn('Poll votes:',voteError.message);
      groupVotes=votes||[];
    }else groupVotes=[];
    renderGroupBoard();
  }
  function updateThreadBanner(){
    const banner=$('chat-thread-banner');
    if(!banner)return;
    const thread=groupItems.find(x=>x.id===activeThreadId);
    banner.classList.toggle('hidden',!activeThreadId);
    banner.innerHTML=thread?'<span><i class="fa-solid fa-comments"></i> Thread: <strong>'+safe(thread.title)+'</strong></span><button type="button" data-thread-back>All group messages</button>':'';
    const input=$('chat-message-input');
    if(input)input.placeholder=thread?'Reply in '+thread.title+'…':'Write a message…';
  }
  function renderGroupBoard(){
    const list=$('chat-group-board-list');
    if(!list)return;
    const rows=groupItems.map(item=>{
      if(item.item_type==='thread'){
        return '<article class="chat-board-item chat-board-thread"><div><span class="chat-board-kind">DISCUSSION THREAD</span><strong>'+safe(item.title)+'</strong><small>'+safe(item.description||'Separate group discussion')+'</small></div><button type="button" data-thread-open="'+safe(item.id)+'">Open</button></article>';
      }
      if(item.item_type==='task'){
        const due=item.due_at?new Date(item.due_at).toLocaleString():'No deadline';
        return '<article class="chat-board-item"><div><span class="chat-board-kind">TASK · '+safe(item.status==='done'?'COMPLETED':'OPEN')+'</span><strong>'+safe(item.title)+'</strong><small>'+safe(item.description||'')+' · Due: '+safe(due)+'</small></div>'+(item.author_id===user.id?'<button type="button" data-task-toggle="'+safe(item.id)+'">'+(item.status==='done'?'Reopen':'Mark done')+'</button>':'<span class="chat-board-status">'+(item.due_at&&new Date(item.due_at)<new Date()&&item.status!=='done'?'Past due':safe(item.status||'Open'))+'</span>')+'</article>';
      }
      const options=Array.isArray(item.options)?item.options:[];
      const total=groupVotes.filter(v=>v.item_id===item.id).length;
      return '<article class="chat-board-item chat-board-poll"><div class="chat-board-poll-head"><span class="chat-board-kind">POLL · '+total+' vote(s)</span><strong>'+safe(item.title)+'</strong></div><div class="chat-board-options">'+options.map(option=>{
        const count=groupVotes.filter(v=>v.item_id===item.id&&v.choice===option).length;
        const mine=groupVotes.some(v=>v.item_id===item.id&&v.user_id===user.id);
        return '<button type="button" data-poll-vote="'+safe(item.id)+'" data-poll-choice="'+safe(option)+'" '+(mine?'disabled':'')+'><span>'+safe(option)+'</span><b>'+count+'</b></button>';
      }).join('')+'</div></article>';
    }).join('');
    list.innerHTML=rows||'<p class="chat-empty-hint">Abhi group board khaali hai. Thread, poll ya task create karein.</p>';
    updateThreadBanner();
  }
  async function createGroupItem(type){
    if(!activeRoom||activeRoom.roomType!=='group')return;
    const title=prompt(type==='thread'?'Thread ka title':type==='poll'?'Poll ka question':'Task ka title');
    if(title===null)return;
    const clean=title.trim();
    if(clean.length<2||clean.length>120){notify('Title 2 se 120 characters ka hona chahiye.',true);return;}
    const row={room_id:activeRoom.id,author_id:user.id,item_type:type,title:clean,description:null,options:[]};
    if(type==='thread'){
      row.description=(prompt('Thread ka short topic (optional)')||'').trim().slice(0,300)||null;
    }else if(type==='poll'){
      const raw=prompt('Poll options comma se separate karein (2–6 options).');
      if(raw===null)return;
      const opts=[...new Set(raw.split(',').map(x=>x.trim()).filter(Boolean))];
      if(opts.length<2||opts.length>6||opts.some(x=>x.length>100)){notify('2 se 6 unique options enter karein.',true);return;}
      row.options=opts;
    }else{
      row.description=(prompt('Task details (optional)')||'').trim().slice(0,500)||null;
      const due=prompt('Deadline ISO date/time mein (optional), example 2027-01-15T18:00');
      if(due){
        const parsed=new Date(due);
        if(Number.isNaN(parsed.getTime())){notify('Deadline date valid nahi.',true);return;}
        row.due_at=parsed.toISOString();
      }
    }
    const {error}=await client.from('chat_group_items').insert(row);
    if(error){notify(error.message||'Group item create nahi hua.',true);return;}
    await loadGroupBoard();notify(type==='thread'?'Discussion thread create ho gaya.':type==='poll'?'Poll create ho gaya.':'Task create ho gaya.');
  }
  async function toggleGroupTask(itemId){
    const item=groupItems.find(x=>x.id===itemId&&x.item_type==='task'&&x.author_id===user.id);
    if(!item)return;
    const {error}=await client.from('chat_group_items').update({status:item.status==='done'?'open':'done',updated_at:new Date().toISOString()}).eq('id',itemId).eq('author_id',user.id);
    if(error){notify(error.message||'Task status update nahi hua.',true);return;}
    await loadGroupBoard();notify(item.status==='done'?'Task reopen ho gaya.':'Task complete mark ho gaya.');
  }
  async function voteOnGroupPoll(itemId,choice){
    if(groupVotes.some(v=>v.item_id===itemId&&v.user_id===user.id)){notify('Aap is poll par pehle vote kar chuke hain.');return;}
    const item=groupItems.find(x=>x.id===itemId);
    if(!item||!item.options?.includes(choice))return;
    const {error}=await client.from('chat_group_item_votes').insert({item_id:itemId,room_id:activeRoom.id,user_id:user.id,choice});
    if(error){notify(error.message||'Vote save nahi hua.',true);return;}
    await loadGroupBoard();notify('Vote record ho gaya.');
  }
  async function openGroupThread(id){
    const thread=groupItems.find(x=>x.id===id&&x.item_type==='thread');
    if(!thread)return;
    activeThreadId=id;updateThreadBanner();await fetchMessages();notify('Thread open ho gaya.');
  }
  async function closeGroupThread(){
    activeThreadId=null;updateThreadBanner();await fetchMessages();
  }
  async function loadGroupAdminPanel(){
    if(!activeRoom||activeRoom.roomType!=='group')return;
    const settings=$('chat-group-settings-summary');
    if(settings)settings.textContent='Slow mode: '+(activeRoom.slowModeSeconds||0)+' sec · Join approval: '+(activeRoom.requireApproval?'On':'Off')+' · Invite expiry default: '+(activeRoom.inviteTtlHours||168)+' hours';
    const manager=['owner','admin'].includes(activeRoom.role);
    const permissionBox=$('chat-group-permissions');
    if(permissionBox){
      const {data:permissionRow}=await client.from('chat_group_role_permissions').select('admin_manage_settings,admin_manage_invites,admin_approve_requests,admin_remove_members,admin_moderate_messages').eq('room_id',activeRoom.id).maybeSingle();
      const permissions=Object.assign({admin_manage_settings:true,admin_manage_invites:true,admin_approve_requests:true,admin_remove_members:false,admin_moderate_messages:true},permissionRow||{});
      if(activeRoom.role==='owner'){
        permissionBox.innerHTML='<strong class="chat-admin-section-title">Admin permissions</strong><label><input type="checkbox" data-admin-permission="admin_manage_settings" '+(permissions.admin_manage_settings?'checked':'')+'> Manage group settings</label><label><input type="checkbox" data-admin-permission="admin_manage_invites" '+(permissions.admin_manage_invites?'checked':'')+'> Create and manage invites</label><label><input type="checkbox" data-admin-permission="admin_approve_requests" '+(permissions.admin_approve_requests?'checked':'')+'> Approve join requests</label><label><input type="checkbox" data-admin-permission="admin_remove_members" '+(permissions.admin_remove_members?'checked':'')+'> Remove members</label><label><input type="checkbox" data-admin-permission="admin_moderate_messages" '+(permissions.admin_moderate_messages?'checked':'')+'> Remove members’ messages</label><button type="button" id="chat-group-permissions-save" class="chat-secondary-btn">Save admin permissions</button>';
      }else if(activeRoom.role==='admin'){
        const allowed=[];if(permissions.admin_manage_settings)allowed.push('Group settings');if(permissions.admin_manage_invites)allowed.push('Invites');if(permissions.admin_approve_requests)allowed.push('Join approvals');if(permissions.admin_remove_members)allowed.push('Remove members');if(permissions.admin_moderate_messages)allowed.push('Moderate messages');
        permissionBox.innerHTML='<strong class="chat-admin-section-title">Your admin permissions</strong><p class="chat-admin-muted">'+(allowed.length?allowed.join(' · '):'No extra admin permissions are currently enabled.')+'</p>';
      }else permissionBox.innerHTML='';
    }
    const requestBox=$('chat-group-requests');
    if(requestBox){
      if(!manager){requestBox.innerHTML='';}
      else{
        const {data:requests,error}=await client.from('chat_group_join_requests').select('id,user_id,created_at,status').eq('room_id',activeRoom.id).eq('status','pending').order('created_at',{ascending:true});
        if(error)console.warn('Join requests:',error.message);
        const rows=requests||[];
        const ids=rows.map(x=>x.user_id);
        const {data:profiles}=ids.length?await client.from('profiles').select('user_id,display_name,username').in('user_id',ids):{data:[]};
        requestBox.innerHTML=rows.length?'<strong class="chat-admin-section-title">Pending join requests</strong>'+rows.map(x=>{const p=(profiles||[]).find(y=>y.user_id===x.user_id)||{};return '<div class="chat-admin-request"><span>'+safe(p.display_name||p.username||'New member')+' <small>@'+safe(p.username||'member')+'</small></span><button data-join-approve="'+safe(x.id)+'">Approve</button><button data-join-reject="'+safe(x.id)+'">Decline</button></div>';}).join(''):'<p class="chat-admin-muted">No pending join requests.</p>';
      }
    }
    const moderationBox=$('chat-group-moderation-log');
    if(moderationBox){
      if(!manager){moderationBox.innerHTML='';}
      else{
        const {data:logs,error:logError}=await client.from('chat_group_moderation_logs').select('id,message_sender_id,moderator_id,reason,created_at').eq('room_id',activeRoom.id).order('created_at',{ascending:false}).limit(15);
        if(logError){console.warn('Moderation log:',logError.message);moderationBox.innerHTML='';}
        else moderationBox.innerHTML=(logs||[]).length?'<strong class="chat-admin-section-title">Recent moderation activity</strong>'+(logs||[]).map(x=>'<div class="chat-moderation-log"><span>'+safe(x.reason)+'</span><small>'+safe(new Date(x.created_at).toLocaleString())+'</small></div>').join(''):'<p class="chat-admin-muted">No moderation actions yet.</p>';
      }
    }
    const invitesBox=$('chat-group-invites');
    if(invitesBox){
      if(!manager){invitesBox.innerHTML='';}
      else{
        const {data:links,error}=await client.from('chat_group_invite_links').select('code,expires_at,max_uses,uses_count,revoked_at').eq('room_id',activeRoom.id).is('revoked_at',null).order('created_at',{ascending:false}).limit(5);
        if(error)console.warn('Group invites:',error.message);
        invitesBox.innerHTML=(links||[]).map(x=>'<div class="chat-admin-invite"><code>'+safe(x.code)+'</code><small>Expires '+safe(new Date(x.expires_at).toLocaleString())+' · '+safe(x.uses_count)+'/'+safe(x.max_uses||'∞')+' uses</small><button data-copy-group-code="'+safe(x.code)+'">Copy</button><button data-revoke-group-code="'+safe(x.code)+'">Revoke</button></div>').join('');
      }
    }
  }
  async function saveGroupRolePermissions(){
    if(!activeRoom||activeRoom.role!=='owner')return;
    const read=name=>!!$('chat-group-permissions')?.querySelector('[data-admin-permission="'+name+'"]')?.checked;
    const {error}=await client.rpc('update_group_role_permissions',{
      p_room_id:activeRoom.id,
      p_admin_manage_settings:read('admin_manage_settings'),
      p_admin_manage_invites:read('admin_manage_invites'),
      p_admin_approve_requests:read('admin_approve_requests'),
      p_admin_remove_members:read('admin_remove_members'),
      p_admin_moderate_messages:read('admin_moderate_messages')
    });
    if(error){notify(error.message||'Admin permissions save nahi hui.',true);return;}
    await loadGroupAdminPanel();notify('Admin permissions update ho gayi.');
  }
  async function updateGroupSettings(){
    if(!activeRoom||!['owner','admin'].includes(activeRoom.role))return;
    const slowRaw=prompt('Slow mode seconds (0 = off, max 3600)',String(activeRoom.slowModeSeconds||0));
    if(slowRaw===null)return;
    const slow=Number(slowRaw);
    if(!Number.isInteger(slow)||slow<0||slow>3600){notify('0 se 3600 seconds enter karein.',true);return;}
    const approvalRaw=confirm('New members ke liye admin approval ON karna hai?');
    const ttlRaw=prompt('New invite links kitne hours valid rahen? (1–8760)',String(activeRoom.inviteTtlHours||168));
    if(ttlRaw===null)return;
    const ttl=Number(ttlRaw);
    if(!Number.isInteger(ttl)||ttl<1||ttl>8760){notify('Invite expiry 1 se 8760 hours honi chahiye.',true);return;}
    const {error}=await client.rpc('update_group_settings',{p_room_id:activeRoom.id,p_slow_seconds:slow,p_require_approval:approvalRaw,p_invite_ttl_hours:ttl});
    if(error){notify(error.message||'Settings save nahi hui.',true);return;}
    Object.assign(activeRoom,{slowModeSeconds:slow,requireApproval:approvalRaw,inviteTtlHours:ttl});
    const row=roomList.find(x=>x.id===activeRoom.id);if(row)Object.assign(row,{slowModeSeconds:slow,requireApproval:approvalRaw,inviteTtlHours:ttl});
    await loadGroupAdminPanel();notify('Group settings update ho gayi.');
  }
  async function createGroupInvite(){
    if(!activeRoom||!['owner','admin'].includes(activeRoom.role))return;
    const hours=prompt('Invite link kitne hours valid rahe? (blank = group default)',String(activeRoom.inviteTtlHours||168));
    if(hours===null)return;
    const max=prompt('Maximum uses? Blank = unlimited','');
    if(max===null)return;
    const {data,error}=await client.rpc('create_group_invite',{p_room_id:activeRoom.id,p_expires_hours:hours.trim()?Number(hours):null,p_max_uses:max.trim()?Number(max):null});
    if(error){notify(error.message||'Invite create nahi hua.',true);return;}
    await navigator.clipboard?.writeText(data).catch(()=>{});
    await loadGroupAdminPanel();notify('Group invite code: '+data);
  }
  async function reviewGroupRequest(id,approve){
    const {error}=await client.rpc('review_group_join_request',{p_request_id:id,p_approve:approve});
    if(error){notify(error.message||'Request update nahi hui.',true);return;}
    await loadGroupDetails();await loadRooms();notify(approve?'Join request approve ho gayi.':'Join request decline ho gayi.');
  }
  async function joinGroupWithCode(code){
    const {data,error}=await client.rpc('request_group_join',{p_code:code.trim()});
    if(error){notify(error.message||'Group join nahi hua.',true);return;}
    if(data==='pending'){notify('Join request admin ko bhej di gayi.');return;}
    await loadRooms();await openRoom(data);notify('Group join ho gaya.');
  }
  async function transferGroupOwnership(targetId){
    if(!activeRoom||activeRoom.role!=='owner'||targetId===user.id)return;
    if(!confirm('Ownership transfer ke baad aap owner nahi rahenge. Kya aap continue karna chahte hain?'))return;
    const {error}=await client.rpc('transfer_group_ownership',{p_room_id:activeRoom.id,p_target_user_id:targetId});
    if(error){notify(error.message||'Ownership transfer nahi hui.',true);return;}
    activeRoom.role='member';
    const row=roomList.find(item=>item.id===activeRoom.id);if(row)row.role='member';
    await loadRooms();await loadGroupDetails();renderRooms();
    notify('Group ownership transfer ho gayi.');
  }
  async function changeGroupRole(id,current){
    if(activeRoom?.role!=='owner')return;
    const role=current==='admin'?'member':'admin';
    const {error}=await client.rpc('set_group_member_role',{p_room_id:activeRoom.id,p_member_id:id,p_role:role});
    if(error){notify(error.message||'Role update nahi hua.',true);return;}
    await loadGroupDetails();notify(role==='admin'?'Member admin ban gaya.':'Admin role remove ho gaya.');
  }
  async function removeGroupMember(id){
    if(!confirm('Is member ko group se remove karna hai?')) return;
    const {error}=await client.rpc('remove_group_chat_member',{p_room_id:activeRoom.id,p_member_id:id});
    if(error){notify(error.message,true);return;}
    await loadGroupDetails();await loadRooms();notify('Member remove ho gaya.');
  }
  async function renameGroup(){
    if(!activeRoom||activeRoom.role!=='owner') return;
    const next=prompt('New group name',activeRoom.groupName||'');
    if(next===null) return;
    const name=next.trim();if(name.length<2||name.length>40){notify('Group name 2–40 characters ka hona chahiye.',true);return;}
    const {error}=await client.rpc('rename_group_chat',{p_room_id:activeRoom.id,p_name:name});
    if(error){notify(error.message,true);return;}
    activeRoom.groupName=name;const item=roomList.find(r=>r.id===activeRoom.id);if(item)item.groupName=name;
    $('chat-conversation-title').textContent=name;renderRooms();notify('Group name update ho gaya.');
  }
  async function uploadGroupAvatar(file){
    if(!activeRoom||activeRoom.role!=='owner'||!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){notify('JPG, PNG ya WEBP image 2 MB se chhoti choose karo.',true);return;}
    const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type];
    const path=user.id+'/groups/'+activeRoom.id+'.'+ext;
    try{
      const {error:uploadError}=await client.storage.from('social-avatars').upload(path,file,{contentType:file.type,upsert:true});
      if(uploadError) throw uploadError;
      const {error}=await client.rpc('set_group_avatar',{p_room_id:activeRoom.id,p_avatar_path:path});
      if(error) throw error;
      const old=activeRoom.groupAvatarPath;
      activeRoom.groupAvatarPath=path;const item=roomList.find(r=>r.id===activeRoom.id);if(item)item.groupAvatarPath=path;
      if(old&&old!==path) await client.storage.from('social-avatars').remove([old]);
      const url=SUPABASE_URL+'/storage/v1/object/public/social-avatars/'+path;
      $('chat-conversation-avatar').innerHTML='<img src="'+safe(url)+'" alt="Group photo">';
      $('chat-group-photo-preview').src=url;$('chat-group-photo-preview').classList.remove('hidden');
      renderRooms();notify('Group photo update ho gayi.');
    }catch(error){notify(error.message||'Group photo update nahi hui.',true);}
    finally{$('chat-group-avatar-file').value='';}
  }
  async function deleteGroup(){
    if(!activeRoom||activeRoom.role!=='owner'||!confirm('Group aur iski messages sab members ke liye delete ho jayengi. Continue?'))return;
    const room=activeRoom;
    const {error}=await client.rpc('delete_group_chat',{p_room_id:room.id});
    if(error){notify(error.message,true);return;}
    if(room.groupAvatarPath) await client.storage.from('social-avatars').remove([room.groupAvatarPath]);
    activeRoom=null;disconnectChannels();$('chat-group-info')?.classList.add('hidden');await loadRooms();notify('Group delete ho gaya.');
  }
  async function leaveGroup(){
    if(!activeRoom||!confirm('Kya aap group leave karna chahte hain?')) return;
    const {error}=await client.rpc('leave_group_chat',{p_room_id:activeRoom.id});
    if(error){notify(error.message,true);return;}
    activeRoom=null;$('chat-group-info')?.classList.add('hidden');await loadRooms();
    notify('Aap group se leave ho gaye.');
  }
  async function createRoom() {
    const {data,error}=await client.rpc('create_private_chat_room');
    if(error) throw error;
    await loadRooms();
    const room=roomList.find(r=>r.id===data.room_id);
    if(room) await openRoom(room.id);
    $('chat-invite-code').textContent=data.invite_code;
    $('chat-invite-card')?.classList.remove('hidden');
    notify('Private room ban gaya. Invite code share karo.');
  }
  async function joinRoom(code) {
    const {data,error}=await client.rpc('join_private_chat_room',{p_invite_code:code.trim()});
    if(error) throw error;
    await loadRooms();
    await openRoom(data);
    notify('Private room join ho gaya.');
  }
  async function markRead() {
    if(!activeRoom) return;
    const roomId=activeRoom.id;
    const {error}=await client.rpc('mark_private_chat_read',{p_room_id:roomId});
    if(error) console.warn('Read receipt:',error.message);
    else {
      const room=roomList.find(item=>item.id===roomId);
      if(room)room.unreadCount=0;
      renderRooms();
    }
  }
  async function markRoomMessagesDelivered(roomIds) {
    const ids=[...new Set((roomIds||[]).filter(Boolean))];
    const results=await Promise.all(ids.map(roomId=>client.rpc('mark_private_chat_delivered',{p_room_id:roomId})));
    results.forEach((result,index)=>{if(result.error)console.warn('Delivery receipt for room '+ids[index]+':',result.error.message);});
  }
  async function loadDraft(roomId) {
    const input=$('chat-message-input');
    if(!input||!user||!roomId) return;
    const {data,error}=await client.from('chat_drafts').select('body').eq('room_id',roomId).eq('user_id',user.id).maybeSingle();
    if(error){console.warn('Draft load:',error.message);return;}
    if(activeRoom?.id===roomId){
      input.value=data?.body||'';
      input.style.height='auto';
      input.style.height=Math.min(input.scrollHeight,110)+'px';
    }
  }
  function saveDraft() {
    if(!user||!activeRoom) return;
    const roomId=activeRoom.id,userId=user.id,body=$('chat-message-input')?.value||'';
    clearTimeout(draftSaveTimer);
    draftSaveTimer=setTimeout(async()=>{
      try{
        if(!body.trim()){
          const {error}=await client.from('chat_drafts').delete().eq('room_id',roomId).eq('user_id',userId);
          if(error) console.warn('Draft clear:',error.message);
        }else{
          const {error}=await client.from('chat_drafts').upsert({
            room_id:roomId,user_id:userId,body:body.slice(0,4000),updated_at:new Date().toISOString()
          },{onConflict:'room_id,user_id'});
          if(error) console.warn('Draft save:',error.message);
        }
      }catch(error){console.warn('Draft save:',error?.message||error);}
    },450);
  }
  async function clearDraft(roomId) {
    clearTimeout(draftSaveTimer);
    if(!user||!roomId) return;
    const {error}=await client.from('chat_drafts').delete().eq('room_id',roomId).eq('user_id',user.id);
    if(error) console.warn('Draft clear:',error.message);
  }
  const E2EE_DB='pvt-app-e2ee-v1';
  let localEncryptionIdentity=null;
  let peerEncryptionKeyCache=new Map();
  function encryptionDb(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open(E2EE_DB,1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('identity'))request.result.createObjectStore('identity',{keyPath:'userId'});};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error('Encryption key storage unavailable.'));
    });
  }
  async function readLocalEncryptionIdentity(){
    const db=await encryptionDb();
    const value=await new Promise((resolve,reject)=>{
      const request=db.transaction('identity','readonly').objectStore('identity').get(user.id);
      request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error);
    });db.close();return value;
  }
  async function saveLocalEncryptionIdentity(value){
    const db=await encryptionDb();
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('identity','readwrite');tx.objectStore('identity').put(value);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });db.close();
  }
  function bytesToBase64(bytes){let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary);}
  function base64ToBytes(value){return Uint8Array.from(atob(value),char=>char.charCodeAt(0));}
  function bytesToHex(bytes){return Array.from(bytes).map(x=>x.toString(16).padStart(2,'0')).join('');}
  const E2EE_BACKUP_ITERATIONS=450000;
  async function deriveEncryptionBackupKey(passphrase,salt,iterations=E2EE_BACKUP_ITERATIONS){
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function encryptPrivateKeyBackup(privateJwk,keyId,passphrase){
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await deriveEncryptionBackupKey(passphrase,salt);
    const aad=new TextEncoder().encode('pvt-app-e2ee-key-backup-v1:'+user.id+':'+keyId);
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,new TextEncoder().encode(JSON.stringify(privateJwk)));
    return {user_id:user.id,key_id:keyId,kdf:'PBKDF2-SHA-256',iterations:E2EE_BACKUP_ITERATIONS,salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(encrypted))};
  }
  async function restorePrivateKeyBackup(serverKey){
    const {data:backup,error}=await client.from('user_encryption_key_backups').select('*')
      .eq('user_id',user.id).eq('key_id',serverKey.id).maybeSingle();
    if(error)throw error;
    if(!backup)throw new Error('Is encryption key ka encrypted recovery backup available nahi. Is device ka purana private key delete ya reset na karo.');
    const passphrase=window.prompt('Apna E2EE recovery passphrase enter karo. Yeh passphrase server par save nahi hota:');
    if(passphrase===null)throw new Error('Key recovery cancelled.');
    const key=await deriveEncryptionBackupKey(passphrase,base64ToBytes(backup.salt),backup.iterations);
    const aad=new TextEncoder().encode('pvt-app-e2ee-key-backup-v1:'+user.id+':'+serverKey.id);
    let privateJwk;
    try{
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(backup.iv),additionalData:aad,tagLength:128},key,base64ToBytes(backup.ciphertext));
      privateJwk=JSON.parse(new TextDecoder().decode(plain));
    }catch{throw new Error('Recovery passphrase incorrect hai ya backup corrupt hai.');}
    const privateKey=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
    const local={userId:user.id,keyId:serverKey.id,privateKey,publicKey:serverKey.public_key,fingerprint:serverKey.fingerprint,backupSaved:true};
    await saveLocalEncryptionIdentity(local);
    return local;
  }
  async function ensureEncryptionIdentity(){
    if(localEncryptionIdentity)return localEncryptionIdentity;
    if(!user||!crypto?.subtle||!indexedDB)throw new Error('This device does not support secure encryption storage.');
    let local=await readLocalEncryptionIdentity();
    const {data:rows,error}=await client.from('user_encryption_keys').select('id,public_key,fingerprint').eq('user_id',user.id).is('revoked_at',null).limit(1);
    if(error)throw error;
    if(local){
      if(rows?.[0]){
        if(local.keyId&&rows[0].id!==local.keyId)throw new Error('This account has a different encryption key on the server. Key recovery is required before sending encrypted messages.');
        if(!local.keyId){local={...local,keyId:rows[0].id};await saveLocalEncryptionIdentity(local);}
        localEncryptionIdentity={...local,serverKey:rows[0]};return localEncryptionIdentity;
      }
      if(local.keyId)throw new Error('This account has a different encryption key on the server. Key recovery is required before sending encrypted messages.');
      const {data:published,error:publishError}=await client.from('user_encryption_keys').insert({user_id:user.id,public_key:local.publicKey,fingerprint:local.fingerprint}).select('id,public_key,fingerprint').single();
      if(publishError)throw publishError;
      local={...local,keyId:published.id};await saveLocalEncryptionIdentity(local);
      localEncryptionIdentity={...local,serverKey:published};return localEncryptionIdentity;
    }
    if(rows?.length){
      local=await restorePrivateKeyBackup(rows[0]);
      localEncryptionIdentity={...local,serverKey:rows[0]};
      return localEncryptionIdentity;
    }
    const passphrase=window.prompt('Create an E2EE recovery passphrase (minimum 12 characters). Keep it somewhere safe; without it this key cannot be restored:');
    if(passphrase===null)throw new Error('Encryption key setup cancelled. A recovery passphrase is required.');
    if(passphrase.length<12)throw new Error('Recovery passphrase kam az kam 12 characters ka hona chahiye.');
    const confirmation=window.prompt('Recovery passphrase dobara enter karo:');
    if(confirmation!==passphrase)throw new Error('Recovery passphrase match nahi hua. Dobara try karo.');
    const generated=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
    const publicJwk=await crypto.subtle.exportKey('jwk',generated.publicKey);
    const privateJwk=await crypto.subtle.exportKey('jwk',generated.privateKey);
    const privateKey=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
    const fingerprint=bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({crv:publicJwk.crv,kty:publicJwk.kty,x:publicJwk.x,y:publicJwk.y})))));
    local={userId:user.id,keyId:null,privateKey,publicKey:publicJwk,fingerprint,backupSaved:false};
    await saveLocalEncryptionIdentity(local);
    const {data:created,error:createError}=await client.from('user_encryption_keys').insert({user_id:user.id,public_key:publicJwk,fingerprint}).select('id,public_key,fingerprint').single();
    if(createError)throw createError;
    local={...local,keyId:created.id};await saveLocalEncryptionIdentity(local);
    try{
      const envelope=await encryptPrivateKeyBackup(privateJwk,created.id,passphrase);
      const {error:backupError}=await client.from('user_encryption_key_backups').upsert(envelope,{onConflict:'user_id,key_id'});
      if(backupError)throw backupError;
      local={...local,backupSaved:true};await saveLocalEncryptionIdentity(local);
    }catch(backupError){
      console.warn('Encrypted key backup was not saved:',backupError.message);
      notify('Encryption key ready hai, lekin recovery backup save nahi hua. Is key ko reset na karo; backup issue baad mein fix karna hoga.',true);
    }
    localEncryptionIdentity={...local,serverKey:created};return localEncryptionIdentity;
  }
  async function getPeerEncryptionKey(peerId){
    if(peerEncryptionKeyCache.has(peerId))return peerEncryptionKeyCache.get(peerId);
    const {data,error}=await client.from('user_encryption_keys').select('id,user_id,public_key,fingerprint').eq('user_id',peerId).is('revoked_at',null).limit(1).maybeSingle();
    if(error)throw error;
    if(data)peerEncryptionKeyCache.set(peerId,data);
    return data||null;
  }
  async function getPeerEncryptionTrust(peer){
    if(!peer)return null;
    const {data,error}=await client.from('user_encryption_trust')
      .select('peer_key_id,peer_fingerprint,verified_at')
      .eq('user_id',user.id).eq('peer_user_id',peer.user_id).maybeSingle();
    if(error)throw error;
    return data&&data.peer_key_id===peer.id&&data.peer_fingerprint===peer.fingerprint?data:null;
  }
  async function requirePeerEncryptionTrust(peer){
    const trust=await getPeerEncryptionTrust(peer);
    if(!trust)throw new Error('Pehle contact ka fingerprint kisi doosre trusted channel se compare karke Verify Contact complete karo. Key badalne par dobara verify zaroori hai.');
    return trust;
  }
  async function verifyPeerEncryptionFingerprint(){
    if(!activeRoom||activeRoom.roomType!=='direct')return;
    try{
      await ensureEncryptionIdentity();
      const peer=await getPeerEncryptionKey(activeRoom.peerId);
      if(!peer)throw new Error('Contact ne abhi encryption key setup nahi ki.');
      const entered=window.prompt('Apne contact se kisi doosre trusted channel par fingerprint compare karo. Unse mila fingerprint yahan paste karo:');
      if(entered===null)return;
      const normalize=value=>String(value||'').replace(/[^a-f0-9]/gi,'').toLowerCase();
      if(normalize(entered)!==normalize(peer.fingerprint)){
        notify('Fingerprint match nahi hua. Contact ko trusted mat mark karo.',true);
        return;
      }
      const {error}=await client.from('user_encryption_trust').upsert({
        user_id:user.id,peer_user_id:peer.user_id,peer_key_id:peer.id,
        peer_fingerprint:peer.fingerprint,verified_at:new Date().toISOString()
      },{onConflict:'user_id,peer_user_id'});
      if(error)throw error;
      await refreshRoomEncryption();
      notify('Contact fingerprint verified on this device.');
    }catch(error){notify(error.message||'Fingerprint verification failed.',true);}
  }
  async function deriveRoomMessageKey(roomId,peerId){
    const identity=await ensureEncryptionIdentity();
    const peer=await getPeerEncryptionKey(peerId);
    if(!peer)throw new Error('Doosre member ne abhi encryption key setup nahi ki. Unhein is chat mein encryption setup karne ko kahein.');
    const peerPublic=await crypto.subtle.importKey('jwk',peer.public_key,{name:'ECDH',namedCurve:'P-256'},false,[]);
    const shared=await crypto.subtle.deriveBits({name:'ECDH',public:peerPublic},identity.privateKey,256);
    const material=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey']);
    const ids=[user.id,peerId].sort();
    return {key:await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode(roomId),info:new TextEncoder().encode('pvt-app-e2ee-v1:'+ids.join(':'))},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']),identity,peer};
  }
  function messageAad(roomId,senderId,recipientId){return new TextEncoder().encode('pvt-app-message-v1:'+roomId+':'+senderId+':'+recipientId);}
  async function encryptRoomMessage(roomId,peerId,body){
    const {key,identity,peer}=await deriveRoomMessageKey(roomId,peerId);
    await requirePeerEncryptionTrust(peer);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const aad=messageAad(roomId,user.id,peerId);
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,new TextEncoder().encode(body));
    return {encrypted_payload:{v:1,iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(cipher))},encryption_version:1,encryption_sender_key_id:identity.keyId,encryption_recipient_key_id:peer.id};
  }
  async function decryptRoomMessage(message){
    if(message.encryption_version!==1||!message.encrypted_payload)return message.body||'';
    const peerId=message.sender_id===user.id?activeRoom?.peerId:message.sender_id;
    if(!peerId)throw new Error('Peer encryption identity missing.');
    const {key,identity,peer}=await deriveRoomMessageKey(message.room_id,peerId);
    const expectedSenderKey=message.sender_id===user.id?identity.keyId:peer.id;
    const expectedRecipientKey=message.sender_id===user.id?peer.id:identity.keyId;
    if(message.encryption_sender_key_id!==expectedSenderKey||message.encryption_recipient_key_id!==expectedRecipientKey)throw new Error('Encryption key identity mismatch.');
    const recipientId=message.sender_id===user.id?peerId:user.id;
    const aad=messageAad(message.room_id,message.sender_id,recipientId);
    const cipher=message.encrypted_payload;
    if(cipher.v!==1||!cipher.iv||!cipher.ciphertext)throw new Error('Unsupported encrypted message.');
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(cipher.iv),additionalData:aad,tagLength:128},key,base64ToBytes(cipher.ciphertext));
    return new TextDecoder().decode(plain);
  }
  async function refreshRoomEncryption(){
    const button=$('chat-e2ee-btn'),note=$('chat-e2ee-note');
    if(!activeRoom||activeRoom.roomType!=='direct'){if(activeRoom)activeRoom.e2eeEnabled=false;button?.classList.add('hidden');note?.classList.add('hidden');return;}
    button?.classList.remove('hidden');
    const {data,error}=await client.from('chat_room_encryption').select('enabled').eq('room_id',activeRoom.id).maybeSingle();
    if(error)throw error;
    activeRoom.e2eeEnabled=!!data?.enabled;
    if(button){button.classList.toggle('is-active',activeRoom.e2eeEnabled);button.title=activeRoom.e2eeEnabled?'End-to-end encryption is on':'Set up end-to-end encryption';button.setAttribute('aria-pressed',String(activeRoom.e2eeEnabled));}
    if(note){
      note.classList.remove('hidden');
      try{
        const savedLocal=await readLocalEncryptionIdentity();
        const local=savedLocal||(activeRoom.e2eeEnabled?await ensureEncryptionIdentity():null);
        const peer=await getPeerEncryptionKey(activeRoom.peerId);
        const trust=local&&peer?await getPeerEncryptionTrust(peer):null;
        const trusted=!!trust;
        note.classList.toggle('active',trusted);
        note.innerHTML='<div> '+(activeRoom.e2eeEnabled?'End-to-end encryption is ON.':'Encryption is not enabled yet.')+
          ' New text only; existing messages stay unchanged.</div>'+
          '<div class="chat-e2ee-fingerprints"><span><b>Your fingerprint</b><code>'+safe(local?.fingerprint||'Set up encryption first')+'</code></span>'+
          '<span><b>Contact fingerprint</b><code>'+safe(peer?.fingerprint||'Not available')+'</code></span></div>'+
          '<div class="chat-e2ee-trust-state '+(trusted?'verified':'unverified')+'">'+
          (trusted?'✓ Contact key verified on this device.':'⚠ Contact key not verified. Compare fingerprints outside Pvt App before trusting.')+'</div>'+
          '<div class="chat-e2ee-backup-state">'+(local?.backupSaved?'Encrypted recovery backup saved.':local?'Recovery backup unavailable for this existing key.':'A passphrase-protected recovery backup is created during key setup.')+'</div>'+
          (peer?'<button type="button" class="chat-secondary-btn chat-e2ee-verify" data-e2ee-verify>'+(trusted?'Verify again':'Verify contact fingerprint')+'</button>':'<small>Ask your contact to set up their encryption key first.</small>');
      }catch(error){
        note.textContent='Encryption key status unavailable: '+(error.message||'Check this device.');
        note.classList.remove('active');
      }
    }
  }
  async function toggleRoomEncryption(){
    if(!activeRoom||activeRoom.roomType!=='direct'){notify('E2EE abhi sirf one-to-one chats mein available hai.',true);return;}
    try{
      const identity=await ensureEncryptionIdentity();
      if(activeRoom.e2eeEnabled){
        if(!confirm('Encryption off karne se naye messages normal text mein send honge. Continue?'))return;
        const {error}=await client.from('chat_room_encryption').update({enabled:false,updated_at:new Date().toISOString()}).eq('room_id',activeRoom.id);
        if(error)throw error;
        activeRoom.e2eeEnabled=false;await refreshRoomEncryption();notify('New messages ke liye encryption off ho gayi.');return;
      }
      const peer=await getPeerEncryptionKey(activeRoom.peerId);
      if(!peer){
        const note=$('chat-e2ee-note');
        if(note){note.textContent='Your safety fingerprint: '+identity.fingerprint+' · Ask the other member to set up encryption, then compare fingerprints using another trusted channel.';note.classList.add('active');}
        notify('Aapki encryption identity set ho gayi. Doosre member ko bhi lock icon dabakar setup karna hoga.',true);return;
      }
      await requirePeerEncryptionTrust(peer);
      const {data:existing,error:readError}=await client.from('chat_room_encryption').select('room_id').eq('room_id',activeRoom.id).maybeSingle();
      if(readError)throw readError;
      const change=existing
        ? await client.from('chat_room_encryption').update({enabled:true,updated_at:new Date().toISOString()}).eq('room_id',activeRoom.id)
        : await client.from('chat_room_encryption').insert({room_id:activeRoom.id,enabled:true,enabled_by:user.id});
      if(change.error)throw change.error;
      activeRoom.e2eeEnabled=true;await refreshRoomEncryption();notify('End-to-end encryption enabled.');await fetchMessages();
    }catch(error){notify(error.message||'Encryption setup failed.',true);}
  }
  async function cachedSignedMediaUrl(bucket,path,expiresIn=3600) {
    if(!path)return '';
    const key=bucket+':'+path;
    const cached=signedMediaUrlCache.get(key);
    if(cached&&cached.expiresAt>Date.now()+5000)return cached.url;
    const {data,error}=await client.storage.from(bucket).createSignedUrl(path,expiresIn);
    if(error)return '';
    const ttl=Math.max(1000,(expiresIn-5)*1000);
    if(signedMediaUrlCache.size>=300){
      const oldest=signedMediaUrlCache.keys().next().value;
      if(oldest)signedMediaUrlCache.delete(oldest);
    }
    signedMediaUrlCache.set(key,{url:data.signedUrl,expiresAt:Date.now()+ttl});
    return data.signedUrl;
  }
  async function signedImage(path,expiresIn=3600) { return cachedSignedMediaUrl('chat-images',path,expiresIn); }
  async function signedAudio(path,expiresIn=3600) { return cachedSignedMediaUrl('chat-audio',path,expiresIn); }
  async function signedFile(path,expiresIn=3600) { return cachedSignedMediaUrl('chat-files',path,expiresIn); }
  function fileSizeLabel(bytes) {
    if(bytes<1024) return bytes+' B';
    if(bytes<1048576) return (bytes/1024).toFixed(1)+' KB';
    return (bytes/1048576).toFixed(1)+' MB';
  }
  function audioDurationLabel(milliseconds) {
    const seconds=Math.max(0,Math.ceil((milliseconds||0)/1000));
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  function patchMessageList(markup) {
    if(!messagesEl) return;
    const parsed=document.createElement('div');
    parsed.innerHTML=markup;
    const existing=new Map();
    messagesEl.querySelectorAll('[data-message],[data-day-divider]').forEach(node=>{
      const key=node.hasAttribute('data-message')?'message:'+node.getAttribute('data-message'):'day:'+node.getAttribute('data-day-divider');
      existing.set(key,node);
    });
    const desired=[];
    for(const fresh of Array.from(parsed.children)){
      const key=fresh.hasAttribute('data-message')?'message:'+fresh.getAttribute('data-message'):'day:'+fresh.getAttribute('data-day-divider');
      let node=existing.get(key);
      if(node){
        existing.delete(key);
        if(node!==fresh&&node.outerHTML!==fresh.outerHTML){
          if(node.matches('[data-message]')){
            const oldAudio=node.querySelector('audio');
            const newAudio=fresh.querySelector('audio');
            if(oldAudio&&newAudio&&oldAudio.getAttribute('src')===newAudio.getAttribute('src'))newAudio.replaceWith(oldAudio);
            const oldImage=node.querySelector('img.chat-image');
            const newImage=fresh.querySelector('img.chat-image');
            if(oldImage&&newImage&&oldImage.getAttribute('src')===newImage.getAttribute('src'))newImage.replaceWith(oldImage);
          }
          node.className=fresh.className;
          node.replaceChildren(...Array.from(fresh.childNodes));
        }
      }else node=fresh;
      desired.push(node);
    }
    let cursor=messagesEl.firstElementChild;
    desired.forEach(node=>{
      if(node!==cursor)messagesEl.insertBefore(node,cursor);
      cursor=node.nextElementSibling;
    });
    existing.forEach(node=>node.remove());
  }
  async function renderMessages() {
    if(!messagesEl||!activeRoom) return;
    const renderVersion=++messageRenderVersion;
    const roomId=activeRoom.id;
    const threadId=activeThreadId;
    const previousBottom=messagesEl.scrollHeight-messagesEl.scrollTop-messagesEl.clientHeight;
    const nearBottom=previousBottom<100;
    await Promise.all(roomMessages.map(async msg=>{if(msg.encryption_version===1){try{msg.displayBody=await decryptRoomMessage(msg);msg.decryptFailed=false;}catch(error){msg.displayBody='';msg.decryptFailed=true;}}else msg.displayBody=msg.body||'';}));
    if(renderVersion!==messageRenderVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    const attachmentByMessage=new Map(roomAttachments.map(item=>[item.message_id,item]));
    const media=await Promise.all(roomMessages.map(async msg=>{
      const remaining=msg.expires_at?Math.max(1,Math.min(3600,Math.ceil((new Date(msg.expires_at).getTime()-Date.now())/1000))):3600;
      const attachment=attachmentByMessage.get(msg.id)||null;
      return {id:msg.id,
        imageUrl:msg.image_path?(!msg.view_once||msg.sender_id===user.id?await signedImage(msg.image_path,msg.view_once?Math.min(45,remaining):remaining):''):'',
        audioUrl:msg.audio_path?await signedAudio(msg.audio_path,remaining):'',
        attachment,
        fileUrl:attachment?await signedFile(attachment.file_path,remaining):''
      };
    }));
    if(renderVersion!==messageRenderVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    const mediaById=new Map(media.map(item=>[item.id,item]));
    const bookmarkIds=new Set(roomBookmarks.map(item=>item.message_id));
    const reactionsByMessage=new Map();
    roomReactions.forEach(item=>{const list=reactionsByMessage.get(item.message_id)||[];list.push(item);reactionsByMessage.set(item.message_id,list);});
    const pinBanner=$('chat-pin-banner');
    const visiblePins=roomPins.filter(pin=>roomMessages.some(msg=>msg.id===pin.message_id&&!msg.deleted_at));
    const pinIds=new Set(visiblePins.map(item=>item.message_id));
    if(pinBanner){
      const pinned=visiblePins[0];
      const pinnedMessage=pinned&&roomMessages.find(msg=>msg.id===pinned.message_id);
      pinBanner.classList.toggle('hidden',!pinnedMessage);
      pinBanner.innerHTML=pinnedMessage?'<span class="chat-pin-banner-icon"><i class="fa-solid fa-thumbtack"></i></span><span class="chat-pin-banner-copy"><strong>Pinned message</strong><small>'+safe((pinnedMessage.displayBody||pinnedMessage.body||pinnedMessage.caption||(pinnedMessage.image_path?'Photo':pinnedMessage.audio_path?'Voice message':'Attachment')).slice(0,90))+'</small></span><button type="button" data-pin-jump="'+safe(pinnedMessage.id)+'">View</button>':'';
    }
    let lastDay='';
    const now=Date.now();
    const visibleMessages=roomMessages.filter(msg=>{
      if(msg.expires_at&&new Date(msg.expires_at).getTime()<=now)return false;
      const attachment=attachmentByMessage.get(msg.id);
      const haystack=[msg.displayBody,msg.caption,attachment?.file_name].filter(Boolean).join(' ').toLocaleLowerCase();
      if(searchTerm&&!haystack.includes(searchTerm))return false;
      const hasImage=!!msg.image_path,hasAudio=!!msg.audio_path,hasDocument=!!attachment;
      const hasLink=/(https?:\/\/|www\.)/i.test(msg.body||'');
      if(searchFilter==='text'&&(hasImage||hasAudio||hasDocument||!msg.body))return false;
      if(searchFilter==='photos'&&!hasImage)return false;
      if(searchFilter==='voice'&&!hasAudio)return false;
      if(searchFilter==='documents'&&!hasDocument)return false;
      if(searchFilter==='links'&&!hasLink)return false;
      if(searchFilter==='saved'&&!bookmarkIds.has(msg.id))return false;
      if(searchDateFilter!=='any'){
        const d=new Date(msg.created_at).getTime();
        const age=now-d;
        if(searchDateFilter==='today'&&new Date(msg.created_at).toDateString()!==new Date().toDateString())return false;
        if(searchDateFilter==='week'&&age>7*86400000)return false;
        if(searchDateFilter==='month'&&age>30*86400000)return false;
      }
      return true;
    });
    const nextMessageMarkup=visibleMessages.map(msg=>{
      const day=formatDay(msg.created_at);
      const dayLabel=day!==lastDay?(lastDay=day,'<div class="chat-day-divider" data-day-divider="'+safe(day)+'"><span>'+safe(day)+'</span></div>'):'';
      const mine=msg.sender_id===user.id;
      const sender=senderProfiles.get(msg.sender_id);
      const replied=msg.reply_to?roomMessages.find(item=>item.id===msg.reply_to):null;
      const replyText=replied?.displayBody||replied?.body||replied?.caption||(replied?.audio_path?'Voice message':'Earlier message');
      const replyQuote=msg.reply_to?'<div class="chat-reply-quote"><strong>Replying to</strong><span>'+safe(replyText)+'</span></div>':'';
      const forwardedLabel=msg.forwarded_from_id?'<div class="chat-forwarded-label"><i class="fa-solid fa-share"></i> Forwarded</div>':'';
      const mediaItem=mediaById.get(msg.id)||{};
      const viewReceipt=roomMessageViews.find(item=>item.message_id===msg.id&&item.user_id===user.id);
      const imageContent=msg.view_once&&!mine
        ? (viewReceipt?'<div class="chat-view-once-state"><i class="fa-solid fa-eye-slash"></i><span>View-once photo opened</span></div>':'<button type="button" class="chat-view-once-button" data-view-once="'+safe(msg.id)+'"><i class="fa-solid fa-eye"></i><span>View photo once</span><small>Opens once · short-lived access</small></button>')
        : '<img class="chat-image" src="'+safe(mediaItem.imageUrl||'')+'" alt="Shared image" loading="lazy" decoding="async" fetchpriority="low" data-image-view="'+safe(msg.id)+'">';
      const content=msg.deleted_at
        ? '<p class="chat-deleted">Message deleted</p>'
        : forwardedLabel+replyQuote+(msg.image_path
          ? imageContent+(msg.caption?'<p class="chat-caption">'+safe(msg.caption)+'</p>':'')
          : msg.audio_path
            ? '<div class="chat-audio-player"><div class="chat-audio-label"><i class="fa-solid fa-microphone"></i><span>Voice message</span><small>'+safe(audioDurationLabel(msg.audio_duration_ms))+'</small></div><audio controls preload="none" src="'+safe(mediaItem.audioUrl||'')+'" aria-label="Voice message audio"></audio><button type="button" class="chat-audio-speed" data-audio-speed aria-label="Playback speed 1 times">1×</button></div>'
            : mediaItem.attachment
              ? '<a class="chat-file-card" href="'+safe(mediaItem.fileUrl||'#')+'" target="_blank" rel="noopener noreferrer" download="'+safe(mediaItem.attachment.file_name)+'"><span class="chat-file-icon"><i class="fa-solid fa-file-arrow-down"></i></span><span class="chat-file-details"><strong>'+safe(mediaItem.attachment.file_name)+'</strong><small>'+safe(fileSizeLabel(mediaItem.attachment.file_size))+' · '+safe(mediaItem.attachment.mime_type)+'</small></span><i class="fa-solid fa-download chat-file-download"></i></a>'
              : msg.encryption_version===1?(msg.decryptFailed?'<p class="chat-deleted">🔒 Unable to decrypt on this device</p>':'<p class="chat-bubble-text">'+safe(msg.displayBody)+'</p>'):'<p class="chat-bubble-text">'+safe(msg.body)+'</p>'+linkPreviewMarkup(msg.body));
      const senderLabel=activeRoom.roomType==='group'&&!mine&&!msg.deleted_at?'<span class="chat-sender-name">'+safe(sender?.display_name||sender?.username||'Group member')+'</span>':'';
      const edited=msg.edited_at?'<span class="chat-edited">edited</span>':'';
      const replyButton=!msg.deleted_at?'<button class="chat-reply-message" data-reply="'+safe(msg.id)+'" aria-label="Reply to message"><i class="fa-solid fa-reply"></i></button>':'';
      const forwardButton=!msg.deleted_at&&!msg.image_path&&!msg.audio_path&&!mediaItem.attachment&&msg.body&&msg.encryption_version!==1?'<button type="button" class="chat-forward-message" data-forward="'+safe(msg.id)+'" aria-label="Forward message" title="Forward"><i class="fa-solid fa-share"></i></button>':'';
      const messageReceipt=mine&&activeRoom.roomType!=='group'?roomReceipts.find(item=>item.message_id===msg.id&&item.user_id===activeRoom.peerId):null;
      const receipt=mine&&activeRoom.roomType!=='group'?'<span class="chat-receipt" aria-label="'+(messageReceipt?.read_at&&activeRoom.peerReadReceiptsAllowed!==false?'Seen':messageReceipt?.delivered_at?'Delivered':'Sent')+'">'+(messageReceipt?.read_at&&activeRoom.peerReadReceiptsAllowed!==false?'Seen ✓✓':messageReceipt?.delivered_at?'Delivered ✓✓':'Sent ✓')+'</span>':'';
      const editButton=mine&&!msg.deleted_at&&!msg.image_path&&!msg.audio_path&&!mediaItem.attachment&&msg.encryption_version!==1&&now-new Date(msg.created_at).getTime()<=15*60*1000?'<button class="chat-edit-message" data-edit="'+safe(msg.id)+'" aria-label="Edit message" title="Edit (15 min)"><i class="fa-solid fa-pen"></i></button>':'';
      const copyButton=!msg.deleted_at&&(msg.displayBody||msg.body)?'<button class="chat-copy-message" data-copy="'+safe(msg.id)+'" aria-label="Copy message" title="Copy"><i class="fa-regular fa-copy"></i></button>':'';
      const undoButton=mine&&!msg.deleted_at&&now-new Date(msg.created_at).getTime()<=10*1000?'<button class="chat-unsend-message" data-unsend="'+safe(msg.id)+'" aria-label="Undo send" title="Undo send"><i class="fa-solid fa-rotate-left"></i></button>':'';
      const deleteButton=mine&&!msg.deleted_at?'<button class="chat-delete-message" data-delete="'+safe(msg.id)+'" aria-label="Delete message"><i class="fa-solid fa-trash"></i></button>':'';
      const targetRole=groupMemberRoles.get(msg.sender_id);
      const canModerate=activeRoom.roomType==='group'&&!mine&&!msg.deleted_at&&activeRoom.canModerateMessages&&(targetRole==='member'||(activeRoom.role==='owner'&&targetRole==='admin'));
      const moderateButton=canModerate?'<button type="button" class="chat-moderate-message" data-moderate-message="'+safe(msg.id)+'" aria-label="Remove message as moderator" title="Moderate message"><i class="fa-solid fa-shield-halved"></i></button>':'';
      const selectable=mine&&!msg.deleted_at;
      const selected=selectedMessageIds.has(msg.id);
      const selectButton=selectable?'<button type="button" class="chat-select-message '+(selected?'active':'')+'" data-select-message="'+safe(msg.id)+'" aria-label="Select message"><i class="fa-'+(selected?'solid':'regular')+' fa-square-check"></i></button>':'';
      const bookmarked=bookmarkIds.has(msg.id);
      const pinned=pinIds.has(msg.id);
      const bookmarkButton=!msg.deleted_at?'<button type="button" class="chat-save-message '+(bookmarked?'active':'')+'" data-bookmark="'+safe(msg.id)+'" aria-label="'+(bookmarked?'Remove saved message':'Save message')+'" title="'+(bookmarked?'Saved':'Save message')+'"><i class="fa-'+(bookmarked?'solid':'regular')+' fa-bookmark"></i></button>':'';
      const pinButton=!msg.deleted_at?'<button type="button" class="chat-pin-message '+(pinned?'active':'')+'" data-pin="'+safe(msg.id)+'" aria-label="'+(pinned?'Unpin message':'Pin message')+'" title="'+(pinned?'Unpin':'Pin message')+'"><i class="fa-solid fa-thumbtack"></i></button>':'';
      const reactions=reactionsByMessage.get(msg.id)||[];
      const reactionMarkup=!msg.deleted_at?'<div class="chat-reaction-row">'+['❤️','😂','👍','😮','🎉'].map(emoji=>{
        const matches=reactions.filter(item=>item.emoji===emoji);
        const active=matches.some(item=>item.user_id===user.id);
        return '<button type="button" class="chat-reaction-chip '+(active?'active':'')+'" data-react="'+safe(msg.id)+'" data-emoji="'+emoji+'" aria-label="React '+emoji+'">'+emoji+(matches.length?' <span>'+matches.length+'</span>':'')+'</button>';
      }).join('')+'</div>':'';
      return dayLabel+'<article class="chat-message '+(mine?'mine':'theirs')+'" data-message="'+safe(msg.id)+'"><div class="chat-bubble">'+senderLabel+content+'<div class="chat-message-meta"><time>'+safe(formatTime(msg.created_at))+'</time>'+edited+receipt  +replyButton+forwardButton+copyButton+editButton +undoButton+deleteButton+moderateButton+(!msg.deleted_at?'<button type="button" data-remind="'+safe(msg.id)+'" class="chat-remind-message" title="Remind me"><i class="fa-regular fa-bell"></i></button>':'')+bookmarkButton+pinButton+selectButton+'</div>'+reactionMarkup+'</div></article>';
    }).join('');
    patchMessageList(nextMessageMarkup);
    if(nearBottom) messagesEl.scrollTop=messagesEl.scrollHeight;
    if(messageExpiryTimer)window.clearTimeout(messageExpiryTimer);
    const nextExpiry=roomMessages.map(m=>m.expires_at?new Date(m.expires_at).getTime():0).filter(t=>t>Date.now()).sort((a,b)=>a-b)[0];
    if(nextExpiry)messageExpiryTimer=window.setTimeout(()=>{if(activeRoom)fetchMessages().catch(error=>console.warn('Expiry refresh:',error.message));},Math.max(1000,nextExpiry-Date.now()+150));
  }
  async function fetchMessages() {
    const room=activeRoom;
    if(!room) return;
    const fetchVersion=++messageFetchVersion;
    const roomId=room.id;
    const threadId=activeThreadId;
    const hiddenBefore=room.hiddenBefore;
    const roomType=room.roomType;
    let query=client.from('chat_messages').select('*').eq('room_id',roomId);
    query=threadId?query.eq('thread_id',threadId):query.is('thread_id',null);
    if(hiddenBefore) query=query.gt('created_at',hiddenBefore);
    query=query.or('expires_at.is.null,expires_at.gt.'+new Date().toISOString());
    const {data,error}=await query.order('created_at',{ascending:true}).limit(150);
    if(error) throw error;
    if(fetchVersion!==messageFetchVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    const messages=data||[];
    roomMessages=messages;
    const [receiptResult,reactionResult,attachmentResult,bookmarkResult,pinResult,viewResult]=await Promise.all([
      client.from('chat_message_receipts').select('message_id,user_id,delivered_at,read_at').eq('room_id',roomId),
      client.from('chat_message_reactions').select('id,message_id,user_id,emoji').eq('room_id',roomId),
      client.from('chat_message_attachments').select('id,message_id,user_id,file_path,file_name,file_size,mime_type').eq('room_id',roomId),
      client.from('chat_message_bookmarks').select('id,message_id,user_id').eq('room_id',roomId).eq('user_id',user.id),
      client.from('chat_room_pins').select('id,message_id,pinned_by,created_at').eq('room_id',roomId).order('created_at',{ascending:false}),
      client.from('chat_message_views').select('message_id,user_id,viewed_at').eq('room_id',roomId).eq('user_id',user.id)
    ]);
    if(fetchVersion!==messageFetchVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    if(receiptResult.error){console.warn('Message receipts:',receiptResult.error.message);roomReceipts=[];}else roomReceipts=receiptResult.data||[];
    if(reactionResult.error){console.warn('Message reactions:',reactionResult.error.message);roomReactions=[];}else roomReactions=reactionResult.data||[];
    if(attachmentResult.error){console.warn('Chat attachments:',attachmentResult.error.message);roomAttachments=[];}else roomAttachments=attachmentResult.data||[];
    if(bookmarkResult.error){console.warn('Message bookmarks:',bookmarkResult.error.message);roomBookmarks=[];}else roomBookmarks=bookmarkResult.data||[];
    if(pinResult.error){console.warn('Room pins:',pinResult.error.message);roomPins=[];}else roomPins=pinResult.data||[];
    if(viewResult.error){console.warn('View-once receipts:',viewResult.error.message);roomMessageViews=[];}else roomMessageViews=viewResult.data||[];
    if(roomType==='group') await loadGroupBoard();
    if(fetchVersion!==messageFetchVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    senderProfiles=new Map();
    if(roomType==='group'){
      const senderIds=[...new Set(roomMessages.map(msg=>msg.sender_id).filter(id=>id&&id!==user.id))];
      if(senderIds.length){
        const {data:people,error:profileError}=await client.from('profiles').select('user_id,display_name,username').in('user_id',senderIds);
        if(fetchVersion!==messageFetchVersion||activeRoom?.id!==roomId||activeThreadId!==threadId)return;
        if(profileError) console.warn('Group sender profiles:',profileError.message);
        senderProfiles=new Map((people||[]).map(person=>[person.user_id,person]));
      }
    }
    await renderMessages();
    if(activeRoom?.id!==roomId||activeThreadId!==threadId)return;
    await client.rpc('mark_private_chat_read',{p_room_id:roomId}).then(({error:readError})=>{
      if(readError)console.warn('Read receipt:',readError.message);
      else {
        const current=roomList.find(item=>item.id===roomId);
        if(current)current.unreadCount=0;
        if(activeRoom?.id===roomId)renderRooms();
      }
    });
  }
  function scheduleRealtimeReconnect(roomId){if(realtimeReconnectTimer||!navigator.onLine)return;const delay=Math.min(30000,1000*Math.pow(2,Math.min(realtimeReconnectAttempts,5)))+Math.floor(Math.random()*350);realtimeReconnectAttempts++;realtimeReconnectTimer=window.setTimeout(()=>{realtimeReconnectTimer=null;if(activeRoom&&activeRoom.id===roomId&&document.visibilityState!=='hidden')subscribeRoom();},delay);}
  function scheduleRealtimeMessageRefresh(){if(realtimeRefreshTimer)window.clearTimeout(realtimeRefreshTimer);realtimeRefreshTimer=window.setTimeout(()=>{realtimeRefreshTimer=null;if(activeRoom)fetchMessages().catch(error=>{console.warn('Realtime message refresh:',error.message);setStatus('Connection issue · syncing messages…');});},75);}
  function subscribeRoom() {
    disconnectChannels();
    if(!activeRoom) return;
    const roomId=activeRoom.id;
    let channel=client.channel('room-chat:'+roomId,{config:{private:true}})
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_messages',filter:'room_id=eq.'+roomId},payload=>{
        if(activeRoom?.id!==roomId)return;
        if(payload.eventType==='INSERT'&&payload.new&&((payload.new.thread_id||null)===(activeThreadId||null))){
          const incoming=payload.new;
          const duplicate=roomMessages.findIndex(item=>item.id===incoming.id||item.client_message_id&&item.client_message_id===incoming.client_message_id);
          if(duplicate>=0)roomMessages.splice(duplicate,1,incoming);else roomMessages.push(incoming);
          roomMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
          renderMessages().catch(error=>console.warn('Realtime insert render:',error.message));
          if(incoming.sender_id!==user.id)markRead().catch(error=>console.warn('Realtime read receipt:',error.message));
          const roomRow=roomList.find(item=>item.id===roomId);
          if(roomRow){roomRow.lastMessage=incoming.body||incoming.caption||'New message';roomRow.lastMessageAt=incoming.created_at;renderRooms();}
          return;
        }
        scheduleRealtimeMessageRefresh();
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_message_receipts',filter:'room_id=eq.'+roomId},payload=>{
        if(activeRoom?.id!==roomId)return;
        // Ignore this device's own receipt writes from markRead(); only peer receipts affect our sent-message status.
        if(payload.new?.user_id===user.id)return;
        scheduleRealtimeMessageRefresh();
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'room_members',filter:'room_id=eq.'+roomId},async()=>{
        if(activeRoom?.id!==roomId)return;
        await loadRoomReadState();
        if(activeRoom?.roomType==='group')await loadGroupDetails();
        await loadRooms();
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_message_reactions',filter:'room_id=eq.'+roomId},scheduleRealtimeMessageRefresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_message_attachments',filter:'room_id=eq.'+roomId},scheduleRealtimeMessageRefresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_room_pins',filter:'room_id=eq.'+roomId},scheduleRealtimeMessageRefresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'chat_room_encryption',filter:'room_id=eq.'+roomId},async()=>{
        if(activeRoom?.id!==roomId)return;
        await refreshRoomEncryption();
        scheduleRealtimeMessageRefresh();
      })
      .on('broadcast',{event:'typing'},payload=>{
        const who=payload.payload?.user_id;
        if(privacySettings?.typing_indicators_enabled===false){typingUsers.clear();$('chat-typing').textContent='';return;}
        if(who && who!==user.id && payload.payload?.stopped){typingUsers.delete(who);$('chat-typing').textContent=typingUsers.size?'Typing…':'';}
        else if(who && who!==user.id){
          typingUsers.add(who); $('chat-typing').textContent='Typing…';
          clearTimeout(typingStopTimer);
          typingStopTimer=setTimeout(()=>{$('chat-typing').textContent='';typingUsers.clear();},2200);
        }
      });
    if(activeRoom.roomType==='group'){
      channel
        .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_items',filter:'room_id=eq.'+roomId},()=>{if(activeRoom?.id===roomId)loadGroupBoard();})
        .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_item_votes',filter:'room_id=eq.'+roomId},()=>{if(activeRoom?.id===roomId)loadGroupBoard();})
        .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_join_requests',filter:'room_id=eq.'+roomId},()=>{if(activeRoom?.id===roomId)loadGroupAdminPanel();})
        .on('postgres_changes',{event:'*',schema:'public',table:'chat_group_invite_links',filter:'room_id=eq.'+roomId},()=>{if(activeRoom?.id===roomId)loadGroupAdminPanel();});
    }
    messageChannel=channel.subscribe(state=>{if(!activeRoom||activeRoom.id!==roomId)return;if(state==='SUBSCRIBED'){realtimeReconnectAttempts=0;setStatus(navigator.onLine?'Connected · messages sync in real time':'Offline · waiting for connection');fetchMessages().catch(error=>console.warn('Reconnect sync:',error.message));}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)){setStatus('Reconnecting to chat…');scheduleRealtimeReconnect(roomId);}});
    updateConversationPresence();
  }
  async function loadRoomReadState() {
    if(!activeRoom) return;
    const {data}=await client.from('room_members').select('user_id,last_receipt_at').eq('room_id',activeRoom.id).neq('user_id',user.id);
    const peerId=data?.[0]?.user_id;
    activeRoom.lastReceiptAt=data?.[0]?.last_receipt_at||null;
    activeRoom.peerReadReceiptsAllowed=true;
    if(peerId&&activeRoom.roomType==='direct'){
      const peerSettings=await client.from('user_privacy_settings').select('read_receipts_enabled').eq('user_id',peerId).maybeSingle();
      if(peerSettings.data)activeRoom.peerReadReceiptsAllowed=peerSettings.data.read_receipts_enabled!==false;
    }
    await renderMessages();
  }

  async function openFriendProfile(){
    if(!activeRoom||activeRoom.roomType!=='direct'||!activeRoom.peerId){notify('Friend profile abhi available nahi.',true);return;}
    const roomId=activeRoom.id,peerId=activeRoom.peerId;
    const modal=$('friend-profile-modal');if(!modal)return;
    modal.classList.remove('hidden');
    $('friend-profile-name').textContent='Loading profile…';
    $('friend-profile-username').textContent='';$('friend-profile-bio').textContent='';$('friend-profile-meta').textContent='';
    const {data,error}=await client.from('profiles').select('user_id,display_name,username,bio,avatar_url,is_private').eq('user_id',peerId).maybeSingle();
    if(activeRoom?.id!==roomId||!modal.isConnected)return;
    if(error||!data){$('friend-profile-name').textContent='Profile unavailable';$('friend-profile-bio').textContent='Profile details private ya unavailable hain.';return;}
    $('friend-profile-name').textContent=data.display_name||data.username||'Pvt App member';
    $('friend-profile-username').textContent=data.username?'@'+data.username:'';
    $('friend-profile-bio').textContent=data.bio||'No bio added.';
    $('friend-profile-avatar').src=data.avatar_url||'';
    $('friend-profile-meta').textContent=data.is_private?'Private profile · Friend':'';
  }
  function closeFriendProfile(){$('friend-profile-modal')?.classList.add('hidden');}
  async function openRoom(id) {
    activeThreadId=null; groupItems=[]; groupVotes=[];
    replyingTo=null; searchTerm=''; searchFilter='all'; searchDateFilter='any';
    const search=$('chat-search-input'); if(search) search.value='';
    renderReplyComposer();
    activeRoom=roomList.find(r=>r.id===id)||{id};
    applyChatWallpaper();
    const roomId=activeRoom.id;
    const retentionSeconds=activeRoom.messageRetentionSeconds||0;
    const retentionLabel=retentionSeconds===60?'1 minute':retentionSeconds===3600?'1 hour':retentionSeconds===86400?'1 day':retentionSeconds===604800?'7 days':'Off';
    const retentionButton=$('chat-retention-btn');
    retentionButton?.classList.toggle('is-active',retentionSeconds>0);
    if(retentionButton)retentionButton.title='Disappearing messages: '+retentionLabel;
    window.pvtCallSetRoom?.({roomId:activeRoom.id,roomType:activeRoom.roomType||'invite',memberCount:activeRoom.memberCount||0,title:activeRoom.groupName||'Private contact'});
    renderRooms();
    $('chat-inbox-panel')?.classList.add('hidden');
    $('chat-notification-settings')?.classList.add('hidden');
    $('chat-saved-panel')?.classList.add('hidden');
    $('chat-conversation')?.classList.remove('hidden');
    $('chat-invite-card')?.classList.add('hidden');
    const title=$('chat-conversation-title');
    if(title) title.textContent=activeRoom.roomType==='group'?(activeRoom.groupName||'Group chat'):activeRoom.roomType==='direct'?'Friend chat':'Private conversation';
    updateConversationPresence();
    updateThreadBanner();
    setStatus('Connecting…');
    try{
      await syncRoomMuteButton();
      if(activeRoom?.id!==roomId)return;
      $('chat-group-manage')?.classList.toggle('hidden',activeRoom.roomType!=='group');
      $('chat-group-info')?.classList.add('hidden');
      const avatar=$('chat-conversation-avatar');
      if(avatar){avatar.innerHTML=activeRoom.roomType==='group'&&activeRoom.groupAvatarPath?'<img src="'+safe(SUPABASE_URL+'/storage/v1/object/public/social-avatars/'+activeRoom.groupAvatarPath)+'" alt="Group photo" loading="lazy" decoding="async">':activeRoom.roomType==='group'?'<i class="fa-solid fa-people-group"></i>':'✿';}
      await loadDraft(roomId);
      if(activeRoom?.id!==roomId)return;
      await refreshRoomEncryption();
      if(activeRoom?.id!==roomId)return;
      await fetchMessages();
      if(activeRoom?.id!==roomId)return;
      await renderScheduledMessages();
      if(activeRoom?.id!==roomId)return;
      await loadRoomReadState();
      if(activeRoom?.id!==roomId)return;
      if(activeRoom.roomType==='group') await loadGroupDetails();
      if(activeRoom?.id!==roomId)return;
      subscribeRoom();
      setStatus(activeRoom.roomType==='group'?'Group messages are private to members':'Messages are private to this room');
    }catch(error){if(activeRoom?.id!==roomId)return;setStatus('Could not load messages');notify(error.message,true);}
  }
  function clearPendingVoice() {
    if(pendingVoiceUrl) URL.revokeObjectURL(pendingVoiceUrl);
    pendingVoiceUrl='';pendingVoiceBlob=null;pendingVoiceDuration=0;pendingVoiceMime='';
    $('chat-voice-preview')?.removeAttribute('src');
    $('chat-voice-preview-wrap')?.classList.add('hidden');
    $('chat-voice-send')?.setAttribute('disabled','disabled');
  }
  function stopVoiceTracks() {
    if(voiceTimer) clearInterval(voiceTimer);
    voiceTimer=null;
    if(audioStream) audioStream.getTracks().forEach(track=>track.stop());
    audioStream=null;
  }
  async function startVoiceRecording() {
    if(!user||!activeRoom||mediaRecorder?.state==='recording') return;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){notify('Is browser mein secure microphone recording available nahi hai.',true);return;}
    const roomAtStart=activeRoom.id;
    try{
      audioStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});
      if(!activeRoom||activeRoom.id!==roomAtStart){stopVoiceTracks();return;}
      const candidates=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/ogg'];
      const mimeType=candidates.find(type=>MediaRecorder.isTypeSupported?.(type))||'';
      const recorder=new MediaRecorder(audioStream,mimeType?{mimeType}:undefined);
      mediaRecorder=recorder;
      voiceChunks=[];discardCurrentRecording=false;voiceStartedAt=Date.now();
      $('chat-voice-recording')?.classList.remove('hidden');
      $('chat-voice-record-status').textContent='Recording 0:00 / 2:00';
      $('chat-voice-record')?.classList.add('is-recording');
      $('chat-voice-record')?.setAttribute('aria-label','Stop voice recording');
      recorder.addEventListener('dataavailable',event=>{if(event.data?.size)voiceChunks.push(event.data);});
      recorder.addEventListener('error',event=>{
        discardCurrentRecording=true;
        stopVoiceTracks();
        $('chat-voice-recording')?.classList.add('hidden');
        $('chat-voice-record')?.classList.remove('is-recording');
        $('chat-voice-record')?.setAttribute('aria-label','Record voice message');
        voiceChunks=[];
        if(mediaRecorder===recorder)mediaRecorder=null;
        notify(event.error?.message||'Voice recording mein problem aa gayi. Dobara try karo.',true);
      },{once:true});
      recorder.addEventListener('stop',()=>{
        const duration=Math.min(120000,Date.now()-voiceStartedAt);
        const type=recorder.mimeType||voiceChunks.find(chunk=>chunk.type)?.type||mimeType||'audio/webm';
        const blob=new Blob(voiceChunks,{type});
        stopVoiceTracks();
        $('chat-voice-recording')?.classList.add('hidden');
        $('chat-voice-record')?.classList.remove('is-recording');
        $('chat-voice-record')?.setAttribute('aria-label','Record voice message');
        if(mediaRecorder===recorder)mediaRecorder=null;
        if(discardCurrentRecording||activeRoom?.id!==roomAtStart){voiceChunks=[];if(activeRoom?.id!==roomAtStart)notify('Chat change ho gayi, recording discard kar di.');return;}
        if(duration<1000||!blob.size){notify('Voice message kam az kam 1 second ki honi chahiye.',true);voiceChunks=[];return;}
        if(blob.size>8*1024*1024){notify('Recording 8 MB se chhoti honi chahiye.',true);voiceChunks=[];return;}
        clearPendingVoice();
        pendingVoiceBlob=blob;pendingVoiceDuration=duration;pendingVoiceMime=type;
        pendingVoiceUrl=URL.createObjectURL(blob);
        $('chat-voice-preview').src=pendingVoiceUrl;
        $('chat-voice-duration').textContent=audioDurationLabel(duration);
        $('chat-voice-preview-wrap')?.classList.remove('hidden');
        $('chat-voice-send')?.removeAttribute('disabled');
        voiceChunks=[];
      });
      recorder.start(1000);
      voiceTimer=setInterval(()=>{
        const elapsed=Date.now()-voiceStartedAt;
        const status=$('chat-voice-record-status');
        if(status)status.textContent='Recording '+audioDurationLabel(elapsed)+' / 2:00';
        if(elapsed>=120000)stopVoiceRecording();
      },500);
    }catch(error){
      stopVoiceTracks();
      $('chat-voice-recording')?.classList.add('hidden');
      $('chat-voice-record')?.classList.remove('is-recording');
      $('chat-voice-record')?.setAttribute('aria-label','Record voice message');
      notify(error.name==='NotAllowedError'?'Microphone permission allow karo, phir dobara try karo.':(error.message||'Microphone start nahi hua.'),true);
    }
  }
  function stopVoiceRecording(){if(mediaRecorder?.state==='recording')mediaRecorder.stop();}
  function cancelVoiceRecording(){if(mediaRecorder?.state==='recording'){discardCurrentRecording=true;mediaRecorder.stop();}}
  async function sendVoiceMessage() {
    if(!activeRoom||!user||!pendingVoiceBlob||sending)return;
    const roomId=activeRoom.id;
    const room=activeRoom;
    const replyToId=replyingTo?.id||null;
    const threadId=activeThreadId;
    const voiceBlob=pendingVoiceBlob;
    const voiceDuration=pendingVoiceDuration;
    const voiceMime=pendingVoiceMime;
    if(room.e2eeEnabled){notify('Encrypted chat mein voice messages abhi available nahi.',true);return;}
    if(voiceDuration<1000||voiceDuration>120000)return;
    const uploadMime=(voiceMime.split(';')[0]||'audio/webm').trim().toLowerCase();
    const ext=uploadMime==='audio/mp4'?'m4a':uploadMime==='audio/ogg'?'ogg':uploadMime==='audio/mpeg'?'mp3':uploadMime==='audio/wav'?'wav':'webm';
    const path=roomId+'/'+user.id+'/'+(crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))+'.'+ext;
    const sendButton=$('chat-voice-send');sending=true;if(sendButton)sendButton.disabled=true;
    setStatus('Voice message uploading…');
    try{
      const {error:uploadError}=await client.storage.from('chat-audio').upload(path,voiceBlob,{contentType:uploadMime,upsert:false});
      if(uploadError)throw uploadError;
      const {data:sentMessage,error}=await client.from('chat_messages').insert({room_id:roomId,sender_id:user.id,body:'',audio_path:path,audio_duration_ms:Math.round(voiceDuration),reply_to:replyToId,thread_id:threadId}).select('id').single();
      if(error){await client.storage.from('chat-audio').remove([path]);throw error;}
      window.pvtPush?.send('chat_message',{message_id:sentMessage.id});
      if(activeRoom?.id===roomId){
        if(replyingTo?.id===replyToId){replyingTo=null;renderReplyComposer();}
        if(pendingVoiceBlob===voiceBlob)clearPendingVoice();
        await fetchMessages();
      }
      notify('Voice message send ho gaya.');
    }catch(error){notify(error.message||'Voice message send nahi hua.',true);}
    finally{sending=false;if(sendButton)sendButton.disabled=!pendingVoiceBlob;if(activeRoom?.id===roomId)setStatus('Messages are private to this room');}
  }
  const OFFLINE_DB_NAME='pvt-app-offline-v1';
  function offlineDb(){
    return new Promise((resolve,reject)=>{
      if(!('indexedDB' in window)){reject(new Error('Offline queue supported nahi hai.'));return;}
      const request=indexedDB.open(OFFLINE_DB_NAME,1);
      request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('messages'))db.createObjectStore('messages',{keyPath:'id'});};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error('Offline storage open nahi hua.'));
    });
  }
  async function currentOfflineSession(){
    const {data,error}=await client.auth.getSession();
    if(error||!data.session?.access_token)throw new Error('Secure session unavailable.');
    const token=data.session.access_token.split('.')[1];
    const payload=JSON.parse(atob(token.replace(/-/g,'+').replace(/_/g,'/')));
    const sessionId=payload.session_id||payload.sub;
    if(!sessionId)throw new Error('Session binding unavailable.');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pvt-app-offline-v1:'+sessionId));
    const key=await crypto.subtle.importKey('raw',digest,{name:'AES-GCM'},false,['encrypt','decrypt']);
    return {sessionId,userId:data.session.user.id,key};
  }
  async function queueOfflineText(roomId,body,replyTo,threadId){
    const session=await currentOfflineSession();
    const id=crypto.randomUUID();
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const plaintext=new TextEncoder().encode(JSON.stringify({body,replyTo,threadId}));
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},session.key,plaintext);
    const db=await offlineDb();
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('messages','readwrite');
      tx.objectStore('messages').put({id,userId:session.userId,sessionId:session.sessionId,roomId,iv,ciphertext,createdAt:Date.now()});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Offline message save nahi hua.'));
    });
    db.close();
    return id;
  }
  async function flushOfflineTextQueue(){
    if(!navigator.onLine||!user||!client)return;
    let session,db;
    try{session=await currentOfflineSession();db=await offlineDb();}catch(error){console.warn('Offline queue:',error.message);return;}
    const entries=await new Promise((resolve,reject)=>{
      const tx=db.transaction('messages','readonly'),request=tx.objectStore('messages').getAll();
      request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error);
    });
    for(const entry of entries.filter(item=>item.userId===session.userId&&item.sessionId===session.sessionId).sort((a,b)=>a.createdAt-b.createdAt)){
      try{
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv},session.key,entry.ciphertext);
        const payload=JSON.parse(new TextDecoder().decode(plain));
        const {data:roomEncryption,error:encryptionError}=await client.from('chat_room_encryption').select('enabled').eq('room_id',entry.roomId).maybeSingle();
        if(encryptionError)throw encryptionError;
        if(roomEncryption?.enabled){
          await new Promise((resolve,reject)=>{const tx=db.transaction('messages','readwrite');tx.objectStore('messages').delete(entry.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
          notify('An offline message was removed because this chat now uses encryption. Please send it again in the chat.',true);
          continue;
        }
        const {data:sentMessage,error}=await client.from('chat_messages').insert({
          room_id:entry.roomId,sender_id:session.userId,body:payload.body,
          reply_to:payload.replyTo||null,thread_id:payload.threadId||null,client_message_id:entry.id
        }).select('id').single();
        let messageId=sentMessage?.id;
        if(error){
          const existing=await client.from('chat_messages').select('id').eq('client_message_id',entry.id).maybeSingle();
          if(existing.error||!existing.data)throw error;
          messageId=existing.data.id;
        }
        if(messageId)window.pvtPush?.send('chat_message',{message_id:messageId});
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('messages','readwrite');tx.objectStore('messages').delete(entry.id);
          tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
        });
      }catch(error){console.warn('Offline sync paused:',error.message||error);break;}
    }
    db.close();
    if(activeRoom)await fetchMessages();
  }
  const chatWait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function insertChatMessageWithRetry(payload,id){let lastError;for(let attempt=0;attempt<3;attempt++){const result=await client.from('chat_messages').insert(payload).select('id,created_at').single();if(!result.error)return result.data;lastError=result.error;const existing=await client.from('chat_messages').select('id,created_at').eq('client_message_id',id).maybeSingle();if(existing.data&&existing.data.id)return existing.data;const status=Number(lastError.status||lastError.statusCode||0);const message=String(lastError.message||'').toLowerCase();const retry=!navigator.onLine||[408,425,429,500,502,503,504].includes(status)||/network|fetch|timeout|temporar|connection|gateway/.test(message);if(!retry||attempt===2)throw lastError;await chatWait(500*Math.pow(2,attempt));}throw lastError||new Error('Message send nahi hua.');}
  async function sendText() {
    const input=$('chat-message-input');
    const body=input.value.trim();
    if(!body||!activeRoom||sending) return;
    const roomId=activeRoom.id,room=activeRoom,threadId=activeThreadId,replyToId=replyingTo?.id||null;
    const clientMessageId=crypto.randomUUID();
    const localId='local-'+clientMessageId;
    const localMessage={id:localId,client_message_id:clientMessageId,room_id:roomId,sender_id:user.id,body,reply_to:replyToId,thread_id:threadId,created_at:new Date().toISOString(),displayBody:body,localPending:true};
    sending=true;
    $('chat-send-btn').disabled=true;
    roomMessages.push(localMessage);
    renderMessages().catch(error=>console.warn('Optimistic render:',error.message));
    input.value='';input.style.height='auto';
    if(replyingTo?.id===replyToId){replyingTo=null;renderReplyComposer();}
    try{
      if(room.e2eeEnabled&&!navigator.onLine)throw new Error('Encrypted messages ko abhi online send karna zaroori hai.');
      if(!navigator.onLine){
        await queueOfflineText(roomId,body,replyToId,threadId);
        roomMessages=roomMessages.filter(item=>item.id!==localId);
        notify('Message is device par securely save ho gaya. Internet aate hi send hoga.');
        setStatus('Offline · message queued securely on this device');
        return;
      }
      const encrypted=room.e2eeEnabled?await encryptRoomMessage(roomId,room.peerId,body):{};
      const payload={room_id:roomId,sender_id:user.id,body:room.e2eeEnabled?'':body,...encrypted,reply_to:replyToId,thread_id:threadId,client_message_id:clientMessageId};
      const sentMessage=await insertChatMessageWithRetry(payload,clientMessageId);
      const saved={...payload,id:sentMessage.id,created_at:sentMessage.created_at||localMessage.created_at};
      if(activeRoom?.id===roomId){
        const existingIndex=roomMessages.findIndex(item=>item.client_message_id===clientMessageId||item.id===localId);
        if(existingIndex>=0)roomMessages.splice(existingIndex,1,saved);else roomMessages.push(saved);
        roomMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
        renderMessages().catch(error=>console.warn('Sent message render:',error.message));
        const roomRow=roomList.find(item=>item.id===roomId);
        if(roomRow){roomRow.lastMessage=body;roomRow.lastMessageAt=saved.created_at;renderRooms();}
        clearDraft(roomId).catch(error=>console.warn('Draft clear:',error.message));
      }
      window.pvtPush?.send('chat_message',{message_id:sentMessage.id});
    }catch(error){
      roomMessages=roomMessages.filter(item=>item.id!==localId&&item.client_message_id!==clientMessageId);
      if(activeRoom?.id===roomId){if(!input.value.trim())input.value=body;input.style.height='auto';input.style.height=Math.min(input.scrollHeight,110)+'px';renderMessages().catch(()=>{});}
      notify(error.message,true);
    }finally{
      sending=false;$('chat-send-btn').disabled=false;
      if(activeRoom?.id===roomId)input.focus({preventScroll:true});
    }
  }
  async function setMessageRetention(){
    if(!activeRoom)return;
    const current=activeRoom.messageRetentionSeconds||0;
    const options='0 = Off, 60 = 1 minute, 3600 = 1 hour, 86400 = 1 day, 604800 = 7 days';
    const raw=prompt('New messages kitni der baad chat se disappear hon?\n'+options,String(current));
    if(raw===null)return;
    const seconds=Number(raw);
    if(![0,60,3600,86400,604800].includes(seconds)){notify('Valid option: 0, 60, 3600, 86400 ya 604800.',true);return;}
    const {error}=await client.rpc('set_room_message_retention',{p_room_id:activeRoom.id,p_seconds:seconds});
    if(error){notify(error.message||'Privacy setting save nahi hui.',true);return;}
    activeRoom.messageRetentionSeconds=seconds;
    const room=roomList.find(x=>x.id===activeRoom.id);if(room)room.messageRetentionSeconds=seconds;
    const retentionButton=$('chat-retention-btn');
    retentionButton?.classList.toggle('is-active',seconds>0);
    if(retentionButton)retentionButton.title='Disappearing messages: '+(seconds===60?'1 minute':seconds===3600?'1 hour':seconds===86400?'1 day':seconds===604800?'7 days':'Off');
    notify(seconds?'New messages '+(seconds===60?'1 minute':seconds===3600?'1 hour':seconds===86400?'1 day':'7 days')+' baad disappear hongay.':'Message expiry off kar di.');
  }
  async function openViewOnceMessage(id){
    const msg=roomMessages.find(x=>x.id===id);
    if(!msg||!msg.view_once||!msg.image_path||msg.sender_id===user.id)return;
    const {data:claimed,error}=await client.rpc('claim_view_once_message',{p_message_id:id});
    if(error){notify(error.message||'Photo unavailable hai.',true);return;}
    if(!claimed){notify('Ye view-once photo pehle open ho chuki hai.',true);await fetchMessages();return;}
    const remaining=msg.expires_at?Math.max(1,Math.min(45,Math.ceil((new Date(msg.expires_at).getTime()-Date.now())/1000))):45;
    const {data,error:urlError}=await client.storage.from('chat-images').createSignedUrl(msg.image_path,remaining);
    if(urlError||!data?.signedUrl){notify(urlError?.message||'Photo load nahi hui.',true);await fetchMessages();return;}
    roomMessageViews.push({message_id:id,user_id:user.id,viewed_at:new Date().toISOString()});
    const viewer=$('chat-image-viewer');const image=$('chat-image-viewer-img');
    image.src=data.signedUrl;viewer.classList.remove('hidden');viewer.classList.add('is-view-once');
    if(viewOnceCloseTimer)window.clearTimeout(viewOnceCloseTimer);
    viewOnceCloseTimer=window.setTimeout(()=>{viewer.classList.add('hidden');viewer.classList.remove('is-view-once');image.removeAttribute('src');},45000);
    await fetchMessages();
  }
  async function sendImage(file,caption,viewOnce=false) {
    if(!activeRoom||!file||imageSending) return;
    if(activeRoom.e2eeEnabled){notify('Encrypted chat mein image sharing abhi available nahi; text messages hi encrypted hain.',true);return;}
    if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)){
      notify('JPG, PNG, WEBP ya GIF image choose karo.',true);return;
    }
    if(file.size>MAX_IMAGE_BYTES){notify('Image 5 MB se chhoti honi chahiye.',true);return;}
    const roomId=activeRoom.id;
    const threadId=activeThreadId;
    const replyToId=replyingTo?.id||null;
    const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[file.type];
    const path=roomId+'/'+user.id+'/'+(crypto.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))+'.'+ext;
    imageSending=true;
    setStatus('Image uploading…');
    try{
      const {error:uploadError}=await client.storage.from('chat-images').upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError) throw uploadError;
      const {data:sentMessage,error}=await client.from('chat_messages').insert({room_id:roomId,sender_id:user.id,body:'',caption:caption||null,image_path:path,view_once:!!viewOnce,reply_to:replyToId,thread_id:threadId}).select('id').single();
      if(error){await client.storage.from('chat-images').remove([path]);throw error;}
      window.pvtPush?.send('chat_message',{message_id:sentMessage.id});
      if(activeRoom?.id===roomId){
        if(replyingTo?.id===replyToId){replyingTo=null;renderReplyComposer();}
        $('chat-image-caption').value='';
        $('chat-image-view-once').checked=false;viewOnceNextImage=false;
        $('chat-image-preview-wrap').classList.add('hidden');
        $('chat-image-input').value='';
        await fetchMessages();
      }
      notify('Image send ho gayi.');
    }catch(error){notify(error.message,true);}
    finally{imageSending=false;if(activeRoom?.id===roomId)setStatus('Messages are private to this room');}
  }
  async function sendDocument(file) {
    if(!activeRoom||!file||sending) return;
    if(activeRoom.e2eeEnabled){notify('Encrypted chat mein documents abhi available nahi.',true);return;}
    const allowedTypes=[
      'application/pdf','application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain','text/csv','application/zip'
    ];
    if(!allowedTypes.includes(file.type)){notify('PDF, Word, Excel, PowerPoint, TXT, CSV ya ZIP file choose karo.',true);return;}
    if(file.size<1||file.size>10*1024*1024){notify('File 10 MB se chhoti honi chahiye.',true);return;}
    const roomId=activeRoom.id;
    const replyToId=replyingTo?.id||null;
    const threadId=activeThreadId;
    const room=activeRoom;
    sending=true;
    const input=$('chat-file-input'), sendButton=$('chat-send-btn');
    if(sendButton) sendButton.disabled=true;
    const ext=(file.name.split('.').pop()||'file').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,10)||'file';
    const path=roomId+'/'+user.id+'/'+(crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))+'.'+ext;
    setStatus('Document uploading…');
    let messageId=null;
    try{
      const {error:uploadError}=await client.storage.from('chat-files').upload(path,file,{contentType:file.type,upsert:false});
      if(uploadError) throw uploadError;
      const {data:sentMessage,error:messageError}=await client.from('chat_messages')
        .insert({room_id:roomId,sender_id:user.id,body:'📎 Shared a file',reply_to:replyToId,thread_id:threadId})
        .select('id').single();
      if(messageError){await client.storage.from('chat-files').remove([path]);throw messageError;}
      messageId=sentMessage.id;
      const {error:attachmentError}=await client.from('chat_message_attachments').insert({
        message_id:messageId,room_id:roomId,user_id:user.id,file_path:path,
        file_name:file.name,file_size:file.size,mime_type:file.type
      });
      if(attachmentError){
        const {error:rollbackError}=await client.from('chat_messages').update({
          deleted_at:new Date().toISOString(),body:'Message deleted',caption:null,image_path:null,
          audio_path:null,audio_duration_ms:null,encrypted_payload:null,encryption_version:0,
          encryption_sender_key_id:null,encryption_recipient_key_id:null
        }).eq('id',messageId).eq('sender_id',user.id);
        if(rollbackError)console.warn('Document message rollback:',rollbackError.message);
        await client.storage.from('chat-files').remove([path]);
        throw attachmentError;
      }
      window.pvtPush?.send('chat_message',{message_id:messageId});
      if(activeRoom?.id===roomId){
        if(replyingTo?.id===replyToId){replyingTo=null;renderReplyComposer();}
        if(input) input.value='';
        await fetchMessages();
      }
      notify('Document send ho gaya.');
    }catch(error){notify(error.message||'Document send nahi hua.',true);}
    finally{sending=false;if(sendButton)sendButton.disabled=false;if(activeRoom?.id===roomId)setStatus('Messages are private to this room');}
  }
  async function toggleReaction(messageId,emoji) {
    if(!user||!activeRoom||!messageId||!['❤️','😂','👍','😮','🎉'].includes(emoji)) return;
    const existing=roomReactions.find(item=>item.message_id===messageId&&item.user_id===user.id&&item.emoji===emoji);
    const result=existing
      ? await client.from('chat_message_reactions').delete().eq('id',existing.id).eq('user_id',user.id)
      : await client.from('chat_message_reactions').insert({message_id:messageId,room_id:activeRoom.id,user_id:user.id,emoji});
    if(result.error){notify(result.error.message||'Reaction save nahi hui.',true);return;}
    await fetchMessages();
  }
  async function forwardMessage(messageId) {
    const sourceRoomId=activeRoom?.id;
    const msg=roomMessages.find(item=>item.id===messageId);
    if(!user||!sourceRoomId||!msg||msg.room_id!==sourceRoomId||msg.deleted_at||!msg.body||msg.image_path||msg.audio_path||roomAttachments.some(item=>item.message_id===messageId))return;
    if(msg.view_once||msg.expires_at||msg.encryption_version===1||msg.encrypted_payload){
      notify('View-once, disappearing aur encrypted messages forward nahi kiye ja sakte.',true);
      return;
    }
    const targets=roomList.filter(room=>room.id!==sourceRoomId);
    if(!targets.length){notify('Forward karne ke liye pehle doosri chat ya group banao.',true);return;}
    const choices=targets.map((room,index)=>`${index+1}. ${room.roomType==='group'?(room.groupName||'Group chat'):room.roomType==='direct'?'Friend chat':'Private room'}`).join('\n');
    const answer=prompt('Message kis chat mein forward karna hai? Number enter karo:\n'+choices);
    if(answer===null)return;
    const index=Number.parseInt(answer,10)-1;
    if(!Number.isInteger(index)||index<0||index>=targets.length){notify('Valid chat number select karo.',true);return;}
    const target=targets[index];
    if(activeRoom?.id!==sourceRoomId||!roomList.some(room=>room.id===target.id)){notify('Chat change ho gayi hai. Message dobara select karke forward karo.',true);return;}
    const {data:latestSource,error:sourceError}=await client.from('chat_messages').select('id,room_id,body,image_path,audio_path,deleted_at,view_once,expires_at,encryption_version,encrypted_payload').eq('id',messageId).eq('room_id',sourceRoomId).maybeSingle();
    if(sourceError||!latestSource||latestSource.deleted_at||!latestSource.body||latestSource.image_path||latestSource.audio_path||latestSource.view_once||latestSource.expires_at||latestSource.encryption_version===1||latestSource.encrypted_payload){notify('Ye message ab forward nahi kiya ja sakta.',true);return;}
    if(activeRoom?.id!==sourceRoomId){notify('Chat change ho gayi hai. Dobara try karo.',true);return;}
    const {data:forwarded,error}=await client.from('chat_messages').insert({room_id:target.id,sender_id:user.id,body:latestSource.body,forwarded_from_id:latestSource.id}).select('id').single();
    if(error){notify(error.message||'Message forward nahi hua.',true);return;}
    window.pvtPush?.send('chat_message',{message_id:forwarded.id});
    notify('Message forward ho gaya.');
  }
  function renderSelectionToolbar(){
    let bar=$('chat-selection-toolbar');
    if(!bar&&messagesEl?.parentElement){bar=document.createElement('div');bar.id='chat-selection-toolbar';bar.className='chat-selection-toolbar hidden';messagesEl.parentElement.insertBefore(bar,messagesEl);}
    if(!bar)return;
    const count=selectedMessageIds.size;
    bar.classList.toggle('hidden',count===0);
    bar.innerHTML=count?'<strong>'+count+' selected</strong><button type="button" data-selection-clear>Cancel</button><button type="button" data-selection-delete><i class="fa-solid fa-trash"></i> Delete selected</button>':'';
  }
  async function bulkDeleteSelected(){
    const ids=[...selectedMessageIds];
    const owned=ids.map(id=>roomMessages.find(m=>m.id===id)).filter(m=>m&&m.sender_id===user.id&&!m.deleted_at);
    if(!owned.length)return;
    if(!confirm(owned.length+' selected message(s) ko delete karna hai?'))return;
    let cleanupPending=false,deleteFailed=false;
    for(const msg of owned){
      const {error}=await client.from('chat_messages').update({deleted_at:new Date().toISOString(),body:'Message deleted',caption:null,image_path:null,audio_path:null,audio_duration_ms:null,encrypted_payload:null,encryption_version:0,encryption_sender_key_id:null,encryption_recipient_key_id:null}).eq('id',msg.id).eq('sender_id',user.id);
      if(error){deleteFailed=true;notify('Kuch messages delete nahi huay: '+error.message,true);break;}
      if(msg.image_path){const {error:mediaError}=await client.storage.from('chat-images').remove([msg.image_path]);if(mediaError){cleanupPending=true;console.warn('Bulk image cleanup pending:',mediaError.message);}}
      if(msg.audio_path){const {error:mediaError}=await client.storage.from('chat-audio').remove([msg.audio_path]);if(mediaError){cleanupPending=true;console.warn('Bulk voice cleanup pending:',mediaError.message);}}
      for(const file of roomAttachments.filter(x=>x.message_id===msg.id&&x.user_id===user.id)){
        const {error:storageError}=await client.storage.from('chat-files').remove([file.file_path]);
        if(storageError){
          cleanupPending=true;
          console.warn('Bulk document cleanup pending; metadata retained:',storageError.message);
          continue;
        }
        const {error:rowError}=await client.from('chat_message_attachments').delete().eq('id',file.id).eq('user_id',user.id);
        if(rowError){
          cleanupPending=true;
          console.warn('Bulk document metadata cleanup pending:',rowError.message);
        }
      }
    }
    selectedMessageIds.clear();renderSelectionToolbar();await fetchMessages();
    notify(deleteFailed?'Kuch selected messages delete nahi huay.':cleanupPending?'Messages delete ho gaye, lekin kuch media cleanup pending hai.':'Selected messages delete ho gaye.',deleteFailed||cleanupPending);
  }
  async function openSavedMessages(){
    if(!user){notify('Sign in karke saved messages dekhein.',true);return;}
    $('chat-inbox-panel')?.classList.add('hidden');$('chat-conversation')?.classList.add('hidden');$('chat-saved-panel')?.classList.remove('hidden');
    const list=$('chat-saved-list');if(!list)return;list.innerHTML='<p class="chat-empty-hint">Loading saved messages…</p>';
    const {data:bookmarks,error}=await client.from('chat_message_bookmarks').select('id,message_id,room_id,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(200);
    if(error){list.innerHTML='<p class="chat-empty-hint">Saved messages load nahi huay.</p>';notify(error.message,true);return;}
    if(!bookmarks?.length){list.innerHTML='<div class="chat-saved-empty"><i class="fa-regular fa-bookmark"></i><strong>No saved messages yet</strong><span>Chat mein bookmark icon dabakar messages yahan save karein.</span></div>';return;}
    const ids=[...new Set(bookmarks.map(x=>x.message_id))],roomIds=[...new Set(bookmarks.map(x=>x.room_id))];
    const [{data:messages,error:me},{data:rooms,error:re}]=await Promise.all([client.from('chat_messages').select('id,room_id,sender_id,body,caption,created_at,image_path,audio_path,deleted_at').in('id',ids),client.from('chat_rooms').select('id,room_type,group_name').in('id',roomIds)]);
    if(me||re){list.innerHTML='<p class="chat-empty-hint">Saved messages retrieve nahi huay.</p>';notify((me||re).message,true);return;}
    const mm=new Map((messages||[]).map(x=>[x.id,x])),rm=new Map((rooms||[]).map(x=>[x.id,x]));
    const rows=bookmarks.map(item=>{const msg=mm.get(item.message_id),room=rm.get(item.room_id);if(!msg||msg.deleted_at)return '';const label=room?.room_type==='group'?(room.group_name||'Group chat'):'Private chat';const body=msg.body||msg.caption||(msg.image_path?'Photo':msg.audio_path?'Voice message':'Attachment');return '<article class="chat-saved-item"><div class="chat-saved-item-copy"><strong>'+safe(label)+'</strong><span>'+safe(body.slice(0,180))+'</span><small>'+safe(formatTime(msg.created_at))+'</small></div><button type="button" data-saved-open="'+safe(item.room_id)+'" data-saved-message="'+safe(msg.id)+'">Open</button><button type="button" class="chat-saved-remove" data-saved-remove="'+safe(item.id)+'" aria-label="Remove saved message"><i class="fa-solid fa-bookmark"></i></button></article>';});
    list.innerHTML=rows.filter(Boolean).join('')||'<div class="chat-saved-empty"><i class="fa-regular fa-bookmark"></i><strong>No available saved messages</strong><span>Deleted messages are no longer shown here.</span></div>';
  }
  function returnFromSaved(){ $('chat-saved-panel')?.classList.add('hidden');$('chat-inbox-panel')?.classList.remove('hidden');$('chat-conversation')?.classList.add('hidden');renderRooms();}
  async function removeSavedBookmark(id){const {error}=await client.from('chat_message_bookmarks').delete().eq('id',id).eq('user_id',user.id);if(error){notify(error.message,true);return;}await openSavedMessages();}
  async function toggleBookmark(messageId) {
    if(!user||!activeRoom||!messageId)return;
    const existing=roomBookmarks.find(item=>item.message_id===messageId&&item.user_id===user.id);
    const result=existing
      ? await client.from('chat_message_bookmarks').delete().eq('id',existing.id).eq('user_id',user.id)
      : await client.from('chat_message_bookmarks').insert({message_id:messageId,room_id:activeRoom.id,user_id:user.id});
    if(result.error){notify(result.error.message||'Bookmark update nahi hua.',true);return;}
    await fetchMessages();
  }
  async function togglePin(messageId) {
    if(!user||!activeRoom||!messageId)return;
    const existing=roomPins.find(item=>item.message_id===messageId);
    const result=existing
      ? await client.from('chat_room_pins').delete().eq('id',existing.id)
      : await client.from('chat_room_pins').insert({message_id:messageId,room_id:activeRoom.id,pinned_by:user.id});
    if(result.error){notify(result.error.message||'Pin update nahi hua.',true);return;}
    await fetchMessages();
    notify(existing?'Message unpin ho gaya.':'Message pin ho gaya.');
  }
  function jumpToPinned(messageId){
    const target=messagesEl?.querySelector('[data-message="'+CSS.escape(messageId)+'"]');
    target?.scrollIntoView({behavior:'smooth',block:'center'});
    target?.classList.add('chat-message-highlight');
    setTimeout(()=>target?.classList.remove('chat-message-highlight'),1300);
  }
  function linkPreviewMarkup(body){
    const match=String(body||'').match(/https?:\/\/[^\s<>"']+/i);
    if(!match)return '';
    let url;try{url=new URL(match[0]);if(!['http:','https:'].includes(url.protocol))return '';}catch{return '';}
    const host=url.hostname.replace(/^www\./,'');
    return '<a class="chat-link-preview" href="'+safe(url.href)+'" target="_blank" rel="noopener noreferrer nofollow"><span class="chat-link-preview-icon"><i class="fa-solid fa-arrow-up-right-from-square"></i></span><span class="chat-link-preview-copy"><strong>'+safe(host)+'</strong><small>'+safe(url.pathname==='/'?'Open shared link':url.pathname.slice(0,90))+'</small></span><i class="fa-solid fa-chevron-right"></i></a>';
  }
  async function setMessageReminder(id){
    if(!activeRoom||!user)return;
    const raw=prompt('Reminder date/time: YYYY-MM-DDTHH:mm (e.g. 2027-01-01T18:30)');
    if(!raw)return;
    const due=new Date(raw);
    if(!Number.isFinite(due.getTime())||due.getTime()<Date.now()+60000){notify('Reminder at least 1 minute in the future hona chahiye.',true);return;}
    const note=(prompt('Reminder note (optional)','')||'').trim().slice(0,240);
    const {error}=await client.from('chat_message_reminders').insert({user_id:user.id,room_id:activeRoom.id,message_id:id,remind_at:due.toISOString(),note});
    if(error){notify(error.message||'Reminder save nahi hua.',true);return;}
    notify('Message reminder save ho gaya.');
  }
  async function scheduleCurrentMessage(){
    const input=$('chat-message-input'),body=input?.value.trim();
    if(!activeRoom||!body){notify('Schedule karne se pehle message likhein.',true);return;}
    if(activeRoom.e2eeEnabled){notify('Encrypted chat mein scheduled messages abhi available nahi.',true);return;}
    const offset=new Date().getTimezoneOffset()*60000;
    const localDefault=new Date(Date.now()+3600000-offset).toISOString().slice(0,16);
    const raw=prompt('Message kis date/time par send karna hai? (local time: YYYY-MM-DDTHH:mm)',localDefault);
    if(raw===null)return;
    const due=new Date(raw);
    if(!Number.isFinite(due.getTime())||due.getTime()<Date.now()+60000||due.getTime()>Date.now()+30*86400000){
      notify('Schedule time 1 minute se 30 days ke darmiyan honi chahiye.',true);return;
    }
    const {error}=await client.from('chat_scheduled_messages').insert({
      room_id:activeRoom.id,sender_id:user.id,body,reply_to:replyingTo?.id||null,thread_id:activeThreadId,scheduled_for:due.toISOString()
    });
    if(error){notify(error.message||'Message schedule nahi hua.',true);return;}
    input.value='';input.style.height='auto';await clearDraft(activeRoom.id);
    replyingTo=null;renderReplyComposer();await renderScheduledMessages();
    notify('Message schedule ho gaya. App khuli hogi to scheduled time par send hoga.');
  }
  async function renderScheduledMessages(){
    const target=$('chat-scheduled-list');if(!target||!user||!activeRoom)return;
    const {data,error}=await client.from('chat_scheduled_messages').select('id,body,scheduled_for').eq('room_id',activeRoom.id).eq('sender_id',user.id).is('sent_at',null).is('cancelled_at',null).order('scheduled_for',{ascending:true}).limit(10);
    if(error){target.innerHTML='';return;}
    target.innerHTML=(data||[]).length?'<div class="chat-scheduled-heading">Scheduled messages</div>'+(data||[]).map(item=>'<div class="chat-scheduled-row"><span><strong>'+safe(item.body.slice(0,100))+'</strong><small>'+safe(new Date(item.scheduled_for).toLocaleString())+'</small></span><button type="button" data-scheduled-cancel="'+safe(item.id)+'" aria-label="Cancel scheduled message">Cancel</button></div>').join(''):'';
  }
  async function cancelScheduledMessage(id){
    const {error}=await client.from('chat_scheduled_messages').update({cancelled_at:new Date().toISOString()}).eq('id',id).eq('sender_id',user.id).is('sent_at',null).is('cancelled_at',null);
    if(error){notify(error.message||'Scheduled message cancel nahi hua.',true);return;}
    await renderScheduledMessages();notify('Scheduled message cancel ho gaya.');
  }
  let scheduledMessageCheckBusy=false;
  async function processScheduledMessages(){
    if(!user||!client||!navigator.onLine||scheduledMessageCheckBusy)return;
    scheduledMessageCheckBusy=true;
    try{
      const now=new Date().toISOString();
      const {data:due,error}=await client.from('chat_scheduled_messages').select('id,room_id,sender_id,body,reply_to,thread_id').eq('sender_id',user.id).is('sent_at',null).is('cancelled_at',null).lte('scheduled_for',now).order('scheduled_for',{ascending:true}).limit(10);
      if(error)throw error;
      let changed=false;
      for(const item of due||[]){
        const {data:member,error:memberError}=await client.from('room_members').select('room_id').eq('room_id',item.room_id).eq('user_id',user.id).maybeSingle();
        if(memberError)continue;
        if(!member){await client.from('chat_scheduled_messages').update({cancelled_at:new Date().toISOString()}).eq('id',item.id).is('sent_at',null);continue;}
        const {data:roomEncryption,error:encryptionError}=await client.from('chat_room_encryption').select('enabled').eq('room_id',item.room_id).maybeSingle();
        if(encryptionError)continue;
        if(roomEncryption?.enabled){
          await client.from('chat_scheduled_messages').update({cancelled_at:new Date().toISOString()}).eq('id',item.id).is('sent_at',null).is('cancelled_at',null);
          notify('A scheduled message was cancelled because this chat now uses encryption.',true);
          continue;
        }
        let messageId=null;
        const {data:sent,error:sendError}=await client.from('chat_messages').insert({
          room_id:item.room_id,sender_id:user.id,body:item.body,reply_to:item.reply_to,thread_id:item.thread_id,client_message_id:item.id
        }).select('id').single();
        if(sendError){
          const existing=await client.from('chat_messages').select('id').eq('client_message_id',item.id).maybeSingle();
          if(existing.error||!existing.data)continue;
          messageId=existing.data.id;
        }else messageId=sent.id;
        const {data:marked,error:markError}=await client.from('chat_scheduled_messages').update({sent_at:new Date().toISOString(),sent_message_id:messageId}).eq('id',item.id).is('sent_at',null).is('cancelled_at',null).select('id').maybeSingle();
        if(markError||!marked)continue;
        window.pvtPush?.send('chat_message',{message_id:messageId});
        changed=true;
      }
      if(changed){if(activeRoom)await fetchMessages();await loadRooms();}
      if(activeRoom)await renderScheduledMessages();
    }catch(error){console.warn('Scheduled messages:',error.message||error);}
    finally{scheduledMessageCheckBusy=false;}
  }
  let reminderCheckBusy = false;
  let backgroundCheckTimer = null;
  function runBackgroundChecks() {
    if (document.hidden || !navigator.onLine || !user) return;
    void checkMessageReminders();
    void processScheduledMessages();
  }
  async function checkMessageReminders(){
    if(!user||!client||reminderCheckBusy||document.hidden||!navigator.onLine)return;
    reminderCheckBusy=true;
    try {
      const {data,error}=await client.from('chat_message_reminders').select('id,note').is('notified_at',null).lte('remind_at',new Date().toISOString()).limit(10);
      if(error){console.warn('Reminder check:',error.message);return;}
      for(const item of data||[]){
        const {data:updated,error:updateError}=await client.from('chat_message_reminders').update({notified_at:new Date().toISOString()}).eq('id',item.id).is('notified_at',null).select('id').maybeSingle();
        if(updateError||!updated)continue;
        notify('Message reminder'+(item.note?': '+item.note:'')+' — open Pvt App to view it.');
        if('Notification' in window&&Notification.permission==='granted'){try{new Notification('Pvt App reminder',{body:item.note||'You have a message reminder.'});}catch{}}
      }
    } finally {
      reminderCheckBusy=false;
    }
  }
  async function editMessage(id) {
    const msg=roomMessages.find(m=>m.id===id);
    if(!msg||msg.sender_id!==user.id||msg.image_path||msg.audio_path||roomAttachments.some(item=>item.message_id===id)||msg.deleted_at) return;
    if(Date.now()-new Date(msg.created_at).getTime()>15*60*1000){notify('Message edit karne ki 15-minute limit khatam ho gayi.',true);return;}
    const next=prompt('Edit your message (15 minutes ke andar)',msg.body||'');
    if(next===null) return;
    const body=next.trim();
    if(!body||body.length>4000){notify('Message 1 se 4000 characters ka hona chahiye.',true);return;}
    const {error}=await client.from('chat_messages').update({body,edited_at:new Date().toISOString()}).eq('id',id).eq('sender_id',user.id).is('deleted_at',null);
    if(error) notify(error.message,true); else {await fetchMessages();notify('Message edit ho gaya.');}
  }
  async function copyMessage(id) {
    const msg=roomMessages.find(m=>m.id===id);
    const text=msg?.displayBody||msg?.body||'';
    if(!msg||msg.deleted_at||!text)return;
    try{await navigator.clipboard.writeText(text);notify('Message copied.');}
    catch{notify('Copy permission available nahi hai.',true);}
  }
  function renderReplyComposer(){
    const bar=$('chat-reply-preview'); if(!bar) return;
    if(!replyingTo){bar.classList.add('hidden');bar.innerHTML='';return;}
    const msg=roomMessages.find(item=>item.id===replyingTo.id);
    bar.innerHTML='<div><strong>Replying to</strong><span>'+safe((msg?.displayBody||msg?.body||msg?.caption||'Image').slice(0,100))+'</span></div><button type="button" id="chat-cancel-reply" aria-label="Cancel reply"><i class="fa-solid fa-xmark"></i></button>';
    bar.classList.remove('hidden');
    $('chat-cancel-reply')?.addEventListener('click',()=>{replyingTo=null;renderReplyComposer();});
  }
  const CHAT_WALLPAPERS=['aurora','midnight','ocean','violet'];
  function applyChatWallpaper(){
    const target=$('chat-messages');if(!target||!activeRoom||!user)return;
    let selected='aurora';
    try{selected=localStorage.getItem('pvt-chat-wallpaper:'+user.id+':'+activeRoom.id)||'aurora';}catch(_){}
    if(!CHAT_WALLPAPERS.includes(selected))selected='aurora';
    target.dataset.chatWallpaper=selected;
    const button=$('chat-wallpaper-btn');
    if(button){button.dataset.wallpaper=selected;button.setAttribute('aria-label','Chat wallpaper: '+selected+'. Tap to change.');button.title='Chat wallpaper: '+selected+' · Tap to change';}
  }
  function cycleChatWallpaper(){
    if(!activeRoom||!user)return;
    let current='aurora';
    try{current=localStorage.getItem('pvt-chat-wallpaper:'+user.id+':'+activeRoom.id)||'aurora';}catch(_){}
    const next=CHAT_WALLPAPERS[(CHAT_WALLPAPERS.indexOf(current)+1+CHAT_WALLPAPERS.length)%CHAT_WALLPAPERS.length];
    try{localStorage.setItem('pvt-chat-wallpaper:'+user.id+':'+activeRoom.id,next);}catch(_){notify('Wallpaper is only available for this session on this browser.',true);}
    applyChatWallpaper();notify('Chat wallpaper changed to '+next+'.');
  }

  async function openSharedMediaGallery(filter='all'){
    if(!activeRoom)return;
    const roomId=activeRoom.id;
    const modal=$('chat-media-gallery'),body=$('chat-media-gallery-body'),status=$('chat-media-gallery-status');
    if(!modal||!body)return;
    modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');modal.dataset.filter=filter;
    modal.querySelectorAll('[data-gallery-filter]').forEach(button=>button.classList.toggle('is-active',button.dataset.galleryFilter===filter));
    body.innerHTML='<p class="chat-gallery-loading">Loading shared media…</p>';
    if(status)status.textContent='Recent media from this conversation';
    const now=Date.now(),attachments=new Map(roomAttachments.map(item=>[item.message_id,item]));
    const items=roomMessages.filter(msg=>!msg.deleted_at&&(!msg.expires_at||new Date(msg.expires_at).getTime()>now)&&!msg.view_once&&(msg.image_path||msg.audio_path||attachments.has(msg.id)));
    const visible=items.filter(msg=>filter==='all'||(filter==='photos'&&msg.image_path)||(filter==='voice'&&msg.audio_path)||(filter==='files'&&attachments.has(msg.id)));
    if(!visible.length){body.innerHTML='<div class="chat-gallery-empty"><i class="fa-regular fa-images"></i><strong>No shared '+(filter==='all'?'media':filter)+' yet</strong><span>Photos, voice notes and documents shared in this chat will appear here.</span></div>';return;}
    const prepared=await Promise.all(visible.map(async msg=>{
      const attachment=attachments.get(msg.id)||null,remaining=msg.expires_at?Math.max(1,Math.min(3600,Math.ceil((new Date(msg.expires_at).getTime()-Date.now())/1000))):3600;
      return {msg,attachment,image:msg.image_path?await signedImage(msg.image_path,remaining):'',audio:msg.audio_path?await signedAudio(msg.audio_path,remaining):'',file:attachment?await signedFile(attachment.file_path,remaining):''};
    }));
    if(activeRoom?.id!==roomId||!modal.isConnected)return;
    body.innerHTML=prepared.map(({msg,attachment,image,audio,file})=>{
      if(msg.image_path&&image)return '<button class="chat-gallery-image" type="button" data-gallery-image="'+safe(image)+'" aria-label="Open shared photo"><img src="'+safe(image)+'" alt="Shared photo" loading="lazy" decoding="async"></button>';
      if(msg.audio_path)return '<div class="chat-gallery-audio"><div><i class="fa-solid fa-wave-square"></i><span>Voice message</span><small>'+safe(audioDurationLabel(msg.audio_duration_ms))+'</small></div><audio controls preload="none" src="'+safe(audio)+'" aria-label="Shared voice message"></audio></div>';
      if(attachment)return '<a class="chat-gallery-file" href="'+safe(file||'#')+'" target="_blank" rel="noopener noreferrer" download="'+safe(attachment.file_name)+'"><i class="fa-solid fa-file-arrow-down"></i><span><strong>'+safe(attachment.file_name)+'</strong><small>'+safe(fileSizeLabel(attachment.file_size))+'</small></span><i class="fa-solid fa-download"></i></a>';
      return '';
    }).join('');
  }
  function closeSharedMediaGallery(){
    const modal=$('chat-media-gallery');if(!modal)return;
    modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');
    const body=$('chat-media-gallery-body');if(body)body.innerHTML='';
  }
  function insertComposerEmoji(emoji){
    const input=$('chat-message-input');if(!input)return;
    const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
    input.setRangeText(emoji,start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();
  }
  const CHAT_ACCENTS=['mint','violet','rose','ocean'];
  function applyChatAccent(){
    let accent='mint';try{accent=localStorage.getItem('pvt-chat-accent')||'mint';}catch(_){}
    if(!CHAT_ACCENTS.includes(accent))accent='mint';
    document.documentElement.dataset.chatAccent=accent;
    const select=$('chat-theme-accent');if(select)select.value=accent;
  }
  function saveChatAccent(value){
    if(!CHAT_ACCENTS.includes(value))return;
    try{localStorage.setItem('pvt-chat-accent',value);}catch(_){notify('Theme preference could not be saved on this device.',true);return;}
    applyChatAccent();notify('Accent theme updated.');
  }
  function startReply(id){
    const msg=roomMessages.find(item=>item.id===id); if(!msg||msg.deleted_at)return;
    replyingTo={id:msg.id}; renderReplyComposer(); $('chat-message-input')?.focus();
  }
  async function clearMyHistory(){
    if(!activeRoom||!confirm('Sirf aapki screen se purani chat hide hogi. Doosre member ki chat safe rahegi. Continue?')) return;
    const {error}=await client.rpc('clear_private_chat_history',{p_room_id:activeRoom.id});
    if(error){notify(error.message,true);return;}
    const {data:membership,error:readError}=await client.from('room_members').select('hidden_before').eq('room_id',activeRoom.id).eq('user_id',user.id).single();
    if(readError){notify(readError.message,true);return;}
    activeRoom.hiddenBefore=membership.hidden_before;
    const room=roomList.find(item=>item.id===activeRoom.id); if(room) room.hiddenBefore=membership.hidden_before;
    replyingTo=null;renderReplyComposer();await fetchMessages();notify('Aapki chat history clear ho gayi.');
  }
  async function moderateGroupMessage(id){
    if(!activeRoom||activeRoom.roomType!=='group'||!activeRoom.canModerateMessages)return;
    const reason=(prompt('Reason for removing this group message (minimum 3 characters):')||'').trim();
    if(reason.length<3){notify('Moderation reason zaroori hai.',true);return;}
    if(!confirm('Is member ka message group se remove karna hai?'))return;
    const {error}=await client.rpc('moderate_group_message',{p_message_id:id,p_reason:reason});
    if(error){notify(error.message||'Message moderate nahi hua.',true);return;}
    await fetchMessages();await loadGroupAdminPanel();notify('Group message remove ho gaya.');
  }
  async function deleteMessage(id, undoSend=false) {
    const msg=roomMessages.find(m=>m.id===id);
    if(!msg||msg.sender_id!==user.id)return;
    if(undoSend){
      if(Date.now()-new Date(msg.created_at).getTime()>10*1000){notify('Undo Send ki 10-second limit khatam ho gayi.',true);return;}
    }else if(!confirm('Is message ko delete karna hai?')) return;
    const oldImage=msg.image_path;
    const oldAudio=msg.audio_path;
    const oldAttachments=roomAttachments.filter(item=>item.message_id===id&&item.user_id===user.id);
    const {error}=await client.from('chat_messages').update({deleted_at:new Date().toISOString(),body:'Message deleted',caption:null,image_path:null,audio_path:null,audio_duration_ms:null,encrypted_payload:null,encryption_version:0,encryption_sender_key_id:null,encryption_recipient_key_id:null}).eq('id',id).eq('sender_id',user.id);
    if(error) notify(error.message,true); else {
      let attachmentCleanupPending=false;
      if(oldImage) { const {error:storageError}=await client.storage.from('chat-images').remove([oldImage]); if(storageError){attachmentCleanupPending=true;console.warn('Image cleanup pending:',storageError.message);} }
      if(oldAudio) { const {error:storageError}=await client.storage.from('chat-audio').remove([oldAudio]); if(storageError){attachmentCleanupPending=true;console.warn('Voice cleanup pending:',storageError.message);} }
      for(const attachment of oldAttachments){
        const {error:storageError}=await client.storage.from('chat-files').remove([attachment.file_path]);
        if(storageError){
          attachmentCleanupPending=true;
          console.warn('Document cleanup pending; metadata retained:',storageError.message);
          continue;
        }
        const {error:rowError}=await client.from('chat_message_attachments').delete().eq('id',attachment.id).eq('user_id',user.id);
        if(rowError){
          attachmentCleanupPending=true;
          console.warn('Document metadata cleanup pending:',rowError.message);
        }
      }
      await fetchMessages();
      if(attachmentCleanupPending)notify('Message delete ho gaya, lekin kuch media cleanup pending hai. Safe metadata retain ki gayi hai.',true);
    }
  }
  async function updateTyping() {
    if(!messageChannel||!activeRoom) return;
    if(privacySettings?.typing_indicators_enabled===false){await messageChannel.send({type:'broadcast',event:'typing',payload:{user_id:user.id,stopped:true}});return;}
    await messageChannel.send({type:'broadcast',event:'typing',payload:{user_id:user.id}});
    clearTimeout(typingTimer);
    typingTimer=setTimeout(()=>messageChannel?.send({type:'broadcast',event:'typing',payload:{user_id:user.id,stopped:true}}),1400);
  }
  async function handleAuth(event) {
    event.preventDefault();
    if(!client){notify('Chat service load nahi hui. Internet check karo.',true);return;}
    const form=event.currentTarget;
    const email=form.email.value.trim();
    const password=form.password.value;
    const mode=form.dataset.mode;
    const button=form.querySelector('button[type=submit]');
    button.disabled=true;
    try{
      if(mode==='signup'){
        const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
        if(error) throw error;
        if(!data.session){notify('Account request ho gayi. Email confirmation check karo.');}
        else notify('Account ban gaya.');
      }else{
        const {error}=await client.auth.signInWithPassword({email,password});
        if(error) throw error;
      }
      form.reset();
    }catch(error){notify(error.message,true);}
    finally{button.disabled=false;}
  }

  async function loadNotificationSettings(){
    const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Karachi';
    let result=await client.from('chat_notification_settings').select('*').eq('user_id',user.id).maybeSingle();
    if(result.error)throw result.error;
    let settings=result.data;
    if(!settings){
      const created=await client.from('chat_notification_settings').insert({user_id:user.id,timezone}).select('*').single();
      if(created.error)throw created.error;
      settings=created.data;
    }
    notificationSettings=settings;
    const vipResult=await client.from('chat_vip_contacts').select('vip_user_id,created_at').eq('user_id',user.id).order('created_at',{ascending:true});
    if(vipResult.error)throw vipResult.error;
    vipContacts=vipResult.data||[];
    const ids=vipContacts.map(item=>item.vip_user_id);
    if(ids.length){
      const p=await client.from('profiles').select('user_id,display_name,username').in('user_id',ids);
      if(p.error)throw p.error;
      vipProfiles=p.data||[];
    }else vipProfiles=[];
    const friends=await getFriendProfiles();
    const select=$('chat-vip-select');
    if(select)select.innerHTML='<option value="">Choose a friend…</option>'+friends.filter(p=>!ids.includes(p.user_id)).map(p=>'<option value="'+safe(p.user_id)+'">'+safe(p.display_name||p.username||'Friend')+' (@'+safe(p.username||'')+')</option>').join('');
    $('chat-quiet-enabled').checked=!!settings.quiet_hours_enabled;
    $('chat-quiet-start').value=String(settings.quiet_start||'22:00').slice(0,5);
    $('chat-quiet-end').value=String(settings.quiet_end||'08:00').slice(0,5);
    const timezoneSelect=$('chat-notify-timezone');
    const selectedTimezone=settings.timezone||timezone;
    if(timezoneSelect&&!Array.from(timezoneSelect.options).some(option=>option.value===selectedTimezone)){const option=document.createElement('option');option.value=selectedTimezone;option.textContent=selectedTimezone;timezoneSelect.append(option);}
    if(timezoneSelect)timezoneSelect.value=selectedTimezone;
    $('chat-notify-direct').checked=settings.notify_direct_messages!==false;
    $('chat-notify-group').checked=settings.notify_group_messages!==false;
    $('chat-notify-friend').checked=settings.notify_friend_requests!==false;
    $('chat-vip-bypass').checked=settings.vip_bypass_quiet!==false;
    renderVipContacts();
  }
  function renderVipContacts(){
    const list=$('chat-vip-list');if(!list)return;
    list.innerHTML=vipContacts.length?vipContacts.map(item=>{
      const p=vipProfiles.find(x=>x.user_id===item.vip_user_id)||{};
      return '<div class="chat-vip-row"><span><strong>'+safe(p.display_name||p.username||'Friend')+'</strong><small>@'+safe(p.username||'friend')+'</small></span><button type="button" data-vip-remove="'+safe(item.vip_user_id)+'" aria-label="Remove VIP contact"><i class="fa-solid fa-xmark"></i></button></div>';
    }).join(''):'<p class="chat-empty-hint">No VIP contacts selected yet.</p>';
  }

  async function exportAccountData({download=true}={}){
    if(!user?.id)throw new Error('Sign in to export your data.');
    const uid=user.id;
    const fetchAll=async build=>{
      const all=[];let from=0;const pageSize=500;
      while(true){const {data,error}=await build().range(from,from+pageSize-1);if(error)throw error;const rows=data||[];all.push(...rows);if(rows.length<pageSize)break;from+=pageSize;}
      return all;
    };
    const own=async(table,column='user_id',order='id')=>fetchAll(()=>client.from(table).select('*').eq(column,uid).order(order,{ascending:true}));
    const [profile,roomMemberships,friendRequests,friendships,reactions,attachments,bookmarks,pins,drafts,groupVotes,reminders,createdInvites,joinRequests,privacy,lastSeen,notificationSettings,vipContacts,mutedRooms,deletionRequests,pushSubscriptions,scheduledMessages]=await Promise.all([
      client.from('profiles').select('*').eq('user_id',uid).maybeSingle().then(r=>{if(r.error)throw r.error;return r.data;}),
      own('room_members','user_id','room_id'),fetchAll(()=>client.from('friend_requests').select('*').or('sender_id.eq.'+uid+',receiver_id.eq.'+uid)),
      fetchAll(()=>client.from('friendships').select('*').or('user_low.eq.'+uid+',user_high.eq.'+uid)),
      own('chat_message_reactions'),own('chat_message_attachments'),own('chat_message_bookmarks'),own('chat_room_pins','pinned_by','id'),own('chat_drafts','user_id','room_id'),
      own('chat_group_item_votes'),own('chat_message_reminders'),own('chat_group_invite_links','created_by'),own('chat_group_join_requests'),
      own('user_privacy_settings','user_id','user_id'),own('user_last_seen','user_id','user_id'),own('chat_notification_settings','user_id','user_id'),own('chat_vip_contacts','user_id','vip_user_id'),own('chat_muted_rooms','user_id','room_id'),own('account_deletion_requests','user_id','user_id'),fetchAll(()=>client.from('push_subscriptions').select('id,created_at').eq('user_id',uid).order('id',{ascending:true})),own('chat_scheduled_messages','sender_id','scheduled_for')
    ]);
    const roomIds=[...new Set(roomMemberships.map(x=>x.room_id))];
    const [rooms,messages,groupItems]=roomIds.length?await Promise.all([
      fetchAll(()=>client.from('chat_rooms').select('*').in('id',roomIds)),
      fetchAll(()=>client.from('chat_messages').select('*').in('room_id',roomIds).order('created_at',{ascending:true})),
      fetchAll(()=>client.from('chat_group_items').select('*').in('room_id',roomIds))
    ]):[[],[],[]];
    const exportData={
      exportVersion:1,exportedAt:new Date().toISOString(),
      account:{id:uid,email:user.email||null,createdAt:user.created_at||null,metadata:user.user_metadata||{}},
      profile,rooms,roomMemberships,messages,friendRequests,friendships,reactions,attachments,bookmarks,pins,drafts,groupItems,groupVotes,reminders,
      createdInvites,joinRequests,privacy,lastSeen,notificationSettings,vipContacts,mutedRooms,deletionRequests,pushSubscriptions,scheduledMessages,
      mediaManifest:{images:messages.filter(x=>x.image_path).map(x=>x.image_path),audio:messages.filter(x=>x.audio_path).map(x=>x.audio_path),documents:attachments.map(x=>({path:x.file_path,name:x.file_name,mimeType:x.mime_type,size:x.file_size}))}
    };
    if(download){
      const blob=new Blob([JSON.stringify(exportData,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pvt-app-data-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
      notify('Your data export has been prepared.');
    }
    return exportData;
  }
  function bytesToBase64(bytes){
    let binary='';const chunk=0x8000;
    for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,i+chunk));
    return btoa(binary);
  }
  function base64ToBytes(value){
    const binary=atob(value);const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  async function deriveBackupKey(passphrase,salt){
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function buildEncryptedBackup(passphrase){
    if(!user?.id)throw new Error('Sign in before creating a backup.');
    if(passphrase.length<12)throw new Error('Backup password kam az kam 12 characters ka hona chahiye.');
    const data=await exportAccountData({download:false});
    const eligibleMessages=data.messages.filter(m=>!m.view_once&&!m.deleted_at&&(!m.expires_at||Date.parse(m.expires_at)>Date.now()));
    const eligibleIds=new Set(eligibleMessages.filter(m=>m.sender_id===user.id).map(m=>m.id));
    data.messages=eligibleMessages;
    data.attachments=data.attachments.filter(file=>eligibleIds.has(file.message_id));
    const paths=new Map();
    eligibleMessages.filter(message=>message.sender_id===user.id).forEach(message=>{
      if(message.image_path)paths.set('chat-images:'+message.image_path,{bucket:'chat-images',path:message.image_path});
      if(message.audio_path)paths.set('chat-audio:'+message.audio_path,{bucket:'chat-audio',path:message.audio_path});
    });
    data.attachments.forEach(file=>{if(file.file_path)paths.set('chat-files:'+file.file_path,{bucket:'chat-files',path:file.file_path});});
    const mediaFiles=[];let totalBytes=0;
    for(const item of paths.values()){
      const {data:blob,error}=await client.storage.from(item.bucket).download(item.path);
      if(error)throw new Error('Media backup failed for '+item.path+': '+error.message);
      const bytes=new Uint8Array(await blob.arrayBuffer());totalBytes+=bytes.byteLength;
      if(totalBytes>100*1024*1024)throw new Error('Backup 100 MB se zyada hai. Is batch mein media kam karke dobara backup banayein.');
      mediaFiles.push({bucket:item.bucket,path:item.path,mimeType:blob.type||'application/octet-stream',size:bytes.byteLength,data:bytesToBase64(bytes)});
    }
    const payload={format:'PVTAPP_BACKUP',version:1,createdAt:new Date().toISOString(),accountId:user.id,data,mediaFiles};
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await deriveBackupKey(passphrase,salt);
    const plain=new TextEncoder().encode(JSON.stringify(payload));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
    const envelope={format:'PVTAPP_ENCRYPTED_BACKUP',version:1,kdf:'PBKDF2-SHA-256',iterations:310000,cipher:'AES-256-GCM',salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(encrypted))};
    const blob=new Blob([JSON.stringify(envelope)],{type:'application/vnd.pvtapp.backup+json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pvt-app-backup-'+new Date().toISOString().slice(0,10)+'.pvtbackup';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
    const {error:historyError}=await client.from('account_backup_logs').insert({user_id:user.id,file_size_bytes:blob.size,media_count:mediaFiles.length,message_count:data.messages.length,format_version:1});
    if(historyError)console.warn('Backup created but history could not be saved:',historyError.message);
    await loadBackupHistory();
    notify('Encrypted backup download ho gaya. Password ko safe jagah par rakhein; app ise recover nahi kar sakti.');
    return {size:blob.size,mediaCount:mediaFiles.length,messageCount:data.messages.length};
  }
  async function restoreEncryptedBackup(file,passphrase){
    if(!user?.id)throw new Error('Sign in before restoring a backup.');
    if(!file||file.size>150*1024*1024)throw new Error('Backup file missing hai ya 150 MB limit se badi hai.');
    const envelope=JSON.parse(await file.text());
    if(envelope.format!=='PVTAPP_ENCRYPTED_BACKUP'||envelope.version!==1||envelope.kdf!=='PBKDF2-SHA-256'||envelope.cipher!=='AES-256-GCM')throw new Error('Unsupported ya invalid Pvt App backup file.');
    const key=await deriveBackupKey(passphrase,base64ToBytes(envelope.salt));
    let payload;
    try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(envelope.iv)},key,base64ToBytes(envelope.ciphertext));payload=JSON.parse(new TextDecoder().decode(plain));}
    catch(_){throw new Error('Backup password ghalat hai ya file corrupt/modified hai.');}
    if(payload.format!=='PVTAPP_BACKUP'||payload.version!==1||payload.accountId!==user.id||payload.data?.account?.id!==user.id)throw new Error('Yeh backup current signed-in account ka nahi hai.');
    const roomIds=(payload.data.roomMemberships||[]).filter(x=>x.user_id===user.id).map(x=>x.room_id);
    const {data:members,error:memberError}=await client.from('room_members').select('room_id').eq('user_id',user.id).in('room_id',roomIds.length?roomIds:['00000000-0000-0000-0000-000000000000']);
    if(memberError)throw memberError;
    const accessible=new Set((members||[]).map(x=>x.room_id));
    let restoredMedia=0,restoredMessages=0,restoredDrafts=0,restoredBookmarks=0;
    for(const media of (payload.mediaFiles||[])){
      if(!['chat-images','chat-audio','chat-files'].includes(media.bucket)||typeof media.path!=='string'||media.path.length>500)continue;
      const bytes=base64ToBytes(media.data||'');
      if(bytes.byteLength!==media.size||bytes.byteLength>10*1024*1024)continue;
      const existing=await client.storage.from(media.bucket).download(media.path);
      if(existing.data)continue;
      const {error}=await client.storage.from(media.bucket).upload(media.path,new Blob([bytes],{type:media.mimeType||'application/octet-stream'}),{upsert:false,contentType:media.mimeType||'application/octet-stream'});
      if(!error)restoredMedia++;
      else if(!/already exists|duplicate/i.test(error.message||''))throw new Error('Media restore failed: '+error.message);
    }
    const sourceMessages=(payload.data.messages||[]).filter(m=>m.sender_id===user.id&&accessible.has(m.room_id));
    for(const m of sourceMessages){
      if(!m.id)continue;
      const {data:existingById,error:idError}=await client.from('chat_messages').select('id').eq('id',m.id).maybeSingle();
      if(idError)throw idError;
      if(existingById)continue;
      const {data:existingByClientId,error:clientIdError}=await client.from('chat_messages').select('id').eq('client_message_id',m.id).maybeSingle();
      if(clientIdError)throw clientIdError;
      if(existingByClientId)continue;
      const reply= m.reply_to ? await client.from('chat_messages').select('id').eq('id',m.reply_to).maybeSingle() : {data:null,error:null};
      if(reply.error)throw reply.error;
      const thread=m.thread_id?await client.from('chat_group_items').select('id').eq('id',m.thread_id).eq('room_id',m.room_id).maybeSingle():{data:null,error:null};
      if(thread.error)throw thread.error;
      const record={room_id:m.room_id,sender_id:user.id,body:m.body||'',caption:m.caption||null,image_path:m.image_path||null,audio_path:m.audio_path||null,audio_duration_ms:m.audio_duration_ms||null,encrypted_payload:m.encrypted_payload||null,encryption_version:m.encryption_version||0,encryption_sender_key_id:m.encryption_sender_key_id||null,encryption_recipient_key_id:m.encryption_recipient_key_id||null,created_at:m.created_at,edited_at:m.edited_at||null,deleted_at:m.deleted_at||null,reply_to:reply.data?.id||null,thread_id:thread.data?.id||null,expires_at:m.expires_at||null,view_once:!!m.view_once,client_message_id:m.id};
      const {error}=await client.from('chat_messages').insert(record);
      if(error)throw error;
      restoredMessages++;
    }
    const roomSet=accessible;
    const currentMessages=await client.from('chat_messages').select('id,client_message_id,room_id').eq('sender_id',user.id).not('client_message_id','is',null);
    if(currentMessages.error)throw currentMessages.error;
    const idMap=new Map((currentMessages.data||[]).map(x=>[x.client_message_id,x]));
    for(const attachment of (payload.data.attachments||[]).filter(x=>x.user_id===user.id&&roomSet.has(x.room_id))){
      const restored=idMap.get(attachment.message_id);
      if(!restored)continue;
      const {data:exists,error:lookupError}=await client.from('chat_message_attachments').select('id').eq('message_id',restored.id).eq('file_path',attachment.file_path).maybeSingle();
      if(lookupError)throw lookupError;
      if(exists)continue;
      const {error}=await client.from('chat_message_attachments').insert({message_id:restored.id,room_id:restored.room_id,user_id:user.id,file_path:attachment.file_path,file_name:attachment.file_name,file_size:attachment.file_size,mime_type:attachment.mime_type,created_at:attachment.created_at});
      if(error)throw error;
    }
    for(const draft of (payload.data.drafts||[]).filter(x=>x.user_id===user.id&&roomSet.has(x.room_id))){
      const {error}=await client.from('chat_drafts').upsert({room_id:draft.room_id,user_id:user.id,body:draft.body||'',updated_at:draft.updated_at||new Date().toISOString()},{onConflict:'room_id,user_id'});
      if(error)throw error;restoredDrafts++;
    }
    for(const bookmark of (payload.data.bookmarks||[]).filter(x=>x.user_id===user.id&&roomSet.has(x.room_id))){
      const restored=idMap.get(bookmark.message_id);
      if(!restored)continue;
      const {error}=await client.from('chat_message_bookmarks').upsert({user_id:user.id,room_id:restored.room_id,message_id:restored.id,created_at:bookmark.created_at},{onConflict:'user_id,message_id',ignoreDuplicates:true});
      if(error)throw error;restoredBookmarks++;
    }
    for(const item of (payload.data.scheduledMessages||[]).filter(x=>x.sender_id===user.id&&roomSet.has(x.room_id)&&Date.parse(x.scheduled_for)>Date.now()&&!x.sent_at&&!x.cancelled_at)){
      const {data:exists,error:lookupError}=await client.from('chat_scheduled_messages').select('id').eq('id',item.id).maybeSingle();
      if(lookupError)throw lookupError;
      if(exists)continue;
      const {error}=await client.from('chat_scheduled_messages').insert({id:item.id,room_id:item.room_id,sender_id:user.id,body:item.body,scheduled_for:item.scheduled_for});
      if(error)throw error;
    }
    for(const settings of (payload.data.privacy||[]).filter(x=>x.user_id===user.id)){
      const {user_id,...safeSettings}=settings;const {error}=await client.from('user_privacy_settings').upsert({user_id:user.id,...safeSettings},{onConflict:'user_id'});if(error)throw error;
    }
    for(const settings of (payload.data.notificationSettings||[]).filter(x=>x.user_id===user.id)){
      const {user_id,...safeSettings}=settings;const {error}=await client.from('chat_notification_settings').upsert({user_id:user.id,...safeSettings},{onConflict:'user_id'});if(error)throw error;
    }
    notify('Restore complete: '+restoredMessages+' messages, '+restoredMedia+' media files, '+restoredDrafts+' drafts, '+restoredBookmarks+' bookmarks. Existing records were kept.');
    if(activeRoom)await fetchMessages();
    await loadRooms();
    return {restoredMessages,restoredMedia,restoredDrafts,restoredBookmarks};
  }
  async function loadDeletionRequest(){
    const status=$('chat-delete-request-status'),cancel=$('chat-cancel-delete-request');
    if(!status||!user?.id)return;
    const {data,error}=await client.from('account_deletion_requests').select('status,requested_at').eq('user_id',user.id).maybeSingle();
    if(error)throw error;
    if(!data){status.textContent='No account deletion request is active.';cancel?.classList.add('hidden');return;}
    status.textContent=data.status==='pending'?'Deletion request pending since '+new Date(data.requested_at).toLocaleString():data.status==='processing'?'Deletion request is being processed.':data.status==='completed'?'Deletion request completed.': 'Previous deletion request was cancelled.';
    cancel?.classList.toggle('hidden',data.status!=='pending');
  }
  async function submitDeletionRequest(event){
    event.preventDefault();const form=event.currentTarget,password=form.elements.password.value;
    const confirmed=form.elements.confirm.checked;
    if(!confirmed){notify('Please confirm the deletion request first.',true);return;}
    const button=form.querySelector('button[type=submit]');button.disabled=true;
    try{
      const {data:authData,error:authError}=await client.auth.signInWithPassword({email:user.email,password});
      if(authError)throw new Error('Password verification failed. Check your current password.');
      if(authData.user?.id!==user.id)throw new Error('Signed-in account verification failed.');
      const {data:existing,error:readError}=await client.from('account_deletion_requests').select('status').eq('user_id',user.id).maybeSingle();
      if(readError)throw readError;
      if(existing?.status==='pending'||existing?.status==='processing'){notify('A deletion request is already active.',true);await loadDeletionRequest();return;}
      const payload={user_id:user.id,status:'pending',requested_at:new Date().toISOString(),cancelled_at:null};
      const result=existing
        ? await client.from('account_deletion_requests').update(payload).eq('user_id',user.id)
        : await client.from('account_deletion_requests').insert(payload);
      if(result.error)throw result.error;
      form.reset();await loadDeletionRequest();notify('Deletion request submitted. Your account is still active until an administrator completes the request.');
    }catch(error){notify(error.message||'Could not submit deletion request.',true);}
    finally{button.disabled=false;}
  }
  async function cancelDeletionRequest(){
    if(!user?.id)return;
    const {error}=await client.from('account_deletion_requests').update({status:'cancelled',cancelled_at:new Date().toISOString()}).eq('user_id',user.id).eq('status','pending');
    if(error){notify(error.message,true);return;}
    await loadDeletionRequest();notify('Pending deletion request cancelled.');
  }

  async function loadBackupHistory(){
    const target=$('chat-backup-history');if(!target||!user?.id)return;
    const {data,error}=await client.from('account_backup_logs').select('file_size_bytes,media_count,message_count,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(5);
    if(error){target.textContent='Backup history unavailable.';return;}
    target.innerHTML=(data||[]).length?(data||[]).map(item=>{
      const size=(item.file_size_bytes/1048576).toFixed(1)+' MB';
      return '<div class="chat-security-status">'+safe(new Date(item.created_at).toLocaleString())+' · '+safe(size)+' · '+item.message_count+' messages · '+item.media_count+' media files</div>';
    }).join(''):'<p class="chat-notify-note">No encrypted backup has been created from this account yet.</p>';
  }
  async function loadSupportTickets(){
    const list=$('chat-feedback-list');if(!list||!user?.id)return;
    const {data,error}=await client.from('app_feedback').select('id,category,subject,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(10);
    if(error){list.innerHTML='<p class="chat-notify-note">Feedback history abhi load nahi ho saki.</p>';return;}
    list.innerHTML=(data||[]).length?(data||[]).map(item=>'<article class="chat-feedback-item"><div><strong>'+safe(item.subject)+'</strong><small>'+safe(item.category)+' · '+safe(new Date(item.created_at).toLocaleString())+'</small></div><span class="chat-feedback-status">'+safe(item.status)+'</span></article>').join(''):'<p class="chat-notify-note">Abhi koi feedback submit nahi ki.</p>';
  }
  async function submitAppFeedback(event){
    event.preventDefault();if(!user?.id){notify('Feedback bhejne ke liye sign in karo.',true);return;}
    const form=event.currentTarget,button=form.querySelector('button[type=submit]');
    const category=form.elements.category.value,subject=form.elements.subject.value.trim(),message=form.elements.message.value.trim();
    if(subject.length<4||message.length<10){notify('Subject aur details thori aur clear likho.',true);return;}
    button.disabled=true;button.textContent='Submitting…';
    try{
      const {error}=await client.from('app_feedback').insert({user_id:user.id,category,subject,message});
      if(error)throw error;
      form.reset();$('chat-feedback-status').textContent='Your feedback has been submitted. Thank you.';
      notify('Feedback successfully submit ho gaya.');await loadSupportTickets();
    }catch(error){notify(error.message||'Feedback submit nahi hua.',true);}
    finally{button.disabled=false;button.textContent='Submit feedback';}
  }
  function applyAccessibilityPreferences(){
    let prefs={fontSize:'normal',contrast:false,reduceMotion:false};
    try{const saved=JSON.parse(localStorage.getItem('pvt-app-accessibility')||'{}');prefs={...prefs,...saved};}catch(_){}
    const root=document.documentElement;
    root.dataset.accessFont=prefs.fontSize;
    root.classList.toggle('pvt-high-contrast',!!prefs.contrast);
    root.classList.toggle('pvt-reduce-motion',!!prefs.reduceMotion);
    const font=$('chat-access-font-size'),contrast=$('chat-access-contrast'),motion=$('chat-access-motion');
    if(font)font.value=prefs.fontSize;
    if(contrast)contrast.checked=!!prefs.contrast;
    if(motion)motion.checked=!!prefs.reduceMotion;
  }
  function saveAccessibilityPreferences(){
    const prefs={fontSize:$('chat-access-font-size')?.value||'normal',contrast:!!$('chat-access-contrast')?.checked,reduceMotion:!!$('chat-access-motion')?.checked};
    try{localStorage.setItem('pvt-app-accessibility',JSON.stringify(prefs));}catch(_){}
    applyAccessibilityPreferences();notify('Accessibility preferences saved.');
  }
  async function checkDeviceStorage(){
    const output=$('chat-storage-status'),button=$('chat-check-storage');
    if(!output)return;
    if(!navigator.storage?.estimate){output.textContent='This browser does not provide a storage estimate.';return;}
    if(button)button.disabled=true;
    output.textContent='Checking device storage…';
    try{
      const estimate=await navigator.storage.estimate();
      const used=Number(estimate.usage)||0,quota=Number(estimate.quota)||0;
      const fmt=value=>value>=1073741824?(value/1073741824).toFixed(2)+' GB':value>=1048576?(value/1048576).toFixed(1)+' MB':(value/1024).toFixed(0)+' KB';
      const percent=quota?Math.min(100,Math.round(used/quota*100)):null;
      let persistent='Storage persistence: not reported';
      if(navigator.storage.persisted){try{persistent='Persistent storage: '+(await navigator.storage.persisted()?'enabled':'not enabled');}catch(_){}}
      const capacityNote=percent>=90?' Device storage is nearly full; review downloads and unused files.':percent>=75?' Device storage is getting high.':'';
      output.textContent='Used '+fmt(used)+(quota?' of '+fmt(quota)+' ('+percent+'%)':'')+'. '+persistent+'.'+capacityNote;
    }catch(error){output.textContent='Could not read device storage: '+(error.message||'Unknown error');}
    finally{if(button)button.disabled=false;}
  }
  async function openNotificationSettings(){
    $('chat-inbox-panel')?.classList.add('hidden');
    $('chat-saved-panel')?.classList.add('hidden');
    $('chat-conversation')?.classList.add('hidden');
    $('chat-notification-settings')?.classList.remove('hidden');
    if($('chat-account-email'))$('chat-account-email').textContent='Current email: '+(user?.email||'Unavailable');
    try{await loadNotificationSettings();await loadPrivacySettings();await loadAccountSecurity();await loadDeletionRequest();await loadBackupHistory();await loadSupportTickets();}catch(error){notify(error.message||'Settings load nahi huin.',true);}
  }
  async function saveNotificationSettings(){
    const start=$('chat-quiet-start').value,end=$('chat-quiet-end').value;
    const valid=/^([01]\d|2[0-3]):[0-5]\d$/;
    if(!valid.test(start)||!valid.test(end)){notify('Quiet hours ka valid time select karo.',true);return;}
    const payload={user_id:user.id,quiet_hours_enabled:$('chat-quiet-enabled').checked,quiet_start:start,quiet_end:end,timezone:$('chat-notify-timezone').value,notify_direct_messages:$('chat-notify-direct').checked,notify_group_messages:$('chat-notify-group').checked,notify_friend_requests:$('chat-notify-friend').checked,vip_bypass_quiet:$('chat-vip-bypass').checked,updated_at:new Date().toISOString()};
    const saved=await client.from('chat_notification_settings').upsert(payload,{onConflict:'user_id'}).select('*').single();
    if(saved.error){notify(saved.error.message||'Settings save nahi huin.',true);return;}
    notificationSettings=saved.data;notify('Notification preferences save ho gayin.');
  }
  async function addVipContact(){
    const id=$('chat-vip-select')?.value;if(!id){notify('Pehle friend select karo.',true);return;}
    const {error}=await client.from('chat_vip_contacts').insert({user_id:user.id,vip_user_id:id});
    if(error){notify(error.message||'VIP contact add nahi hua.',true);return;}
    await loadNotificationSettings();notify('VIP contact add ho gaya.');
  }
  async function removeVipContact(id){
    const {error}=await client.from('chat_vip_contacts').delete().eq('user_id',user.id).eq('vip_user_id',id);
    if(error){notify(error.message,true);return;}
    await loadNotificationSettings();notify('VIP contact remove ho gaya.');
  }
  async function syncRoomMuteButton(){
    const button=$('chat-mute-room-btn');if(!button||!activeRoom)return;
    const {data,error}=await client.from('chat_muted_rooms').select('room_id').eq('user_id',user.id).eq('room_id',activeRoom.id).maybeSingle();
    if(error){console.warn('Room mute status:',error.message);return;}
    const muted=!!data;button.classList.toggle('is-muted',muted);button.title=muted?'Unmute this chat':'Mute this chat';button.setAttribute('aria-label',button.title);button.innerHTML=muted?'<i class="fa-solid fa-bell"></i>':'<i class="fa-solid fa-bell-slash"></i>';
  }
  async function toggleRoomMute(){
    if(!activeRoom)return;
    const {data,error}=await client.from('chat_muted_rooms').select('room_id').eq('user_id',user.id).eq('room_id',activeRoom.id).maybeSingle();
    if(error){notify(error.message,true);return;}
    const result=data?await client.from('chat_muted_rooms').delete().eq('user_id',user.id).eq('room_id',activeRoom.id):await client.from('chat_muted_rooms').insert({user_id:user.id,room_id:activeRoom.id});
    if(result.error){notify(result.error.message,true);return;}
    await syncRoomMuteButton();notify(data?'Chat unmuted.':'Chat muted.');
  }


  function decodeJwtPayload(token){try{const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(decodeURIComponent(Array.from(atob(part),c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join('')));}catch(e){return {};}}
  async function loadAccountSecurity(){
    const [factors,session]=await Promise.all([client.auth.mfa.listFactors(),client.auth.getSession()]);if(factors.error)throw factors.error;
    const verified=[...(factors.data?.totp||[]),...(factors.data?.phone||[])].filter(f=>f.status==='verified');
    $('chat-mfa-status').textContent=verified.length?'Two-step verification is enabled.':'Two-step verification is not enabled.';
    $('chat-mfa-enroll')?.classList.toggle('hidden',verified.length>0);$('chat-mfa-remove')?.classList.toggle('hidden',verified.length===0);$('chat-mfa-setup')?.classList.add('hidden');
    const payload=decodeJwtPayload(session.data?.session?.access_token||'');$('chat-current-session').textContent='This device · '+String(payload.session_id||'Unavailable').slice(0,8)+'…';return verified;
  }
  async function startMfaEnrollment(){const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Pvt App authenticator'});if(error)throw error;pendingEnrollFactorId=data.id;$('chat-mfa-qr').src=data.totp.qr_code;$('chat-mfa-setup').classList.remove('hidden');$('chat-mfa-enroll-code').value='';}
  async function verifyMfaEnrollment(){const code=$('chat-mfa-enroll-code').value.trim();if(!/^[0-9]{6}$/.test(code))throw new Error('Enter a valid 6-digit code.');const ch=await client.auth.mfa.challenge({factorId:pendingEnrollFactorId});if(ch.error)throw ch.error;const v=await client.auth.mfa.verify({factorId:pendingEnrollFactorId,challengeId:ch.data.id,code});if(v.error)throw v.error;pendingEnrollFactorId=null;await client.auth.refreshSession();await loadAccountSecurity();notify('Two-step verification enabled.');}
  async function removeMfaFactor(){const f=await client.auth.mfa.listFactors();if(f.error)throw f.error;const factor=[...(f.data?.totp||[])].find(x=>x.status==='verified');if(!factor)throw new Error('No verified authenticator found.');if(!confirm('Turn off two-step verification for this account?'))return;const r=await client.auth.mfa.unenroll({factorId:factor.id});if(r.error)throw r.error;await client.auth.refreshSession();await loadAccountSecurity();notify('Authenticator removed.');}
  async function signOutOtherDevices(){if(!confirm('Sign out all other devices and browsers? This device will stay signed in.'))return;const {error}=await client.auth.signOut({scope:'others'});if(error)throw error;notify('Other sessions have been signed out.');}
  async function beginMfaGate(isCurrent=()=>true){const f=await client.auth.mfa.listFactors();if(!isCurrent())return false;if(f.error)throw f.error;const factor=[...(f.data?.totp||[])].find(x=>x.status==='verified');if(!factor)return false;const aal=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(!isCurrent())return false;if(aal.error)throw aal.error;if(aal.data?.currentLevel==='aal2')return false;const ch=await client.auth.mfa.challenge({factorId:factor.id});if(!isCurrent())return false;if(ch.error)throw ch.error;pendingMfaFactorId=factor.id;pendingMfaChallengeId=ch.data.id;$('chat-inbox-panel')?.classList.add('hidden');$('chat-notification-settings')?.classList.add('hidden');$('chat-mfa-gate')?.classList.remove('hidden');$('chat-mfa-login-code').value='';$('chat-mfa-gate-status').textContent='';return true;}
  async function verifyMfaLogin(event){event.preventDefault();const code=$('chat-mfa-login-code').value.trim();if(!/^[0-9]{6}$/.test(code)){notify('Enter a valid 6-digit code.',true);return;}const {error}=await client.auth.mfa.verify({factorId:pendingMfaFactorId,challengeId:pendingMfaChallengeId,code});if(error){$('chat-mfa-gate-status').textContent=error.message;return;}await client.auth.refreshSession();pendingMfaFactorId=null;pendingMfaChallengeId=null;$('chat-mfa-gate').classList.add('hidden');await onSession((await client.auth.getSession()).data.session);}
  async function onSession(session) {
    const revision=++sessionRevision;
    const nextUser=session?.user||null;
    const nextUserId=nextUser?.id||null;
    if(user?.id&&user.id!==nextUserId){
      stopPrivacyPresence();disconnectChannels();
      activeRoom=null;roomList=[];roomMessages=[];roomReactions=[];roomAttachments=[];
      roomBookmarks=[];roomPins=[];roomMessageViews=[];roomReceipts=[];
      groupItems=[];groupVotes=[];activeThreadId=null;selectedMessageIds.clear();
      senderProfiles.clear();groupMemberRoles.clear();signedMediaUrlCache.clear();
      privacySettings=null;notificationSettings=null;vipContacts=[];vipProfiles=[];
      if(messagesEl)messagesEl.innerHTML='';
    }
    user=nextUser;
    loadPinnedRooms();
    const isCurrent=()=>revision===sessionRevision&&((user?.id||null)===nextUserId);
    if(passwordRecovery){
      authPanel?.classList.remove('hidden'); roomPanel?.classList.add('hidden');
      $('chat-signin-form')?.classList.add('hidden'); $('chat-signup-form')?.classList.add('hidden');
      $('chat-recovery-form')?.classList.remove('hidden'); return;
    }
    if(!nextUser){
      stopPrivacyPresence();showAuth();activeRoom=null;roomList=[];roomMessages=[];
      if(messagesEl)messagesEl.innerHTML='';
      setStatus('Sign in to open your private chat');return;
    }
    showApp();
    try{
      if(await beginMfaGate(isCurrent))return;
      if(!isCurrent())return;
      if(!isCurrent())return;
      $('chat-mfa-gate')?.classList.add('hidden');
      await loadNotificationSettings();
      if(!isCurrent())return;
      await loadPrivacySettings();
      if(!isCurrent())return;
      await loadAccountSecurity();
      if(!isCurrent())return;
      await loadRooms();
      if(!isCurrent())return;
      const requestedRoom=new URLSearchParams(location.search).get('room');
      if(requestedRoom && roomList.some(room=>room.id===requestedRoom)) await openRoom(requestedRoom);
    }catch(error){if(isCurrent())notify(error.message,true);}
  }
  function init() {
    window.addEventListener('online',()=>{setStatus('Back online · reconnecting and syncing…');if(activeRoom)subscribeRoom();flushOfflineTextQueue();});
    window.addEventListener('offline',()=>setStatus('Offline · new text messages will be queued securely'));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveLastSeen();});
    window.addEventListener('pagehide',saveLastSeen);
    if(!client){notify('Supabase library load nahi hui.',true);return;}
    $('chat-signin-form')?.addEventListener('submit',handleAuth);
    $('chat-recovery-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget;const password=form.elements.password.value,confirmPassword=form.elements.confirmPassword.value;
      if(password.length<8){notify('Password kam az kam 8 characters ka hona chahiye.',true);return;}
      if(password!==confirmPassword){notify('Dono passwords match nahi karte.',true);return;}
      const button=form.querySelector('button[type=submit]');button.disabled=true;
      try{const {error}=await client.auth.updateUser({password});if(error)throw error;passwordRecovery=false;form.reset();$('chat-recovery-form')?.classList.add('hidden');$('chat-signin-form')?.classList.remove('hidden');notify('Password update ho gaya. Ab naye password se sign in karo.');}
      catch(error){notify(error.message,true);}finally{button.disabled=false;}
    });
    $('chat-recovery-back')?.addEventListener('click',()=>{passwordRecovery=false;$('chat-recovery-form')?.classList.add('hidden');$('chat-signin-form')?.classList.remove('hidden');});
    $('chat-forgot-password')?.addEventListener('click',async()=>{
      const email=$('chat-signin-form')?.elements.email?.value.trim();
      if(!email){notify('Pehle apna email enter karo.',true);return;}
      const button=$('chat-forgot-password');button.disabled=true;
      try{const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});if(error)throw error;notify('Agar is email par account hai to reset link bhej diya gaya hai. Inbox aur spam folder check karo.');}
      catch(error){notify(error.message,true);}finally{button.disabled=false;}
    });
    $('chat-signup-form')?.addEventListener('submit',handleAuth);
    $('chat-show-signup')?.addEventListener('click',()=>{$('chat-signin-form').classList.add('hidden');$('chat-signup-form').classList.remove('hidden');});
    $('chat-show-signin')?.addEventListener('click',()=>{$('chat-signup-form').classList.add('hidden');$('chat-signin-form').classList.remove('hidden');});
    $('chat-open-saved')?.addEventListener('click',openSavedMessages);
    $('chat-open-notification-settings')?.addEventListener('click',openNotificationSettings);
    $('chat-notification-settings-back')?.addEventListener('click',()=>{$('chat-notification-settings')?.classList.add('hidden');$('chat-inbox-panel')?.classList.remove('hidden');});
    $('chat-privacy-save')?.addEventListener('click',savePrivacySettings);
    $('chat-feedback-form')?.addEventListener('submit',submitAppFeedback);
    $('chat-access-font-size')?.addEventListener('change',saveAccessibilityPreferences);
    $('chat-access-contrast')?.addEventListener('change',saveAccessibilityPreferences);
    $('chat-access-motion')?.addEventListener('change',saveAccessibilityPreferences);
    $('chat-check-storage')?.addEventListener('click',checkDeviceStorage);
    $('chat-export-data')?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await exportAccountData();}catch(error){notify(error.message||'Data export failed.',true);}finally{button.disabled=false;}});
    $('chat-create-backup-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,pass=form.elements.backupPassword.value,confirm=form.elements.confirmPassword.value,button=form.querySelector('button[type=submit]');
      if(pass!==confirm){notify('Backup passwords match nahi karte.',true);return;}
      button.disabled=true;button.textContent='Creating encrypted backup…';
      try{const result=await buildEncryptedBackup(pass);notify('Backup ready · '+result.messageCount+' messages · '+result.mediaCount+' media files.');form.reset();}
      catch(error){notify(error.message||'Backup create nahi hua.',true);}
      finally{button.disabled=false;button.textContent='Create encrypted backup';}
    });
    $('chat-restore-backup-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,file=form.elements.backupFile.files?.[0],pass=form.elements.backupPassword.value,confirmed=form.elements.confirmRestore.checked,button=form.querySelector('button[type=submit]');
      if(!confirmed){notify('Restore confirmation required hai.',true);return;}
      button.disabled=true;button.textContent='Validating & restoring…';
      try{await restoreEncryptedBackup(file,pass);form.reset();}
      catch(error){notify(error.message||'Restore failed.',true);}
      finally{button.disabled=false;button.textContent='Validate & restore backup';}
    });
    $('chat-delete-account-form')?.addEventListener('submit',submitDeletionRequest);
    $('chat-cancel-delete-request')?.addEventListener('click',cancelDeletionRequest);
    $('chat-change-password-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,currentPassword=form.elements.currentPassword.value,newPassword=form.elements.newPassword.value,confirmPassword=form.elements.confirmPassword.value;
      if(newPassword.length<8){notify('New password kam az kam 8 characters ka hona chahiye.',true);return;}
      if(newPassword!==confirmPassword){notify('Dono new passwords match nahi karte.',true);return;}
      if(currentPassword===newPassword){notify('New password purane password se different hona chahiye.',true);return;}
      const button=form.querySelector('button[type=submit]');button.disabled=true;
      try{const {error}=await client.auth.updateUser({password:newPassword,current_password:currentPassword});if(error)throw error;form.reset();notify('Password successfully change ho gaya.');}
      catch(error){notify(error.message,true);}finally{button.disabled=false;}
    });
    $('chat-change-email-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,newEmail=form.elements.newEmail.value.trim(),currentPassword=form.elements.currentPassword.value;
      if(!newEmail||newEmail.toLowerCase()===String(user?.email||'').toLowerCase()){notify('Naya email current email se different enter karo.',true);return;}
      const button=form.querySelector('button[type=submit]');button.disabled=true;
      try{const {error}=await client.auth.updateUser({email:newEmail,current_password:currentPassword});if(error)throw error;form.reset();notify('Email change request sent. New email aur current email inbox check karo for confirmation.');}
      catch(error){notify(error.message,true);}finally{button.disabled=false;}
    });

    $('chat-mfa-enroll')?.addEventListener('click',async()=>{try{await startMfaEnrollment();}catch(e){notify(e.message,true);}});
    $('chat-mfa-verify-enroll')?.addEventListener('click',async()=>{try{await verifyMfaEnrollment();}catch(e){notify(e.message,true);}});
    $('chat-mfa-cancel-enroll')?.addEventListener('click',async()=>{if(pendingEnrollFactorId){const r=await client.auth.mfa.unenroll({factorId:pendingEnrollFactorId});if(r.error)notify(r.error.message,true);pendingEnrollFactorId=null;}$('chat-mfa-setup')?.classList.add('hidden');});
    $('chat-mfa-remove')?.addEventListener('click',async()=>{try{await removeMfaFactor();}catch(e){notify(e.message,true);}});
    $('chat-signout-others')?.addEventListener('click',async()=>{try{await signOutOtherDevices();}catch(e){notify(e.message,true);}});
    $('chat-mfa-challenge-form')?.addEventListener('submit',verifyMfaLogin);
    $('chat-mfa-gate-signout')?.addEventListener('click',async()=>{await client.auth.signOut();showAuth();});
    $('chat-notification-save')?.addEventListener('click',saveNotificationSettings);
    $('chat-vip-add')?.addEventListener('click',addVipContact);
    $('chat-vip-list')?.addEventListener('click',e=>{const b=e.target.closest('[data-vip-remove]');if(b)removeVipContact(b.dataset.vipRemove);});
    $('chat-mute-room-btn')?.addEventListener('click',toggleRoomMute);
    $('chat-wallpaper-btn')?.addEventListener('click',cycleChatWallpaper);
    $('chat-open-media-gallery')?.addEventListener('click',()=>openSharedMediaGallery('all'));
    $('chat-media-gallery-close')?.addEventListener('click',closeSharedMediaGallery);
    $('chat-media-gallery')?.addEventListener('click',event=>{if(event.target.id==='chat-media-gallery')closeSharedMediaGallery();});
    $('chat-media-gallery-body')?.addEventListener('click',event=>{
      const photo=event.target.closest('[data-gallery-image]');if(!photo)return;
      const viewer=$('chat-image-viewer');$('chat-image-viewer-img').src=photo.dataset.galleryImage||'';viewer?.classList.remove('hidden');closeSharedMediaGallery();
    });
    $('chat-media-gallery')?.querySelectorAll('[data-gallery-filter]').forEach(button=>button.addEventListener('click',()=>openSharedMediaGallery(button.dataset.galleryFilter)));
    $('chat-emoji-toggle')?.addEventListener('click',()=>{
      const tray=$('chat-emoji-tray');if(!tray)return;
      const opening=tray.classList.contains('hidden');tray.classList.toggle('hidden',!opening);
      $('chat-emoji-toggle')?.setAttribute('aria-expanded',String(opening));
    });
    $('chat-emoji-tray')?.addEventListener('click',event=>{
      const button=event.target.closest('[data-chat-emoji]');if(!button)return;
      insertComposerEmoji(button.dataset.chatEmoji||'');$('chat-emoji-tray')?.classList.add('hidden');$('chat-emoji-toggle')?.setAttribute('aria-expanded','false');
    });
    $('chat-theme-accent')?.addEventListener('change',event=>saveChatAccent(event.target.value));
    applyChatAccent();
    messagesEl?.addEventListener('click',event=>{
      const speed=event.target.closest('[data-audio-speed]');if(!speed)return;
      const player=speed.parentElement?.querySelector('audio');if(!player)return;
      const rates=[1,1.25,1.5,2],current=Number(player.playbackRate)||1,next=rates[(rates.indexOf(current)+1)%rates.length];
      player.playbackRate=next;speed.textContent=next+'×';speed.setAttribute('aria-label','Playback speed '+next+' times');
    });
    runBackgroundChecks();
    if (!backgroundCheckTimer) backgroundCheckTimer = window.setInterval(runBackgroundChecks, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) runBackgroundChecks(); });
    window.addEventListener('online', runBackgroundChecks);
    $('chat-schedule-message')?.addEventListener('click',scheduleCurrentMessage);
    $('chat-e2ee-btn')?.addEventListener('click',toggleRoomEncryption);
    $('chat-e2ee-note')?.addEventListener('click',event=>{if(event.target.closest('[data-e2ee-verify]'))verifyPeerEncryptionFingerprint();});
    // Make the direct-chat identity controls open the friend's profile.
    const friendAvatar=$('chat-conversation-avatar');
    const friendTitle=$('chat-conversation-title');
    [friendAvatar,friendTitle].forEach(control=>{
      if(!control)return;
      control.setAttribute('role','button');
      control.setAttribute('tabindex','0');
      control.setAttribute('aria-label','View friend profile');
      control.addEventListener('click',()=>openFriendProfile());
      control.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();openFriendProfile();}
      });
    });
    $('friend-profile-close')?.addEventListener('click',closeFriendProfile);
    $('friend-profile-modal')?.addEventListener('click',event=>{
      if(event.target.id==='friend-profile-modal')closeFriendProfile();
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape')closeFriendProfile();
    });
    $('chat-scheduled-list')?.addEventListener('click',event=>{const button=event.target.closest('[data-scheduled-cancel]');if(button)cancelScheduledMessage(button.dataset.scheduledCancel);});

    $('chat-saved-back')?.addEventListener('click',returnFromSaved);
    $('chat-saved-list')?.addEventListener('click',async e=>{
      const remove=e.target.closest('[data-saved-remove]');if(remove){await removeSavedBookmark(remove.dataset.savedRemove);return;}
      const open=e.target.closest('[data-saved-open]');if(open){const roomId=open.dataset.savedOpen,messageId=open.dataset.savedMessage;$('chat-saved-panel')?.classList.add('hidden');$('chat-saved-panel')?.classList.add('hidden');await openRoom(roomId);setTimeout(()=>jumpToPinned(messageId),400);}
    });
    $('chat-signout')?.addEventListener('click',async()=>{await saveLastSeen();stopPrivacyPresence();await client.auth.signOut();activeRoom=null;roomList=[];showAuth();});
    $('chat-create-group')?.addEventListener('click',async()=>{try{await openGroupModal('create');}catch(e){notify(e.message,true);}});
    $('chat-group-save')?.addEventListener('click',saveGroupModal);
    $('chat-group-cancel')?.addEventListener('click',closeGroupModal);
    $('chat-group-manage')?.addEventListener('click',async()=>{try{if(activeRoom?.roomType==='group')$('chat-group-info')?.classList.toggle('hidden');if(!$('chat-group-info')?.classList.contains('hidden'))await loadGroupDetails();}catch(e){notify(e.message,true);}});
    $('chat-group-add')?.addEventListener('click',async()=>{try{await openGroupModal('add');}catch(e){notify(e.message,true);}});
    $('chat-group-leave')?.addEventListener('click',leaveGroup);
    $('chat-group-rename')?.addEventListener('click',renameGroup);
    $('chat-group-delete')?.addEventListener('click',deleteGroup);
    $('chat-group-avatar-trigger')?.addEventListener('click',()=>$('chat-group-avatar-file')?.click());
    $('chat-group-avatar-file')?.addEventListener('change',e=>uploadGroupAvatar(e.target.files?.[0]));
    $('chat-group-members')?.addEventListener('click',e=>{const transfer=e.target.closest('[data-transfer-owner]');if(transfer){transferGroupOwnership(transfer.dataset.transferOwner);return;}const role=e.target.closest('[data-role-user]');if(role){changeGroupRole(role.dataset.roleUser,role.dataset.roleCurrent);return;}const b=e.target.closest('[data-group-remove]');if(b)removeGroupMember(b.dataset.groupRemove);});
    $('chat-group-permissions')?.addEventListener('click',e=>{if(e.target.closest('#chat-group-permissions-save'))saveGroupRolePermissions();});
    $('chat-group-settings')?.addEventListener('click',updateGroupSettings);
    $('chat-group-invite-create')?.addEventListener('click',createGroupInvite);
    $('chat-group-requests')?.addEventListener('click',e=>{const a=e.target.closest('[data-join-approve]');if(a){reviewGroupRequest(a.dataset.joinApprove,true);return;}const d=e.target.closest('[data-join-reject]');if(d)reviewGroupRequest(d.dataset.joinReject,false);});
    $('chat-group-invites')?.addEventListener('click',async e=>{const copy=e.target.closest('[data-copy-group-code]');if(copy){await navigator.clipboard?.writeText(copy.dataset.copyGroupCode);notify('Invite code copied.');return;}const revoke=e.target.closest('[data-revoke-group-code]');if(revoke){const {error}=await client.rpc('revoke_group_invite',{p_room_id:activeRoom.id,p_code:revoke.dataset.revokeGroupCode});if(error)notify(error.message,true);else{await loadGroupAdminPanel();notify('Invite revoke ho gaya.');}}});
    $('chat-group-join-btn')?.addEventListener('click',()=>{const input=$('chat-group-join-code');if(input?.value.trim())joinGroupWithCode(input.value.trim());});
    $('chat-create-thread')?.addEventListener('click',()=>createGroupItem('thread'));
    $('chat-create-poll')?.addEventListener('click',()=>createGroupItem('poll'));
    $('chat-create-task')?.addEventListener('click',()=>createGroupItem('task'));
    $('chat-group-board-list')?.addEventListener('click',e=>{const t=e.target.closest('[data-thread-open]');if(t){openGroupThread(t.dataset.threadOpen);return;}const v=e.target.closest('[data-poll-vote]');if(v){voteOnGroupPoll(v.dataset.pollVote,v.dataset.pollChoice);return;}const task=e.target.closest('[data-task-toggle]');if(task)toggleGroupTask(task.dataset.taskToggle);});
    $('chat-thread-banner')?.addEventListener('click',e=>{if(e.target.closest('[data-thread-back]'))closeGroupThread();});
    loadPinnedRooms();
    chatRoomList?.addEventListener('click',e=>{
      const pin=e.target.closest('[data-pin-room]');
      if(pin){e.preventDefault();e.stopPropagation();togglePinnedRoom(pin.dataset.pinRoom);return;}
      const row=e.target.closest('[data-room]');if(row)openRoom(row.dataset.room);
    });
    chatRoomList?.addEventListener('keydown',e=>{
      const row=e.target.closest('[data-room]');
      if(row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openRoom(row.dataset.room);}
    });
    document.querySelectorAll('[data-inbox-filter]').forEach(button=>button.addEventListener('click',()=>setInboxFilter(button.dataset.inboxFilter)));
    $('chat-inbox-search')?.addEventListener('input',renderRooms);
    $('chat-inbox-back')?.addEventListener('click',()=>{activeThreadId=null;$('chat-conversation')?.classList.add('hidden');$('chat-inbox-panel')?.classList.remove('hidden');disconnectChannels();renderRooms();});
    $('chat-find-friends')?.addEventListener('click',()=>{if(typeof window.switchTab==='function')window.switchTab('social');});
    window.addEventListener('pvt:open-friend-chat',event=>openFriendChat(event.detail?.userId));
    window.addEventListener('pvt:friend-removed',async()=>{if(user){try{activeRoom=null;await loadRooms();}catch(error){notify(error.message,true);}}});
    $('chat-send-btn')?.addEventListener('click',sendText);
    $('chat-voice-record')?.addEventListener('click',()=>{if(mediaRecorder?.state==='recording')stopVoiceRecording();else startVoiceRecording();});
    $('chat-voice-cancel-recording')?.addEventListener('click',cancelVoiceRecording);
    $('chat-voice-send')?.addEventListener('click',sendVoiceMessage);
    $('chat-voice-discard')?.addEventListener('click',clearPendingVoice);
    $('chat-clear-history')?.addEventListener('click',clearMyHistory);
    const search=document.createElement('input');
    search.id='chat-search-input'; search.type='search'; search.placeholder='Search recent messages…'; search.setAttribute('aria-label','Search messages'); search.className='chat-search-input';
    messagesEl?.parentElement?.insertBefore(search,messagesEl);
    let messageSearchTimer=0;
    search.addEventListener('input',()=>{
      searchTerm=search.value.trim().toLocaleLowerCase();
      window.clearTimeout(messageSearchTimer);
      messageSearchTimer=window.setTimeout(()=>renderMessages(),140);
    });
    const filters=document.createElement('div');filters.className='chat-search-filters';
    filters.innerHTML='<label><span>Type</span><select id="chat-search-type" aria-label="Filter message type"><option value="all">All messages</option><option value="text">Text</option><option value="photos">Photos</option><option value="voice">Voice notes</option><option value="documents">Documents</option><option value="links">Links</option><option value="saved">Saved</option></select></label><label><span>Date</span><select id="chat-search-date" aria-label="Filter message date"><option value="any">Any time</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select></label>';
    search.parentElement?.insertBefore(filters,search.nextSibling);
    filters.addEventListener('change',e=>{if(e.target.id==='chat-search-type')searchFilter=e.target.value;if(e.target.id==='chat-search-date')searchDateFilter=e.target.value;renderMessages();});

    // Export only the currently open conversation; never include view-once media URLs.
    const exportChatButton=document.createElement('button');
    exportChatButton.type='button';
    exportChatButton.id='pvt-export-current-chat';
    exportChatButton.className='chat-export-btn';
    exportChatButton.textContent='Export chat (.txt)';
    exportChatButton.setAttribute('aria-label','Export this conversation as a text file');
    filters.appendChild(exportChatButton);
    exportChatButton.addEventListener('click',async()=>{
      if(!activeRoom||!user||!roomMessages.length){notify('Is chat mein export karne ke liye messages nahi hain.',true);return;}
      if(!confirm('Export mein messages ka readable text hoga. File device par save hogi; ise private rakhein. Continue?'))return;
      exportChatButton.disabled=true;
      const originalLabel=exportChatButton.textContent;
      exportChatButton.textContent='Preparing…';
      try{
        const roomId=activeRoom.id;
        const messages=[...roomMessages].filter(msg=>!msg.deleted_at&&!(msg.expires_at&&new Date(msg.expires_at).getTime()<=Date.now())).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
        const lines=['Pvt App — Chat Export', 'Conversation: '+(activeRoom.groupName||activeRoom.displayName||activeRoom.username||'Private chat'), 'Exported: '+new Date().toLocaleString(), 'Messages: '+messages.length, ''];
        for(const msg of messages){
          if(activeRoom?.id!==roomId)throw new Error('Conversation changed. Please try export again.');
          let body=msg.displayBody||msg.body||'';
          if(msg.encryption_version===1){
            try{body=await decryptRoomMessage(msg);}catch(_){body='[Encrypted message could not be decrypted on this device]';}
          }
          const senderProfile=senderProfiles.get(msg.sender_id);
          const sender=msg.sender_id===user.id?'You':(senderProfile?.display_name||senderProfile?.username||(activeRoom.roomType==='direct'?(activeRoom.displayName||activeRoom.username):'Member'));
          const stamp=new Date(msg.created_at).toLocaleString();
          const attachment=roomAttachments.find(item=>item.message_id===msg.id);
          const parts=[String(body||'').trim(),msg.caption||'',msg.image_path?'[Photo attachment]':'',msg.audio_path?'[Voice message]':'',attachment?.file_name?'[File: '+attachment.file_name+']':''].filter(Boolean);
          lines.push('['+stamp+'] '+sender,parts.join('\n')||'[Message]', '');
        }
        const blob=new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'});
        const url=URL.createObjectURL(blob);
        const link=document.createElement('a');
        const base=(activeRoom.groupName||activeRoom.displayName||'private-chat').normalize('NFKD').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,48)||'private-chat';
        link.href=url;link.download='pvt-app-'+base+'-'+new Date().toISOString().slice(0,10)+'.txt';
        document.body.appendChild(link);link.click();link.remove();
        window.setTimeout(()=>URL.revokeObjectURL(url),1500);
        notify('Chat export file device par save ho gayi.');
      }catch(error){notify(error.message||'Chat export nahi ho saka.',true);}
      finally{exportChatButton.disabled=false;exportChatButton.textContent=originalLabel;}
    });



    const emojiWrap=document.createElement('section');emojiWrap.className='pvt-emoji-keyboard';
    emojiWrap.innerHTML='<button type="button" class="pvt-emoji-toggle" aria-expanded="false"><i class="fa-regular fa-face-smile"></i><span>All emojis</span></button><div class="pvt-emoji-panel hidden"><emoji-picker class="dark"></emoji-picker></div>';
    const composer=$('chat-message-input')?.closest('.chat-composer');
    if(composer)composer.parentElement.insertBefore(emojiWrap,composer);
    const emojiPanel=emojiWrap.querySelector('.pvt-emoji-panel'),emojiToggle=emojiWrap.querySelector('.pvt-emoji-toggle');
    let emojiLibraryReady=false,emojiLibraryLoading=false;
    emojiToggle.addEventListener('click',async()=>{
      const opening=emojiPanel.classList.contains('hidden');
      emojiPanel.classList.toggle('hidden',!opening);emojiToggle.setAttribute('aria-expanded',String(opening));
      if(!opening||emojiLibraryReady||emojiLibraryLoading)return;
      emojiLibraryLoading=true;
      try{await import('https://cdn.jsdelivr.net/npm/emoji-picker-element@1.30.2/index.js');emojiLibraryReady=true;}
      catch(error){notify('Emoji keyboard load nahi hua. Internet connection check karo.',true);}
      finally{emojiLibraryLoading=false;}
    });
    emojiWrap.addEventListener('emoji-click',event=>{
      const emoji=event.detail?.unicode;if(!emoji)return;
      const input=$('chat-message-input'),start=input.selectionStart,end=input.selectionEnd;
      input.value=input.value.slice(0,start)+emoji+input.value.slice(end);input.focus();
      input.setSelectionRange(start+emoji.length,start+emoji.length);input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    $('chat-message-input')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendText();}});
    $('chat-message-input')?.addEventListener('input',e=>{e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,110)+'px';updateTyping();saveDraft();});
    $('chat-message-input')?.addEventListener('blur',()=>{if(messageChannel)messageChannel.send({type:'broadcast',event:'typing',payload:{user_id:user?.id,stopped:true}});});
    $('chat-file-input')?.addEventListener('change',e=>{
      const file=e.target.files?.[0];
      if(file) sendDocument(file);
    });
    $('chat-retention-btn')?.addEventListener('click',setMessageRetention);
    $('chat-image-view-once')?.addEventListener('change',e=>{viewOnceNextImage=!!e.target.checked;});
    $('chat-image-input')?.addEventListener('change',e=>{
      const file=e.target.files?.[0];if(!file)return;
      if(file.size>MAX_IMAGE_BYTES){notify('Image 5 MB se chhoti honi chahiye.',true);e.target.value='';return;}
      $('chat-image-preview').src=URL.createObjectURL(file);
      $('chat-image-preview-wrap').classList.remove('hidden');
    });
    $('chat-image-cancel')?.addEventListener('click',()=>{$('chat-image-preview-wrap').classList.add('hidden');$('chat-image-input').value='';$('chat-image-view-once').checked=false;viewOnceNextImage=false;});
    $('chat-image-send')?.addEventListener('click',()=>sendImage($('chat-image-input').files?.[0],$('chat-image-caption').value.trim(),viewOnceNextImage));
    const pinBanner=document.createElement('div');pinBanner.id='chat-pin-banner';pinBanner.className='chat-pin-banner hidden';
    messagesEl?.parentElement?.insertBefore(pinBanner,messagesEl);
    pinBanner.addEventListener('click',e=>{const b=e.target.closest('[data-pin-jump]');if(b)jumpToPinned(b.dataset.pinJump);});
    const selectionToolbar=document.createElement('div');selectionToolbar.id='chat-selection-toolbar';selectionToolbar.className='chat-selection-toolbar hidden';messagesEl?.parentElement?.insertBefore(selectionToolbar,messagesEl);selectionToolbar.addEventListener('click',e=>{if(e.target.closest('[data-selection-clear]')){selectedMessageIds.clear();renderSelectionToolbar();renderMessages();}if(e.target.closest('[data-selection-delete]'))bulkDeleteSelected();});
    // Mobile chat gestures: swipe right to reply and long-press to reveal message actions.
    let messageGesture=null;
    const clearMessageGesture=()=>{
      if(messageGesture?.timer)window.clearTimeout(messageGesture.timer);
      messageGesture=null;
    };
    messagesEl?.addEventListener('pointerdown',event=>{
      if(event.pointerType==='mouse'||!event.isPrimary)return;
      const message=event.target.closest('.chat-message[data-message]');
      if(!message||event.target.closest('button,a,input,audio,[data-view-once]'))return;
      clearMessageGesture();
      const state={message,startX:event.clientX,startY:event.clientY,lastX:event.clientX,lastY:event.clientY,longPressed:false,timer:null};
      state.timer=window.setTimeout(()=>{
        if(messageGesture!==state)return;
        state.longPressed=true;
        message.classList.add('is-actions-open');
        message.setAttribute('aria-expanded','true');
        if(navigator.vibrate)navigator.vibrate(12);
      },520);
      messageGesture=state;
    },{passive:true});
    messagesEl?.addEventListener('pointermove',event=>{
      const state=messageGesture;if(!state)return;
      state.lastX=event.clientX;state.lastY=event.clientY;
      const dx=state.lastX-state.startX,dy=state.lastY-state.startY;
      if(Math.abs(dy)>24||dx< -12||dx>18) {
        if(state.timer){window.clearTimeout(state.timer);state.timer=null;}
      }
    },{passive:true});
    messagesEl?.addEventListener('pointerup',event=>{
      const state=messageGesture;if(!state)return;
      const dx=event.clientX-state.startX,dy=event.clientY-state.startY;
      if(state.timer)window.clearTimeout(state.timer);
      if(!state.longPressed&&dx>72&&Math.abs(dy)<38){
        const id=state.message.dataset.message;
        startReply(id);
        state.message.classList.add('is-swipe-reply');
        window.setTimeout(()=>state.message?.classList.remove('is-swipe-reply'),420);
        if(navigator.vibrate)navigator.vibrate(8);
      }
      messageGesture=null;
    },{passive:true});
    messagesEl?.addEventListener('pointercancel',clearMessageGesture,{passive:true});
    messagesEl?.addEventListener('click',event=>{
      const message=event.target.closest('.chat-message.is-actions-open');
      if(message&&event.target.closest('.chat-message-meta button,.chat-reaction-chip'))return;
      messagesEl.querySelectorAll('.chat-message.is-actions-open').forEach(item=>{
        item.classList.remove('is-actions-open');item.setAttribute('aria-expanded','false');
      });
    });
    messagesEl?.addEventListener('click',e=>{
      const select=e.target.closest('[data-select-message]');if(select){const id=select.dataset.selectMessage;selectedMessageIds.has(id)?selectedMessageIds.delete(id):selectedMessageIds.add(id);renderSelectionToolbar();renderMessages();return;}
      const forward=e.target.closest('[data-forward]');if(forward){forwardMessage(forward.dataset.forward);return;}
      const bookmark=e.target.closest('[data-bookmark]');if(bookmark){toggleBookmark(bookmark.dataset.bookmark);return;}
      const pin=e.target.closest('[data-pin]');if(pin){togglePin(pin.dataset.pin);return;}
      const reaction=e.target.closest('[data-react]');
      if(reaction){toggleReaction(reaction.dataset.react,reaction.dataset.emoji);return;}
      const reply=e.target.closest('[data-reply]');if(reply){startReply(reply.dataset.reply);return;}
      const edit=e.target.closest('[data-edit]');if(edit){editMessage(edit.dataset.edit);return;}
      const copy=e.target.closest('[data-copy]');if(copy){copyMessage(copy.dataset.copy);return;}
      const remind=e.target.closest('[data-remind]');if(remind){setMessageReminder(remind.dataset.remind);return;}
      const unsend=e.target.closest('[data-unsend]');if(unsend){deleteMessage(unsend.dataset.unsend,true);return;}
      const del=e.target.closest('[data-delete]');if(del){deleteMessage(del.dataset.delete);return;}
      const moderate=e.target.closest('[data-moderate-message]');if(moderate){moderateGroupMessage(moderate.dataset.moderateMessage);return;}
      const once=e.target.closest('[data-view-once]');if(once){openViewOnceMessage(once.dataset.viewOnce);return;}
      const img=e.target.closest('[data-image-view]');if(img){const src=img.src;const viewer=$('chat-image-viewer');$('chat-image-viewer-img').src=src;viewer.classList.remove('hidden');viewer.classList.remove('is-view-once');}
    });
    $('chat-image-viewer-close')?.addEventListener('click',()=>{const viewer=$('chat-image-viewer');viewer.classList.add('hidden');viewer.classList.remove('is-view-once');$('chat-image-viewer-img').removeAttribute('src');if(viewOnceCloseTimer)window.clearTimeout(viewOnceCloseTimer);});
    window.addEventListener('beforeunload',()=>{stopVoiceTracks();if(pendingVoiceUrl)URL.revokeObjectURL(pendingVoiceUrl);});
    let authEventReceived=false;
    client.auth.onAuthStateChange((event,session)=>{
      authEventReceived=true;
      if(event==='PASSWORD_RECOVERY')passwordRecovery=true;
      // Token rotation does not change identity; avoid restarting inbox loads/channels.
      if(event==='TOKEN_REFRESHED'&&(session?.user?.id||null)===(user?.id||null))return;
      window.setTimeout(()=>onSession(session),0);
    });
    client.auth.getSession().then(({data,error})=>{
      if(error){notify(error.message||'Session load nahi ho saka.',true);return;}
      if(!authEventReceived)onSession(data.session);
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();