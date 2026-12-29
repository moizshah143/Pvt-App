(() => {
  'use strict';
  const SUPABASE_URL='https://xarulqxfxyytusctiski.supabase.co';
  const SUPABASE_KEY='sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const $=id=>document.getElementById(id);
  const client=window.supabase?.createClient?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):null;
  const overlay=$('pvt-call-overlay');
  let user=null,room=null,channel=null,channelReady=null,pc=null,localStream=null;
  let pendingOffer=null,pendingCandidates=[],callState='idle',peerName='Private contact';
  let durationTimer=null,callStartedAt=0,timeoutTimer=null,recoveryTimer=null,muted=false,cameraEnabled=true,mediaType='audio',facingMode='user',peerId=null,screenStream=null,cameraTrack=null,screenSharing=false,recovering=false;
  const events=['call-invite','call-answer','call-ice','call-end','call-reject','call-busy','call-ice-restart','call-ice-restart-answer'];
  function status(value){$('pvt-call-status').textContent=value;}
  function show(){overlay?.classList.remove('hidden');}
  function hide(){overlay?.classList.add('hidden');}
  function notify(value){if(typeof window.toast==='function')window.toast(value);}
  async function getUser(){if(user)return user;const {data,error}=await client.auth.getUser();if(error)throw error;user=data.user;return user;}
  async function send(event,payload={}){
    if(!channel||!channelReady)throw new Error('Call connection ready nahi hai.');
    const state=await channelReady;if(state!=='SUBSCRIBED')throw new Error('Call signalling connect nahi hui.');
    const result=await channel.send({type:'broadcast',event,payload:{...payload,sender_id:user.id,room_id:room.roomId}});
    if(result!=='ok'&&result?.status!=='ok')throw new Error('Call signal send nahi hua.');
  }
  async function setupRoom(next){
    if(room?.roomId===next.roomId)return;
    if(callState!=='idle')await finishCall(false);
    if(channel){await client.removeChannel(channel);channel=null;channelReady=null;}
    room=next;
    const allowed=!!room?.roomId&&room.memberCount===2&&room.roomType!=='group';
    $('chat-call-btn')?.classList.toggle('hidden',!allowed);
    $('chat-video-call-btn')?.classList.toggle('hidden',!allowed);
    if(!allowed)return;
    try{
      await getUser();
      channel=client.channel('pvt-call:'+room.roomId,{config:{private:true,broadcast:{ack:true}}});
      events.forEach(event=>channel.on('broadcast',{event},({payload})=>handleSignal(event,payload||{})));
      channelReady=new Promise(resolve=>channel.subscribe(state=>{
        if(['SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state))resolve(state);
      }));
      const state=await channelReady;if(state!=='SUBSCRIBED')console.warn('Call channel:',state);
    }catch(error){console.warn('Call channel:',error.message);}
  }
  async function getPeer(){
    const {data,error}=await client.from('room_members').select('user_id').eq('room_id',room.roomId).neq('user_id',user.id).limit(1);
    if(error)throw error;const peer=data?.[0]?.user_id;if(!peer)throw new Error('Doosra member nahi mila.');peerId=peer;
    const {data:profile}=await client.from('profiles').select('display_name,username').eq('user_id',peer).maybeSingle();
    peerName=profile?.display_name||profile?.username||'Private contact';return peer;
  }
  function setCallUI(state,label){
    callState=state;show();
    $('pvt-call-title').textContent=state==='incoming'?'Incoming '+(mediaType==='video'?'video':'audio')+' call':state==='outgoing'?'Calling…':state==='active'?(mediaType==='video'?'Video call':'Audio call'):'Private call';
    $('pvt-call-peer').textContent=peerName;status(label);
    $('pvt-call-incoming-actions').classList.toggle('hidden',state!=='incoming');
    $('pvt-call-active-actions').classList.toggle('hidden',state!=='active');
    $('pvt-call-orb')?.classList.toggle('hidden',mediaType==='video'&&state==='active');
    $('pvt-call-video-stage')?.classList.toggle('hidden',mediaType!=='video'||!['outgoing','incoming','active'].includes(state));
    $('pvt-call-camera')?.classList.toggle('hidden',state!=='active'||mediaType!=='video');
    $('pvt-call-switch-camera')?.classList.toggle('hidden',state!=='active'||mediaType!=='video'||screenSharing);
    $('pvt-call-screen-share')?.classList.toggle('hidden',state!=='active'||mediaType!=='video');
    $('pvt-call-screen-share')?.setAttribute('aria-pressed',String(screenSharing));
    $('pvt-call-close').classList.toggle('hidden',!['ended','rejected','failed'].includes(state));
  }
  async function acquireMedia(){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Calls ke liye HTTPS aur device permissions zaroori hain.');
    const constraints={audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:mediaType==='video'?{facingMode:{ideal:facingMode},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}}:false};
    return navigator.mediaDevices.getUserMedia(constraints);
  }
  function makePeer(){
    const configuredServers=Array.isArray(window.PVT_ICE_SERVERS)?window.PVT_ICE_SERVERS.filter(server=>server&&server.urls):[];
    const iceServers=configuredServers.length?configuredServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}];
    pc=new RTCPeerConnection({iceServers,iceCandidatePoolSize:4});
    pendingCandidates=[];
    pc.ontrack=event=>{
      const stream=event.streams[0]||new MediaStream([event.track]);
      const video=$('pvt-call-remote-video'),audio=$('pvt-call-remote-audio');
      if(video&&video.srcObject!==stream)video.srcObject=stream;
      if(audio&&audio.srcObject!==stream)audio.srcObject=stream;
      if(mediaType==='video')video?.play().catch(()=>status('Tap screen to start video playback.'));
      else audio?.play().catch(()=>status('Tap screen to enable audio.'));
    };
    pc.onconnectionstatechange=()=>{
      if(!pc)return;
      if(pc.connectionState==='connected'){setCallUI('active','Connected');startDuration();}
      if(['failed','disconnected'].includes(pc.connectionState)){status('Connection interrupted — trying to reconnect…');scheduleIceRecovery();}
    };
    return pc;
  }
  async function addLocalTracks(){
    localStream=await acquireMedia();
    cameraTrack=localStream.getVideoTracks()[0]||null;
    localStream.getTracks().forEach(track=>pc.addTrack(track,localStream));
    const local=$('pvt-call-local-video');if(local){local.srcObject=localStream;local.play().catch(()=>{});}
  }
  function waitForIceGathering(){
    if(!pc||pc.iceGatheringState==='complete')return Promise.resolve();
    return new Promise(resolve=>{
      const done=()=>{if(pc?.iceGatheringState==='complete'){pc.removeEventListener('icegatheringstatechange',done);resolve();}};
      pc.addEventListener('icegatheringstatechange',done);
      setTimeout(()=>{pc?.removeEventListener('icegatheringstatechange',done);resolve();},8000);
    });
  }
  async function flushCandidates(){
    if(!pc?.remoteDescription)return;
    for(const candidate of pendingCandidates.splice(0)){try{await pc.addIceCandidate(new RTCIceCandidate(candidate));}catch(error){console.warn(error.message);}}
  }
  async function restartIceNegotiation(){
    if(!pc||pc.signalingState==='closed'||recovering||!channel||!peerId||user.id>peerId)return;
    recovering=true;
    try{
      const offer=await pc.createOffer({iceRestart:true});
      await pc.setLocalDescription(offer);
      await waitForIceGathering();
      await send('call-ice-restart',{sdp:pc.localDescription});
    }catch(error){status('Could not reconnect. Please try ending and restarting the call.');console.warn('ICE restart:',error.message);}
    finally{recovering=false;}
  }
  function scheduleIceRecovery(){
    clearTimeout(recoveryTimer);
    recoveryTimer=setTimeout(()=>{
      if(pc&&['failed','disconnected'].includes(pc.connectionState))restartIceNegotiation();
    },3500);
  }
  async function startScreenShare(){
    if(!pc||callState!=='active'||mediaType!=='video'||!navigator.mediaDevices?.getDisplayMedia)return;
    try{
      screenStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15,max:30}},audio:false});
      const track=screenStream.getVideoTracks()[0];
      const sender=pc.getSenders().find(item=>item.track?.kind==='video');
      if(!track||!sender)throw new Error('Screen sharing is not available in this call.');
      await sender.replaceTrack(track);
      screenSharing=true;
      const local=$('pvt-call-local-video');if(local){local.srcObject=screenStream;local.play().catch(()=>{});}
      track.addEventListener('ended',stopScreenShare,{once:true});
      $('pvt-call-screen-share').innerHTML='<i class="fa-solid fa-stop"></i><span>Stop sharing</span>';
      $('pvt-call-screen-share').setAttribute('aria-label','Stop screen sharing');
      setCallUI('active','Sharing your screen');
    }catch(error){
      if(error.name!=='NotAllowedError')notify(error.message||'Screen sharing could not start.');
      await stopScreenShare();
    }
  }
  async function stopScreenShare(){
    if(screenStream)screenStream.getTracks().forEach(track=>{if(track.readyState!=='ended')track.stop();});
    screenStream=null;
    if(screenSharing&&pc&&cameraTrack&&cameraTrack.readyState==='live'){
      const sender=pc.getSenders().find(item=>item.track?.kind==='video');
      try{await sender?.replaceTrack(cameraTrack);}catch(error){console.warn('Restore camera track:',error.message);}
    }
    screenSharing=false;
    const local=$('pvt-call-local-video');if(local&&localStream){local.srcObject=localStream;local.play().catch(()=>{});}
    const button=$('pvt-call-screen-share');
    if(button){button.innerHTML='<i class="fa-solid fa-display"></i><span>Share screen</span>';button.setAttribute('aria-label','Share screen');button.setAttribute('aria-pressed','false');}
    if(callState==='active')setCallUI('active','Connected');
  }
  async function startOutgoing(type='audio'){
    if(callState!=='idle'||!room||room.memberCount!==2)return;
    mediaType=type;facingMode='user';muted=false;cameraEnabled=true;
    try{
      await getUser();await getPeer();if(!channel||await channelReady!=='SUBSCRIBED')throw new Error('Call connection ready nahi hai.');
      setCallUI('outgoing','Requesting '+(type==='video'?'camera and microphone':'microphone')+' permission…');
      pc=makePeer();await addLocalTracks();
      const offer=await pc.createOffer();await pc.setLocalDescription(offer);await waitForIceGathering();
      await send('call-invite',{sdp:pc.localDescription,mediaType:type});
      status('Ringing…');
      timeoutTimer=setTimeout(()=>{if(callState==='outgoing'){send('call-end',{reason:'timeout'}).catch(()=>{});finishCall(true,'No answer');}},35000);
    }catch(error){await finishCall(true,'Call could not start');notify(error.message||'Call start nahi hui.');}
  }
  async function acceptIncoming(){
    if(callState!=='incoming'||!pendingOffer)return;
    try{
      await getUser();pc=makePeer();await pc.setRemoteDescription(new RTCSessionDescription(pendingOffer.sdp));
      await addLocalTracks();await flushCandidates();
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitForIceGathering();
      await send('call-answer',{sdp:pc.localDescription});
      setCallUI('outgoing','Connecting…');
    }catch(error){await finishCall(true,'Call failed');notify(error.message||'Call accept nahi hui.');}
  }
  async function handleSignal(event,payload){
    if(!user||payload.sender_id===user.id||payload.room_id!==room?.roomId)return;
    try{
      if(event==='call-invite'){
        if(callState!=='idle'){await send('call-busy',{target_id:payload.sender_id});return;}
        pendingOffer=payload;mediaType=payload.mediaType==='video'?'video':'audio';
        const {data}=await client.from('profiles').select('display_name,username').eq('user_id',payload.sender_id).maybeSingle();
        peerName=data?.display_name||data?.username||'Private contact';
        setCallUI('incoming','Incoming '+mediaType+' call…');
      }else if(event==='call-answer'&&callState==='outgoing'&&pc){
        clearTimeout(timeoutTimer);await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));await flushCandidates();
      }else if(event==='call-end'||event==='call-reject'){
        await finishCall(true,event==='call-reject'?'Call declined':'Call ended');
      }else if(event==='call-busy'&&callState==='outgoing')await finishCall(true,'Line is busy');
      else if(event==='call-ice-restart'&&pc&&callState!=='idle'){
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitForIceGathering();
        await send('call-ice-restart-answer',{sdp:pc.localDescription});
      }else if(event==='call-ice-restart-answer'&&pc&&callState!=='idle'){
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      }
    }catch(error){console.warn('Call signal:',error.message);}
  }
  function startDuration(){
    if(durationTimer)return;callStartedAt=Date.now();
    durationTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-callStartedAt)/1000);status(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));},1000);
  }
  async function finishCall(closePanel=false,message='Call ended'){
    clearTimeout(timeoutTimer);clearTimeout(recoveryTimer);timeoutTimer=null;recoveryTimer=null;if(durationTimer)clearInterval(durationTimer);durationTimer=null;
    await stopScreenShare();
    if(localStream){localStream.getTracks().forEach(track=>track.stop());localStream=null;}
    if(pc){pc.ontrack=null;pc.close();pc=null;}
    for(const id of ['pvt-call-remote-audio','pvt-call-remote-video','pvt-call-local-video']){const el=$(id);if(el){if(el.pause)el.pause();el.srcObject=null;}}
    pendingOffer=null;pendingCandidates=[];muted=false;cameraEnabled=true;facingMode='user';cameraTrack=null;peerId=null;recovering=false;
    $('pvt-call-mute').innerHTML='<i class="fa-solid fa-microphone"></i><span>Mute</span>';
    $('pvt-call-camera').innerHTML='<i class="fa-solid fa-video"></i><span>Camera off</span>';
    callState='idle';if(closePanel){setCallUI('ended',message);$('pvt-call-close').classList.remove('hidden');}else hide();
  }
  $('chat-call-btn')?.addEventListener('click',()=>startOutgoing('audio'));
  $('chat-video-call-btn')?.addEventListener('click',()=>startOutgoing('video'));
  $('pvt-call-accept')?.addEventListener('click',acceptIncoming);
  $('pvt-call-reject')?.addEventListener('click',async()=>{try{await send('call-reject');}catch{}await finishCall(true,'Call declined');});
  $('pvt-call-end')?.addEventListener('click',async()=>{try{await send('call-end');}catch{}await finishCall(true,'Call ended');});
  $('pvt-call-close')?.addEventListener('click',hide);
  $('pvt-call-mute')?.addEventListener('click',()=>{
    if(!localStream)return;muted=!muted;localStream.getAudioTracks().forEach(track=>track.enabled=!muted);
    $('pvt-call-mute').innerHTML=muted?'<i class="fa-solid fa-microphone-slash"></i><span>Unmute</span>':'<i class="fa-solid fa-microphone"></i><span>Mute</span>';
  });
  $('pvt-call-camera')?.addEventListener('click',()=>{
    const track=localStream?.getVideoTracks()[0];if(!track)return;
    cameraEnabled=!cameraEnabled;track.enabled=cameraEnabled;
    $('pvt-call-camera').innerHTML=cameraEnabled?'<i class="fa-solid fa-video-slash"></i><span>Camera off</span>':'<i class="fa-solid fa-video"></i><span>Camera on</span>';
  });
  $('pvt-call-screen-share')?.addEventListener('click',()=>screenSharing?stopScreenShare():startScreenShare());
  $('pvt-call-switch-camera')?.addEventListener('click',async()=>{
    if(!pc||mediaType!=='video')return;
    const next=facingMode==='user'?'environment':'user';
    try{
      const fresh=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:next},width:{ideal:1280},height:{ideal:720}},audio:false});
      const track=fresh.getVideoTracks()[0],sender=pc.getSenders().find(item=>item.track?.kind==='video');
      if(!track||!sender)throw new Error('Camera switch unavailable.');
      await sender.replaceTrack(track);
      const old=localStream.getVideoTracks()[0];if(old){localStream.removeTrack(old);old.stop();}
      localStream.addTrack(track);cameraTrack=track;facingMode=next;
      $('pvt-call-local-video').srcObject=localStream;
    }catch(error){notify('Camera switch nahi hui: '+error.message);}
  });
  window.pvtCallSetRoom=setupRoom;
  window.addEventListener('beforeunload',()=>{if(localStream)localStream.getTracks().forEach(track=>track.stop());if(pc)pc.close();});
  if(client)client.auth.getUser().then(({data})=>{user=data.user||null;}).catch(()=>{});
})();