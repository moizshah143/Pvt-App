(function(){
  'use strict';
  const KEY='pvt-app-lock-v1',ITERATIONS=210000;
  let config=null,locked=false,idleTimer=null,failures=0,nextAllowedAt=0,unlocking=false;
  const $=id=>document.getElementById(id);
  const read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch(_){return null;}};
  const write=value=>{try{localStorage.setItem(KEY,JSON.stringify(value));return true;}catch(_){return false;}};
  const status=(message,error=false)=>{const el=$('pvt-app-lock-status');if(el){el.textContent=message;el.classList.toggle('is-error',error);}const settings=$('pvt-app-lock-settings-status');if(settings)settings.textContent=message;};
  const bytesToHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  async function derive(pin,salt){
    if(!crypto.subtle)throw new Error('Secure PIN storage needs a modern HTTPS browser.');
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
    return bytesToHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,256));
  }
  async function makeConfig(pin,timeout){
    const salt=crypto.getRandomValues(new Uint8Array(16));
    return {version:1,salt:bytesToHex(salt),hash:await derive(pin,salt),iterations:ITERATIONS,timeout:Number(timeout)||5,updatedAt:Date.now()};
  }
  function setOverlay(value){
    const overlay=$('pvt-app-lock-overlay');if(!overlay)return;
    locked=!!value;overlay.classList.toggle('hidden',!locked);overlay.setAttribute('aria-hidden',String(!locked));
    document.body.classList.toggle('pvt-app-is-locked',locked);
    if(locked){const input=$('pvt-app-lock-entry');if(input){input.value='';setTimeout(()=>input.focus(),80);}}
  }
  function clearIdle(){if(idleTimer)clearTimeout(idleTimer);idleTimer=null;}
  function armIdle(){clearIdle();if(!config||locked)return;idleTimer=setTimeout(()=>setOverlay(true),Math.max(1,Number(config.timeout)||5)*60000);}
  function updateSettings(){
    const button=$('pvt-app-lock-enable'),disable=$('pvt-app-lock-disable'),lockNow=$('pvt-app-lock-now');
    if(button)button.textContent=config?'Update app PIN':'Enable app lock';
    if(disable)disable.disabled=!config;if(lockNow)lockNow.disabled=!config;
    const settings=$('pvt-app-lock-settings-status');if(settings)settings.textContent=config?'App lock is enabled on this device.':'App lock is off.';
    const timeout=$('pvt-app-lock-timeout');if(timeout&&config)timeout.value=String(config.timeout||5);
  }
  async function enable(){
    const pin=$('pvt-app-lock-new-pin')?.value||'',confirm=$('pvt-app-lock-confirm-pin')?.value||'';
    if(!/^\d{6}$/.test(pin)){status('Enter exactly 6 digits.',true);return;}
    if(pin!==confirm){status('PINs do not match.',true);return;}
    try{const button=$('pvt-app-lock-enable');if(button)button.disabled=true;
      const next=await makeConfig(pin,$('pvt-app-lock-timeout')?.value||5);
      if(!write(next))throw new Error('Could not save app lock on this device.');
      config=next;$('pvt-app-lock-new-pin').value='';$('pvt-app-lock-confirm-pin').value='';updateSettings();status('App lock enabled on this device.');armIdle();
    }catch(error){status(error.message||'Could not enable app lock.',true);}
    finally{const button=$('pvt-app-lock-enable');if(button)button.disabled=false;}
  }
  async function unlock(event){
    event?.preventDefault();if(unlocking||!config)return;
    if(Date.now()<nextAllowedAt){status('Please wait before trying again.',true);return;}
    const input=$('pvt-app-lock-entry'),pin=input?.value||'';
    if(!/^\d{6}$/.test(pin)){status('Enter your 6-digit PIN.',true);return;}
    unlocking=true;const button=$('pvt-app-lock-unlock-form')?.querySelector('button');if(button)button.disabled=true;
    try{
      const salt=Uint8Array.from(config.salt.match(/.{2}/g).map(x=>parseInt(x,16)));
      const actual=await derive(pin,salt),expected=config.hash;
      let diff=actual.length^expected.length;for(let i=0;i<Math.max(actual.length,expected.length);i++)diff|=(actual.charCodeAt(i)||0)^(expected.charCodeAt(i)||0);
      if(diff!==0){failures++;if(failures>=5){nextAllowedAt=Date.now()+30000;failures=0;}throw new Error('Incorrect PIN. Try again.');}
      failures=0;setOverlay(false);status('Unlocked.');armIdle();
    }catch(error){status(error.message||'Unable to unlock.',true);if(input){input.value='';input.focus();}}
    finally{unlocking=false;if(button)button.disabled=false;}
  }
  function disable(){
    if(!config)return;
    if(!window.confirm('Disable the local app lock on this device?'))return;
    try{localStorage.removeItem(KEY);config=null;clearIdle();updateSettings();status('App lock disabled.');}
    catch(_){status('Could not disable app lock.',true);}
  }
  function init(){
    config=read();updateSettings();
    $('pvt-app-lock-enable')?.addEventListener('click',enable);
    $('pvt-app-lock-disable')?.addEventListener('click',disable);
    $('pvt-app-lock-now')?.addEventListener('click',()=>{if(config)setOverlay(true);});
    $('pvt-app-lock-unlock-form')?.addEventListener('submit',unlock);
    $('pvt-app-lock-timeout')?.addEventListener('change',()=>{if(!config)return;config.timeout=Number($('pvt-app-lock-timeout').value)||5;if(write(config))armIdle();else status('Could not save timeout preference.',true);});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){clearIdle();if(config)setOverlay(true);}else armIdle();});
    ['pointerdown','keydown','touchstart'].forEach(name=>document.addEventListener(name,armIdle,{passive:true}));
    window.addEventListener('pagehide',()=>{clearIdle();if(config)locked=true;});
    window.addEventListener('pageshow',()=>{if(config)setOverlay(true);});
    if(config)setOverlay(true);else armIdle();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();