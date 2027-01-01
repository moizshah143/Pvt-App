(() => {
  'use strict';
  const SUPABASE_URL='https://xarulqxfxyytusctiski.supabase.co';
  const SUPABASE_KEY='sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const $=id=>document.getElementById(id);
  const client=window.supabase?.createClient?(window.pvtSupabaseClient||(window.pvtSupabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY))):null;
  const overlay=$('pvt-call-overlay');
  let user=null,room=null,channel=null,channelReady=null,pc=null,localStream=null,activeIceServers=null,roomSetupSequence=0;
  let pendingOffer=null,pendingCandidates=[],callState='idle',peerName='Private contact';
  let durationTimer=null,callStartedAt=0,timeoutTimer=null,recoveryTimer=null,signalReconnectTimer=null,signalReconnectAttempts=0,muted=false,cameraEnabled=true,mediaType='audio',facingMode='user',peerId=null,screenStream=null,cameraTrack=null,screenSharing=false,recovering=false;
  let groupCallId=null,groupCallActive=false,groupCallInitiator=false,groupLocalStream=null,groupMuted=false,groupCameraEnabled=true,groupScreenStream=null,groupScreenTrack=null,groupScreenSharing=false,qualityTimer=null,groupQualityTimer=null;
  const groupPeers=new Map();
  const groupRecoveryTimers=new Map();
  const groupRecoveryAttempts=new Map();
  const groupPendingCandidates=new Map();
  const events=['call-invite','call-answer','call-ice','call-end','call-reject','call-busy','call-ice-restart','call-ice-restart-answer'];
  const groupEvents=['group-call-invite','group-call-join','group-call-offer','group-call-answer','group-call-ice','group-call-leave','group-call-end'];
  function status(value){$('pvt-call-status').textContent=value;}
  function show(){overlay?.classList.remove('hidden');}
  function hide(){overlay?.classList.add('hidden');}
  function notify(value){if(typeof window.toast==='function')window.toast(value);}
  async function getUser(){if(user)return user;const {data,error}=await client.auth.getUser();if(error)throw error;user=data.user;return user;}
  async function loadIceServers(){
    activeIceServers=null;
    try{
      const {data,error}=await client.functions.invoke('turn-credentials',{body:{}});
      if(error)throw error;
      if(!Array.isArray(data?.iceServers)||!data.iceServers.some(server=>server&&server.urls&&(String(server.urls).includes('turn:')||String(server.urls).includes('turns:'))))throw new Error(data?.error||'TURN credentials are not configured.');
      activeIceServers=data.iceServers;
      return true;
    }catch(error){
      console.warn('TURN relay unavailable:',error.message);
      notify('TURN relay abhi configure nahi. Calls STUN ke saath best-effort chalengi.');
      return false;
    }
  }
  async function send(event,payload={}){
    const targetChannel=channel,targetReady=channelReady,targetRoom=room;
    if(!targetChannel||!targetReady||!targetRoom?.roomId)throw new Error('Call connection ready nahi hai.');
    const state=await targetReady;
    if(channel!==targetChannel||room?.roomId!==targetRoom.roomId)throw new Error('Call room change ho gaya. Dobara try karo.');
    if(state!=='SUBSCRIBED')throw new Error('Call signalling connect nahi hui.');
    let lastError;
    for(let attempt=0;attempt<3;attempt++){
      try{const result=await targetChannel.send({type:'broadcast',event,payload:{...payload,sender_id:user.id,room_id:targetRoom.roomId}});if(result==='ok'||result?.status==='ok')return;throw new Error('Call signal send nahi hua.');}
      catch(error){lastError=error;if(attempt===2||!navigator.onLine)throw error;await new Promise(resolve=>setTimeout(resolve,300*Math.pow(2,attempt)));}
    }
    throw lastError||new Error('Call signal send nahi hua.');
  }
  async function setupRoom(next){
    if(room?.roomId===next.roomId&&channel&&channelReady)return;
    const setupId=++roomSetupSequence;
    try{
      const changingRoom=room?.roomId!==next.roomId;
      if(callState!=='idle'&&changingRoom)await finishCall(false);
      if(setupId!==roomSetupSequence)return;
      if((groupCallActive||groupCallId)&&changingRoom)await finishGroupCall(true);
      if(setupId!==roomSetupSequence)return;
      const previousChannel=channel;
      channel=null;channelReady=null;
      if(previousChannel)await client.removeChannel(previousChannel);
      if(setupId!==roomSetupSequence)return;
      room=next;
      const targetRoomId=next?.roomId;
      const isGroup=next?.roomType==='group';
      const allowedDirect=!!targetRoomId&&next.memberCount===2&&!isGroup;
      const allowedGroup=!!targetRoomId&&isGroup&&next.memberCount>=2;
      $('chat-call-btn')?.classList.toggle('hidden',!allowedDirect);
      $('chat-video-call-btn')?.classList.toggle('hidden',!allowedDirect);
      $('chat-group-video-call-btn')?.classList.toggle('hidden',!allowedGroup);
      if(!allowedDirect&&!allowedGroup)return;
      await getUser();
      if(setupId!==roomSetupSequence||room?.roomId!==targetRoomId)return;
      const nextChannel=client.channel('pvt-call:'+targetRoomId,{config:{private:true,broadcast:{ack:true}}});
      if(allowedDirect)events.forEach(event=>nextChannel.on('broadcast',{event},({payload})=>handleSignal(event,payload||{})));
      if(allowedGroup)groupEvents.forEach(event=>nextChannel.on('broadcast',{event},({payload})=>handleGroupSignal(event,payload||{})));
      const nextReady=new Promise(resolve=>nextChannel.subscribe(state=>{
        if(['SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state))resolve(state);
        if(state==='SUBSCRIBED'){signalReconnectAttempts=0;if(signalReconnectTimer)clearTimeout(signalReconnectTimer);signalReconnectTimer=null;}
        else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)&&room?.roomId===targetRoomId){
          if(channel===nextChannel){channel=null;channelReady=null;}
          if(signalReconnectTimer)clearTimeout(signalReconnectTimer);
          const delay=Math.min(30000,1000*Math.pow(2,Math.min(signalReconnectAttempts++,5)));
          signalReconnectTimer=setTimeout(()=>{signalReconnectTimer=null;if(room?.roomId===targetRoomId&&callState!=='idle')setupRoom({...room});},delay);
        }
      }));
      channel=nextChannel;channelReady=nextReady;
      const state=await nextReady;
      if(setupId!==roomSetupSequence||channel!==nextChannel||room?.roomId!==targetRoomId){
        if(channel===nextChannel){channel=null;channelReady=null;await client.removeChannel(nextChannel);}
        return;
      }
      if(state!=='SUBSCRIBED')console.warn('Call channel:',state);
    }catch(error){
      if(setupId===roomSetupSequence)console.warn('Call channel:',error.message);
    }
  }
  async function ensureSignalChannel(){
    if(!room?.roomId)throw new Error('Pehle direct chat open karo.');
    const targetRoom={...room};
    for(let attempt=0;attempt<2;attempt++){
      if(!channel||!channelReady)await setupRoom(targetRoom);
      const target=channel,ready=channelReady;
      if(!target||!ready)continue;
      let timer;
      const state=await Promise.race([
        ready,
        new Promise(resolve=>{timer=setTimeout(()=>resolve('TIMED_OUT'),12000);})
      ]);
      clearTimeout(timer);
      if(state==='SUBSCRIBED'&&channel===target)return true;
      if(channel===target){channel=null;channelReady=null;try{await client.removeChannel(target);}catch(error){console.warn('Call channel cleanup:',error.message);}}
      await setupRoom(targetRoom);
    }
    throw new Error('Call signalling connect nahi hui. Internet check karke chat dobara open karo.');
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
    $('pvt-call-pip')?.classList.toggle('hidden',state!=='active'||mediaType!=='video'||!document.pictureInPictureEnabled);
    $('pvt-call-close').classList.toggle('hidden',!['ended','rejected','failed'].includes(state));
    $('pvt-call-cancel')?.classList.toggle('hidden',state!=='outgoing');
    overlay?.setAttribute('aria-busy',String(state==='outgoing'||state==='incoming'));
  }
  async function acquireMedia(){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Calls ke liye HTTPS aur device permissions zaroori hain.');
    const audio={echoCancellation:true,noiseSuppression:true,autoGainControl:true};
    if(mediaType!=='video')return navigator.mediaDevices.getUserMedia({audio,video:false});
    const preferred={audio,video:{facingMode:{ideal:facingMode},width:{ideal:960},height:{ideal:540},frameRate:{ideal:20,max:24}}};
    try{return await navigator.mediaDevices.getUserMedia(preferred);}
    catch(firstError){
      try{return await navigator.mediaDevices.getUserMedia({audio,video:true});}
      catch(secondError){throw new Error(secondError.name==='NotAllowedError'?'Camera permission allow karo, phir video call dobara try karo.':secondError.message||firstError.message||'Camera start nahi hua.');}
    }
  }
  function makePeer(){
    const configuredServers=Array.isArray(window.PVT_ICE_SERVERS)?window.PVT_ICE_SERVERS.filter(server=>server&&server.urls):[];
    const iceServers=activeIceServers|| (configuredServers.length?configuredServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]);
    pc=new RTCPeerConnection({iceServers,iceCandidatePoolSize:4});
    const peerConnection=pc;
    pc.onicecandidate=event=>{
      if(event.candidate&&pc===peerConnection&&peerId){
        send('call-ice',{target_id:peerId,candidate:event.candidate.toJSON()}).catch(error=>console.warn('ICE candidate send:',error.message));
      }
    };
    pc.ontrack=event=>{
      const stream=event.streams[0]||new MediaStream([event.track]);
      const video=$('pvt-call-remote-video'),audio=$('pvt-call-remote-audio');
      if(mediaType==='video'){
        if(video){video.muted=true;if(video.srcObject!==stream)video.srcObject=stream;video.play().catch(()=>status('Tap screen to start video playback.'));}
        // Play remote sound through one audio element only; the video element stays muted.
        const audioStream=new MediaStream(stream.getAudioTracks());
        if(audio&&audio.srcObject!==audioStream)audio.srcObject=audioStream;
        audio?.play().catch(()=>status('Tap screen to enable call audio.'));
      }else{
        if(audio&&audio.srcObject!==stream)audio.srcObject=stream;
        audio?.play().catch(()=>status('Tap screen to enable audio.'));
      }
    };
    pc.onconnectionstatechange=()=>{
      if(!pc)return;
      if(pc.connectionState==='connected'){setCallUI('active','Connected');startDuration();startDirectQualityMonitor();}
      if(['failed','disconnected'].includes(pc.connectionState)){status('Connection interrupted — trying to reconnect…');scheduleIceRecovery();}
      if(pc.iceConnectionState==='failed'||pc.iceConnectionState==='disconnected'){status('Network weak · restoring call connection…');scheduleIceRecovery();}
    };
    return pc;
  }
  async function addLocalTracks(){
    localStream=await acquireMedia();
    cameraTrack=localStream.getVideoTracks()[0]||null;
    localStream.getTracks().forEach(track=>{
      const sender=pc.addTrack(track,localStream);
      if(track.kind==='video'&&sender?.getParameters&&sender?.setParameters){
        const params=sender.getParameters();params.encodings=params.encodings?.length?params.encodings:[{}];
        params.encodings[0].maxBitrate=450000;params.encodings[0].maxFramerate=15;
        sender.setParameters(params).catch(error=>console.debug('Video bitrate cap unavailable:',error.message));
      }
    });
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
      await send('call-ice-restart',{sdp:pc.localDescription});
    }catch(error){status('Could not reconnect. Please try ending and restarting the call.');console.warn('ICE restart:',error.message);}
    finally{recovering=false;}
  }
  function startDirectQualityMonitor(){
    clearInterval(qualityTimer);
    qualityTimer=setInterval(async()=>{
      if(!pc||pc.connectionState!=='connected')return;
      try{
        const stats=await pc.getStats();let rtt=null,loss=null;
        stats.forEach(report=>{
          if(report.type==='candidate-pair'&&report.state==='succeeded'&&report.nominated&&Number.isFinite(report.currentRoundTripTime))rtt=report.currentRoundTripTime*1000;
          if(report.type==='remote-inbound-rtp'&&Number.isFinite(report.packetsLost)&&Number.isFinite(report.packetsReceived)){const total=report.packetsLost+report.packetsReceived;loss=total?report.packetsLost/total*100:0;}
        });
        const label=rtt==null?'Network connected':rtt<150?'Network: Good':rtt<300?'Network: Fair':'Network: Weak';
        const el=$('pvt-call-network-quality');if(el)el.textContent=label+(rtt==null?'':' · '+Math.round(rtt)+' ms RTT')+(loss==null?'':' · '+loss.toFixed(1)+'% loss');
      }catch(error){console.debug('Call stats unavailable:',error.message);}
    },5000);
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
  let activeCallLogId=null,directCallConnected=false;
  async function createCallLog(type){
    if(!client||!user||!room?.roomId||!peerId)return;
    try{
      const {data,error}=await client.from('chat_call_logs').insert({
        room_id:room.roomId,caller_id:user.id,callee_id:peerId,
        call_type:type==='video'?'video':'audio',status:'ringing'
      }).select('id').single();
      if(error)throw error;
      activeCallLogId=data?.id||null;
    }catch(error){console.warn('Call history unavailable:',error.message);}
  }
  async function finishCallLog(message){
    if(!activeCallLogId||!client)return;
    const duration=Math.max(0,Math.floor((Date.now()-(callStartedAt||Date.now()))/1000));
    const lower=String(message||'').toLowerCase();
    const status=directCallConnected?'completed':lower.includes('declined')?'declined':lower.includes('no answer')||lower.includes('busy')?'missed':lower.includes('failed')||lower.includes('could not')?'failed':'cancelled';
    directCallConnected=false;
    const id=activeCallLogId;activeCallLogId=null;
    try{const {error}=await client.from('chat_call_logs').update({status,ended_at:new Date().toISOString(),duration_seconds:duration}).eq('id',id);if(error)throw error;}
    catch(error){console.warn('Call history update:',error.message);}
  }
  async function startOutgoing(type='audio'){
    if(callState!=='idle'){notify('Pehle current call end karo.');return;}
    if(!room||room.memberCount!==2){notify('Call ke liye direct one-to-one chat open karo.');return;}
    mediaType=type==='video'?'video':'audio';facingMode='user';muted=false;cameraEnabled=true;pendingCandidates=[];callStartedAt=0;directCallConnected=false;
    const trigger=$('chat-'+(mediaType==='video'?'video-call':'call')+'-btn');
    if(trigger){trigger.disabled=true;trigger.setAttribute('aria-busy','true');}
    const restoreTrigger=()=>{if(trigger){trigger.disabled=false;trigger.removeAttribute('aria-busy');}};
    try{
      await getUser();await getPeer();await ensureSignalChannel();await createCallLog(type);await loadIceServers();
      setCallUI('outgoing','Requesting '+(type==='video'?'camera and microphone':'microphone')+' permission…');
      pc=makePeer();await addLocalTracks();
      const offer=await pc.createOffer();await pc.setLocalDescription(offer);
      await send('call-invite',{sdp:pc.localDescription,mediaType:type});
      status('Ringing…');
      timeoutTimer=setTimeout(()=>{if(callState==='outgoing'){send('call-end',{reason:'timeout'}).catch(()=>{});finishCall(true,'No answer');}},35000);
    }catch(error){await finishCall(true,'Call could not start');notify(error.message||'Call start nahi hui.');}
    finally{restoreTrigger();}
  }
  async function acceptIncoming(){
    if(callState!=='incoming'||!pendingOffer)return;
    try{
      await getUser();await ensureSignalChannel();await loadIceServers();pc=makePeer();await pc.setRemoteDescription(new RTCSessionDescription(pendingOffer.sdp));
      await addLocalTracks();await flushCandidates();
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
      await send('call-answer',{sdp:pc.localDescription});
      setCallUI('outgoing','Connecting…');
    }catch(error){try{await send('call-end',{reason:'failed'});}catch{}await finishCall(true,'Call failed');notify(error.message||'Call accept nahi hui.');}
  }
  async function handleSignal(event,payload){
    if(!user||payload.sender_id===user.id||payload.room_id!==room?.roomId)return;
    try{
      if(event==='call-invite'){
        if(callState!=='idle'){await send('call-busy',{target_id:payload.sender_id});return;}
        pendingOffer=payload;peerId=payload.sender_id;mediaType=payload.mediaType==='video'?'video':'audio';
        const {data}=await client.from('profiles').select('display_name,username').eq('user_id',payload.sender_id).maybeSingle();
        peerName=data?.display_name||data?.username||'Private contact';
        setCallUI('incoming','Incoming '+mediaType+' call…');
      }else if(event==='call-ice'&&payload.target_id===user.id&&payload.candidate){
        if(pc?.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        else if(pendingCandidates.length<128)pendingCandidates.push(payload.candidate);
      }else if(event==='call-answer'&&callState==='outgoing'&&pc){
        clearTimeout(timeoutTimer);await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));await flushCandidates();
      }else if(event==='call-end'||event==='call-reject'){
        const endMessage=event==='call-reject'?'Call declined':payload.reason==='failed'?'Call failed':payload.reason==='timeout'?'No answer':'Call ended';
        await finishCall(true,endMessage);
      }else if(event==='call-busy'&&callState==='outgoing')await finishCall(true,'Line is busy');
      else if(event==='call-ice-restart'&&pc&&callState!=='idle'){
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
        await send('call-ice-restart-answer',{sdp:pc.localDescription});
      }else if(event==='call-ice-restart-answer'&&pc&&callState!=='idle'){
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      }
    }catch(error){console.warn('Call signal:',error.message);}
  }
  function startDuration(){
    if(durationTimer)return;callStartedAt=Date.now();directCallConnected=true;
    durationTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-callStartedAt)/1000);status(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));},1000);
  }
  async function finishCall(closePanel=false,message='Call ended'){
    await finishCallLog(message);
    clearTimeout(timeoutTimer);clearTimeout(recoveryTimer);clearInterval(qualityTimer);timeoutTimer=null;recoveryTimer=null;qualityTimer=null;if(durationTimer)clearInterval(durationTimer);durationTimer=null;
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
  $('pvt-call-pip')?.addEventListener('click',async()=>{
    const video=$('pvt-call-remote-video');
    if(!video||!document.pictureInPictureEnabled||!video.requestPictureInPicture){notify('Picture-in-picture is not supported by this browser.');return;}
    try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await video.requestPictureInPicture();}
    catch(error){notify(error.message||'Could not open mini call view.');}
  });
  $('pvt-call-accept')?.addEventListener('click',acceptIncoming);
  $('pvt-call-reject')?.addEventListener('click',async()=>{try{await send('call-reject');}catch{}await finishCall(true,'Call declined');});
  $('pvt-call-end')?.addEventListener('click',async()=>{try{await send('call-end');}catch{}await finishCall(true,'Call ended');});
  $('pvt-call-close')?.addEventListener('click',hide);
  $('pvt-call-cancel')?.addEventListener('click',async()=>{
    if(callState!=='outgoing')return;
    try{await send('call-end',{reason:'cancelled'});}catch(error){console.warn('Cancel call signal:',error.message);}
    await finishCall(true,'Call cancelled');
  });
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
  function groupStatus(value){const el=$('pvt-group-call-status');if(el)el.textContent=value;}
  function showGroupCall(incoming=false){
    $('pvt-group-call-overlay')?.classList.remove('hidden');
    $('pvt-group-call-incoming')?.classList.toggle('hidden',!incoming);
    $('pvt-group-call-active')?.classList.toggle('hidden',incoming||!groupCallActive);
    $('pvt-group-call-close')?.classList.add('hidden');
  }
  function groupIceServers(){
    const configured=Array.isArray(window.PVT_ICE_SERVERS)?window.PVT_ICE_SERVERS.filter(server=>server&&server.urls):[];
    return activeIceServers||(configured.length?configured:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]);
  }
  async function sendGroup(event,payload={}){
    if(!channel||!channelReady||await channelReady!=='SUBSCRIBED')throw new Error('Group call connection ready nahi.');
    const result=await channel.send({type:'broadcast',event,payload:{...payload,sender_id:user.id,room_id:room.roomId,call_id:groupCallId}});
    if(result!=='ok'&&result?.status!=='ok')throw new Error('Group call signal send nahi hua.');
  }
  async function getGroupMembers(){
    const {data,error}=await client.from('room_members').select('user_id').eq('room_id',room.roomId);
    if(error)throw error;
    return [...new Set((data||[]).map(row=>row.user_id))];
  }
  function renderGroupTile(id,label,stream,isLocal=false){
    const tiles=$('pvt-group-call-tiles');if(!tiles)return;
    let tile=tiles.querySelector('[data-group-peer="'+id+'"]');
    if(!tile){tile=document.createElement('div');tile.className='pvt-group-call-tile';tile.dataset.groupPeer=id;
      const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=isLocal;
      const name=document.createElement('span');name.className='pvt-group-call-name';name.textContent=label||'Participant';
      tile.append(video,name);tiles.append(tile);}
    const video=tile.querySelector('video');if(video.srcObject!==stream){video.srcObject=stream;video.play().catch(()=>{});}
  }
  function removeGroupTile(id){$('pvt-group-call-tiles')?.querySelector('[data-group-peer="'+id+'"]')?.remove();}
  async function acquireGroupMedia(){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Group calls ke liye HTTPS aur camera/mic permissions zaroori hain.');
    return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:{facingMode:'user',width:{ideal:960},height:{ideal:540},frameRate:{ideal:20,max:24}}});
  }
  async function createGroupPeer(remoteId,makeOffer){
    if(groupPeers.has(remoteId)||!groupLocalStream)return;
    const peer=new RTCPeerConnection({iceServers:groupIceServers(),iceCandidatePoolSize:2});
    groupPeers.set(remoteId,peer);
    groupPendingCandidates.set(remoteId,groupPendingCandidates.get(remoteId)||[]);
    groupLocalStream.getTracks().forEach(track=>{const useScreen=track.kind==='video'&&groupScreenTrack;peer.addTrack(useScreen?groupScreenTrack:track,useScreen?groupScreenStream:groupLocalStream);});
    peer.ontrack=event=>{
      const stream=event.streams[0]||new MediaStream([event.track]);
      renderGroupTile(remoteId,'Group member',stream,false);
    };
    peer.onicecandidate=event=>{
      if(event.candidate)sendGroup('group-call-ice',{target_id:remoteId,candidate:event.candidate.toJSON()}).catch(error=>console.warn(error.message));
    };
    peer.onconnectionstatechange=()=>{
      if(peer.connectionState==='connected'){
        clearTimeout(groupRecoveryTimers.get(remoteId));groupRecoveryTimers.delete(remoteId);groupRecoveryAttempts.set(remoteId,0);
      }else if(['failed','disconnected'].includes(peer.connectionState))scheduleGroupPeerRecovery(remoteId,peer);
      if(peer.connectionState==='closed'&&groupPeers.get(remoteId)===peer){groupPeers.delete(remoteId);removeGroupTile(remoteId);}
      groupStatus('Connected participants: '+(groupPeers.size+1)+' · Maximum 4');
    };
    if(makeOffer){
      const offer=await peer.createOffer();await peer.setLocalDescription(offer);
      await sendGroup('group-call-offer',{target_id:remoteId,sdp:peer.localDescription});
    }
  }
  function scheduleGroupPeerRecovery(remoteId,peer){
    if(groupRecoveryTimers.has(remoteId)||!groupCallActive)return;
    const attempts=groupRecoveryAttempts.get(remoteId)||0;
    if(attempts>=2){
      peer.close();groupPeers.delete(remoteId);removeGroupTile(remoteId);
      groupStatus('A participant connection could not recover. They can rejoin the call.');
      return;
    }
    const timer=setTimeout(async()=>{
      groupRecoveryTimers.delete(remoteId);
      if(!groupCallActive||groupPeers.get(remoteId)!==peer||peer.connectionState==='connected')return;
      if(user.id>remoteId)return;
      try{
        groupRecoveryAttempts.set(remoteId,attempts+1);
        if(peer.signalingState!=='stable')return;
        const offer=await peer.createOffer({iceRestart:true});
        await peer.setLocalDescription(offer);
        await sendGroup('group-call-offer',{target_id:remoteId,sdp:peer.localDescription,ice_restart:true});
        groupStatus('Reconnecting a participant…');
      }catch(error){console.warn('Group ICE restart:',error.message);}
    },peer.connectionState==='failed'?500:2500);
    groupRecoveryTimers.set(remoteId,timer);
  }
  function startGroupQualityMonitor(){
    clearInterval(groupQualityTimer);
    groupQualityTimer=setInterval(async()=>{
      if(!groupCallActive)return;
      const readings=[];
      for(const [id,peer] of groupPeers){
        try{
          const stats=await peer.getStats();let rtt=null;
          stats.forEach(report=>{if(report.type==='candidate-pair'&&report.state==='succeeded'&&report.nominated&&Number.isFinite(report.currentRoundTripTime))rtt=report.currentRoundTripTime*1000;});
          if(rtt!==null)readings.push(rtt);
        }catch(error){console.debug('Group stats unavailable:',error.message);}
      }
      const el=$('pvt-group-call-network-quality');
      if(el){
        if(!readings.length)el.textContent='Network quality: checking…';
        else{const worst=Math.max(...readings);el.textContent='Network: '+(worst<150?'Good':worst<300?'Fair':'Weak')+' · highest RTT '+Math.round(worst)+' ms';}
      }
    },5000);
  }
  async function startGroupScreenShare(){
    if(!groupCallActive||!groupLocalStream||!navigator.mediaDevices?.getDisplayMedia)return;
    try{
      groupScreenStream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15,max:24}},audio:false});
      groupScreenTrack=groupScreenStream.getVideoTracks()[0];
      if(!groupScreenTrack)throw new Error('Screen sharing is not available.');
      const replacements=[];
      groupPeers.forEach(peer=>{
        const sender=peer.getSenders().find(item=>item.track?.kind==='video');
        if(sender)replacements.push(sender.replaceTrack(groupScreenTrack));
      });
      await Promise.all(replacements);
      groupScreenSharing=true;
      renderGroupTile(user.id,'You · Screen',groupScreenStream,true);
      groupScreenTrack.addEventListener('ended',stopGroupScreenShare,{once:true});
      const button=$('pvt-group-call-screen-share');
      if(button){button.innerHTML='<i class="fa-solid fa-stop"></i><span>Stop sharing</span>';button.setAttribute('aria-label','Stop group screen sharing');button.setAttribute('aria-pressed','true');}
      groupStatus('You are sharing your screen.');
    }catch(error){
      if(error.name!=='NotAllowedError')notify(error.message||'Group screen sharing could not start.');
      await stopGroupScreenShare();
    }
  }
  async function stopGroupScreenShare(){
    const wasSharing=groupScreenSharing||!!groupScreenTrack;
    groupScreenSharing=false;
    if(groupScreenStream)groupScreenStream.getTracks().forEach(track=>{if(track.readyState!=='ended')track.stop();});
    groupScreenStream=null;groupScreenTrack=null;
    const cameraTrack=groupLocalStream?.getVideoTracks()[0];
    if(wasSharing&&cameraTrack){
      const restorations=[];
      groupPeers.forEach(peer=>{
        const sender=peer.getSenders().find(item=>item.track?.kind==='video');
        if(sender)restorations.push(sender.replaceTrack(cameraTrack));
      });
      await Promise.allSettled(restorations);
      renderGroupTile(user.id,'You',groupLocalStream,true);
    }
    const button=$('pvt-group-call-screen-share');
    if(button){button.innerHTML='<i class="fa-solid fa-display"></i><span>Share screen</span>';button.setAttribute('aria-label','Share group screen');button.setAttribute('aria-pressed','false');}
    if(groupCallActive)groupStatus('Connected participants: '+(groupPeers.size+1)+' · Maximum 4');
  }
  async function startGroupVideoCall(){
    if(!room||room.roomType!=='group'||groupCallActive)return;
    try{
      await getUser();
      await loadIceServers();
      const members=await getGroupMembers();
      if(members.length<2)throw new Error('Group call ke liye kam az kam 2 members chahiye.');
      if(members.length>4)throw new Error('Group video call abhi maximum 4 members (including you) support karti hai.');
      groupCallId=crypto.randomUUID();groupCallInitiator=true;groupMuted=false;groupCameraEnabled=true;
      $('pvt-group-call-tiles').innerHTML='';
      showGroupCall(false);
      groupStatus('Camera aur microphone permission le rahe hain…');
      groupLocalStream=await acquireGroupMedia();
      renderGroupTile(user.id,'You',groupLocalStream,true);
      groupCallActive=true;startGroupQualityMonitor();
      $('pvt-group-call-active')?.classList.remove('hidden');
      groupStatus('Group call started · waiting for members');
      await sendGroup('group-call-invite',{group_name:room.title||'Group chat',initiator_name:user.user_metadata?.display_name||'A member'});
    }catch(error){await finishGroupCall(false);notify(error.message||'Group call start nahi hui.');}
  }
  async function joinGroupVideoCall(){
    if(!groupCallId||groupCallActive)return;
    try{
      await loadIceServers();
      const members=await getGroupMembers();
      if(members.length>4)throw new Error('Group video call mein maximum 4 members allowed hain.');
      groupLocalStream=await acquireGroupMedia();
      renderGroupTile(user.id,'You',groupLocalStream,true);
      groupCallActive=true;groupMuted=false;groupCameraEnabled=true;groupCallInitiator=false;startGroupQualityMonitor();
      showGroupCall(false);
      groupStatus('Joining group call…');
      await sendGroup('group-call-join',{});
      groupStatus('Joining · maximum 4 participants');
    }catch(error){await finishGroupCall(false);notify(error.message||'Group call join nahi hui.');}
  }
  async function handleGroupSignal(event,payload){
    if(!user||payload.sender_id===user.id||payload.room_id!==room?.roomId)return;
    try{
      if(event==='group-call-invite'){
        if(groupCallActive||groupCallId){return;}
        groupCallId=payload.call_id;
        $('pvt-group-call-title').textContent=(payload.group_name||'Group')+' video call';
        groupStatus((payload.initiator_name||'A member')+' started a group video call.');
        showGroupCall(true);
      }else if(payload.call_id!==groupCallId)return;
      else if(event==='group-call-join'&&groupCallActive){
        if(groupPeers.size>=3){await sendGroup('group-call-leave',{target_id:payload.sender_id,reason:'full'});return;}
        await createGroupPeer(payload.sender_id,true);
      }else if(event==='group-call-offer'&&payload.target_id===user.id&&groupCallActive){
        if(!groupPeers.has(payload.sender_id))await createGroupPeer(payload.sender_id,false);
        const peer=groupPeers.get(payload.sender_id);
        await peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        for(const candidate of groupPendingCandidates.get(payload.sender_id)||[]){try{await peer.addIceCandidate(new RTCIceCandidate(candidate));}catch(error){console.warn(error.message);}}
        groupPendingCandidates.delete(payload.sender_id);
        const answer=await peer.createAnswer();await peer.setLocalDescription(answer);
        await sendGroup('group-call-answer',{target_id:payload.sender_id,sdp:peer.localDescription});
      }else if(event==='group-call-answer'&&payload.target_id===user.id){
        const peer=groupPeers.get(payload.sender_id);if(peer){await peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));for(const candidate of groupPendingCandidates.get(payload.sender_id)||[]){try{await peer.addIceCandidate(new RTCIceCandidate(candidate));}catch(error){console.warn(error.message);}}groupPendingCandidates.delete(payload.sender_id);}
      }else if(event==='group-call-ice'&&payload.target_id===user.id){
        const peer=groupPeers.get(payload.sender_id);if(payload.candidate){if(peer?.remoteDescription)await peer.addIceCandidate(new RTCIceCandidate(payload.candidate));else{const pending=groupPendingCandidates.get(payload.sender_id)||[];if(pending.length<64)pending.push(payload.candidate);groupPendingCandidates.set(payload.sender_id,pending);}}
      }else if(event==='group-call-leave'){
        const peer=groupPeers.get(payload.sender_id);if(peer){peer.close();groupPeers.delete(payload.sender_id);}groupPendingCandidates.delete(payload.sender_id);
        removeGroupTile(payload.sender_id);
        groupStatus('Connected participants: '+(groupPeers.size+1)+' · Maximum 4');
      }else if(event==='group-call-end'){
        await finishGroupCall(false);
        $('pvt-group-call-title').textContent='Group call ended';
        groupStatus('The group call has ended.');
        $('pvt-group-call-close')?.classList.remove('hidden');
      }
    }catch(error){console.warn('Group call signal:',error.message);groupStatus('Connection issue: '+error.message);}
  }
  async function finishGroupCall(broadcast=true){
    if(broadcast&&groupCallId&&groupCallActive){try{await sendGroup(groupCallInitiator?'group-call-end':'group-call-leave',{});}catch{}}
    groupRecoveryTimers.forEach(timer=>clearTimeout(timer));groupRecoveryTimers.clear();groupRecoveryAttempts.clear();
    clearInterval(groupQualityTimer);groupQualityTimer=null;
    groupPeers.forEach(peer=>peer.close());groupPeers.clear();groupPendingCandidates.clear();
    await stopGroupScreenShare();
    if(groupLocalStream){groupLocalStream.getTracks().forEach(track=>track.stop());groupLocalStream=null;}
    groupCallActive=false;groupCallInitiator=false;groupMuted=false;groupCameraEnabled=true;groupScreenSharing=false;groupScreenStream=null;groupScreenTrack=null;
    $('pvt-group-call-tiles')?.replaceChildren();
    $('pvt-group-call-incoming')?.classList.add('hidden');
    $('pvt-group-call-active')?.classList.add('hidden');
    if(broadcast){groupCallId=null;$('pvt-group-call-overlay')?.classList.add('hidden');}
  }
  $('chat-group-video-call-btn')?.addEventListener('click',startGroupVideoCall);
  $('pvt-group-call-join')?.addEventListener('click',joinGroupVideoCall);
  $('pvt-group-call-decline')?.addEventListener('click',async()=>{await finishGroupCall(false);$('pvt-group-call-overlay')?.classList.add('hidden');groupCallId=null;});
  $('pvt-group-call-leave')?.addEventListener('click',()=>finishGroupCall(true));
  $('pvt-group-call-screen-share')?.addEventListener('click',()=>groupScreenSharing?stopGroupScreenShare():startGroupScreenShare());
  $('pvt-group-call-close')?.addEventListener('click',()=>{$('pvt-group-call-overlay')?.classList.add('hidden');groupCallId=null;});
  $('pvt-group-call-mute')?.addEventListener('click',()=>{
    if(!groupLocalStream)return;groupMuted=!groupMuted;groupLocalStream.getAudioTracks().forEach(track=>track.enabled=!groupMuted);
    $('pvt-group-call-mute').innerHTML=groupMuted?'<i class="fa-solid fa-microphone-slash"></i><span>Unmute</span>':'<i class="fa-solid fa-microphone"></i><span>Mute</span>';
  });
  $('pvt-group-call-camera')?.addEventListener('click',()=>{
    if(!groupLocalStream)return;groupCameraEnabled=!groupCameraEnabled;groupLocalStream.getVideoTracks().forEach(track=>track.enabled=groupCameraEnabled);
    $('pvt-group-call-camera').innerHTML=groupCameraEnabled?'<i class="fa-solid fa-video-slash"></i><span>Camera off</span>':'<i class="fa-solid fa-video"></i><span>Camera on</span>';
  });
  window.pvtCallSetRoom=setupRoom;
  window.addEventListener('beforeunload',()=>{if(localStream)localStream.getTracks().forEach(track=>track.stop());if(pc)pc.close();if(screenStream)screenStream.getTracks().forEach(track=>track.stop());if(groupScreenStream)groupScreenStream.getTracks().forEach(track=>track.stop());if(groupLocalStream)groupLocalStream.getTracks().forEach(track=>track.stop());groupPeers.forEach(peer=>peer.close());});
  if(client)client.auth.getUser().then(({data})=>{user=data.user||null;}).catch(()=>{});
})();