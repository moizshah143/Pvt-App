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
  function setStatus(message) { if (chatStatus) chatStatus.textContent = message; }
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
  function renderRooms() {
    if (!chatRoomList) return;
    const term=($('chat-inbox-search')?.value||'').trim().toLowerCase();
    const visible=roomList.filter(room=>[room.displayName,room.username,room.groupName,room.lastMessage].join(' ').toLowerCase().includes(term));
    chatRoomList.innerHTML=visible.length?visible.map(room=>{
      const label=room.roomType==='group'?(room.groupName||'Group chat'):room.displayName||room.username||'Friend';
      const preview=room.lastMessage||'Send a message';
      const avatar=room.avatarUrl&&/^https:\/\//i.test(room.avatarUrl)?'<img src="'+safe(room.avatarUrl)+'" alt="" loading="lazy" decoding="async" fetchpriority="low">':room.roomType==='group'?'<i class="fa-solid fa-user-group"></i>':safe((label.trim()[0]||'F').toUpperCase());
      const presenceText=room.roomType==='direct'?(room.presenceAllowed&&room.presenceOnline?'Active now':formatLastSeen(room.lastSeenAt)):'';
      return '<button class="chat-inbox-row '+(activeRoom?.id===room.id?'selected':'')+'" data-room="'+safe(room.id)+'"><span class="chat-inbox-avatar">'+avatar+'</span><span class="chat-inbox-copy"><strong>'+safe(label)+'</strong><small>'+safe(preview)+'</small>'+(presenceText?'<small class="chat-presence-label '+(room.presenceOnline?'is-online':'')+'">'+safe(presenceText)+'</small>':'')+'</span><span class="chat-inbox-meta">'+(room.lastMessageAt?'<time>'+safe(formatTime(room.lastMessageAt))+'</time>':'')+(room.unreadCount?'<b class="chat-unread-count">'+(room.unreadCount>99?'99+':room.unreadCount)+'</b>':'')+'<i class="fa-solid fa-chevron-right"></i></span></button>';
    }).join(''):'<p class="chat-inbox-no-results">'+(roomList.length?'No conversations found.':'No conversations yet.')+'</p>';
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
            ? '<div class="chat-audio-player"><div class="chat-audio-label"><i class="fa-solid fa-microphone"></i><span>Voice message</span><small>'+safe(audioDurationLabel(msg.audio_duration_ms))+'</small></div><audio controls preload="none" src="'+safe(mediaItem.audioUrl||'')+'" aria-label="Voice message audio"></audio></div>'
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
;