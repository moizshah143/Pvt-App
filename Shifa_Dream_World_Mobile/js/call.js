(() => {
  'use strict';
  const SUPABASE_URL='https://xarulqxfxyytusctiski.supabase.co';
  const SUPABASE_KEY='sb_publishable_d0SKkgcfmo6ER7rutfa90Q_DEB5QNBS';
  const $=id=>document.getElementById(id);
  const client=window.supabase?.createClient?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):null;
  const overlay=$('pvt-call-overlay');
  let user=null, room=null, channel=null, channelReady=null, pc=null, localStream=null;
  let pendingOffer=null, pendingCandidates=[], callState='idle', peerName='Private contact';
  let durationTimer=null, callStartedAt=0, timeoutTimer=null, muted=false;
  const events=['call-invite','call-answer','call-ice','call-end','call-reject','call-busy'];
  function status(text){$('pvt-call-status').textContent=text;}
  function show(){overlay?.classList.remove('hidden');}
  function hide(){overlay?.classList.add('hidden');}
  function notify(text){if(typeof window.toast==='function')window.toast(text);}
  async function getUser(){
    if(user)return user;
    const {data,error}=await client.auth.getUser();
    if(error)throw error;
    user=data.user;
    return user;
  }
  async function send(event,payload={}){
    if(!channel||!channelReady)throw new Error('Call connection ready nahi hai.');
    const state=await channelReady;
    if(state!=='SUBSCRIBED')throw new Error('Call signalling connect nahi hui. Dobara try karo.');
    const result=await channel.send({type:'broadcast',event,payload:{...payload,sender_id:user.id,room_id:room.roomId}});
    if(result!=='ok'&&result?.status!=='ok')throw new Error('Call signal send nahi hua.');
  }
  async function setupRoom(next){
    if(room?.roomId===next.roomId)return;
    if(callState!=='idle')await finishCall(false);
    if(channel){await client.removeChannel(channel);channel=null;channelReady=null;}
    room=next;
    const canCall=!!room?.roomId&&room.memberCount===2&&room.roomType!=='group';
    $('chat-call-btn')?.classList.toggle('hidden',!canCall);
    if(!canCall)return;
    try{
      await getUser();
      channel=client.channel('pvt-call:'+room.roomId,{config:{private:true,broadcast:{ack:true}}});
      events.forEach(event=>channel.on('broadcast',{event},({payload})=>handleSignal(event,payload||{})));
      channelReady=new Promise(resolve=>{
        channel.subscribe(state=>{if(state==='SUBSCRIBED'||state==='CHANNEL_ERROR'||state==='TIMED_OUT'||state==='CLOSED')resolve(state);});
      });
      const result=await channelReady;
      if(result!=='SUBSCRIBED')console.warn('Call channel status:',result);
    }catch(error){console.warn('Call channel:',error.message);}
  }
  async function getPeer(){
    const {data,error}=await client.from('room_members').select('user_id').eq('room_id',room.roomId).neq('user_id',user.id).limit(1);
    if(error)throw error;
    const peer=data?.[0]?.user_id;
    if(!peer)throw new Error('Doosra member nahi mila.');
    const {data:profile}=await client.from('profiles').select('display_name,username').eq('user_id',peer).maybeSingle();
    peerName=profile?.display_name||profile?.username||'Private contact';
    return peer;
  }
  function setCallUI(state,label){
    callState=state;show();
    $('pvt-call-title').textContent=state==='incoming'?'Incoming call':state==='outgoing'?'Calling…':state==='active'?'Connected':'Audio call';
    $('pvt-call-peer').textContent=peerName;
    status(label);
    $('pvt-call-incoming-actions').classList.toggle('hidden',state!=='incoming');
    $('pvt-call-active-actions').classList.toggle('hidden',state!=='active');
    $('pvt-call-close').classList.toggle('hidden',!['ended','rejected','failed'].includes(state));
  }
  async function acquireMedia(){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Audio calls ke liye HTTPS aur microphone permission zaroori hai.');
    return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  }
  function makePeer(){
    pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]});
    pendingCandidates=[];
    pc.onicecandidate=null;
    pc.ontrack=event=>{
      const audio=$('pvt-call-remote-audio');
      if(audio.srcObject!==event.streams[0])audio.srcObject=event.streams[0];
      audio.play().catch(()=>status('Tap screen if audio is muted by browser.'));
    };
    pc.onconnectionstatechange=()=>{
      if(!pc)return;
      if(pc.connectionState==='connected'){setCallUI('active','Connected');startDuration();}
      if(['failed','disconnected'].includes(pc.connectionState)){status('Connection interrupted…');}
      if(pc.connectionState==='closed'&&callState==='active')finishCall(false);
    };
    return pc;
  }
  async function addLocalTracks(){
    localStream=await acquireMedia();
    localStream.getTracks().forEach(track=>pc.addTrack(track,localStream));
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
    const queued=pendingCandidates.splice(0);
    for(const candidate of queued){try{await pc.addIceCandidate(new RTCIceCandidate(candidate));}catch(error){console.warn('ICE candidate:',error.message);}}
  }
  async function startOutgoing(){
    if(callState!=='idle'||!room||room.memberCount!==2)return;
    try{
      await getUser();await getPeer();
      if(!channel||await channelReady!=='SUBSCRIBED')throw new Error('Call connection ready nahi hai.');
      setCallUI('outgoing','Requesting microphone…');
      pc=makePeer();await addLocalTracks();
      const offer=await pc.createOffer();await pc.setLocalDescription(offer);await waitForIceGathering();
      await send('call-invite',{sdp:pc.localDescription});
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
        pendingOffer=payload;
        const {data}=await client.from('profiles').select('display_name,username').eq('user_id',payload.sender_id).maybeSingle();
        peerName=data?.display_name||data?.username||'Private contact';
        setCallUI('incoming','Someone is calling you…');
      }else if(event==='call-answer'&&callState==='outgoing'&&pc){
        clearTimeout(timeoutTimer);await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));await flushCandidates();
      }else if(event==='call-ice'&&pc&&payload.candidate){
        if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        else pendingCandidates.push(payload.candidate);
      }else if(event==='call-end'||event==='call-reject'){
        await finishCall(true,event==='call-reject'?'Call declined':'Call ended');
      }else if(event==='call-busy'&&callState==='outgoing'){
        await finishCall(true,'Line is busy');
      }
    }catch(error){console.warn('Call signal:',error.message);}
  }
  function startDuration(){
    if(durationTimer)return;
    callStartedAt=Date.now();
    durationTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-callStartedAt)/1000);status(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));},1000);
  }
  async function finishCall(closePanel=false,message='Call ended'){
    clearTimeout(timeoutTimer);timeoutTimer=null;
    if(durationTimer)clearInterval(durationTimer);durationTimer=null;
    if(localStream){localStream.getTracks().forEach(track=>track.stop());localStream=null;}
    if(pc){pc.ontrack=null;pc.onicecandidate=null;pc.close();pc=null;}
    const audio=$('pvt-call-remote-audio');if(audio){audio.pause();audio.srcObject=null;}
    pendingOffer=null;pendingCandidates=[];muted=false;
    $('pvt-call-mute').innerHTML='<i class="fa-solid fa-microphone"></i><span>Mute</span>';
    callState='idle';
    if(closePanel){setCallUI('ended',message);$('pvt-call-close').classList.remove('hidden');}
    else hide();
  }
  $('chat-call-btn')?.addEventListener('click',startOutgoing);
  $('pvt-call-accept')?.addEventListener('click',acceptIncoming);
  $('pvt-call-reject')?.addEventListener('click',async()=>{await send('call-reject');await finishCall(true,'Call declined');});
  $('pvt-call-end')?.addEventListener('click',async()=>{try{await send('call-end');}catch{}await finishCall(true,'Call ended');});
  $('pvt-call-close')?.addEventListener('click',()=>hide());
  $('pvt-call-mute')?.addEventListener('click',()=>{
    if(!localStream)return;
    muted=!muted;localStream.getAudioTracks().forEach(track=>track.enabled=!muted);
    $('pvt-call-mute').innerHTML=muted?'<i class="fa-solid fa-microphone-slash"></i><span>Unmute</span>':'<i class="fa-solid fa-microphone"></i><span>Mute</span>';
  });
  window.pvtCallSetRoom=setupRoom;
  window.addEventListener('beforeunload',()=>{if(localStream)localStream.getTracks().forEach(track=>track.stop());if(pc)pc.close();});
  if(client)client.auth.getUser().then(({data})=>{user=data.user||null;}).catch(()=>{});
})();