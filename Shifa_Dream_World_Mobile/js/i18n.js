(function(){
  'use strict';
  const translations={
    'A little space, just for you.':'ایک خوبصورت جگہ، صرف آپ کے لیے۔','Share moments, talk to your people and keep your circle close.':'اپنے لمحات شیئر کریں، اپنوں سے بات کریں اور رابطے میں رہیں۔','Create account':'اکاؤنٹ بنائیں','Sign in':'سائن اِن','PRIVATE BY DESIGN':'نجی انداز میں تیار کردہ','MADE TO CONNECT':'رابطوں کے لیے بنایا گیا','YOUR SPACE · YOUR PEOPLE':'آپ کی جگہ · آپ کے اپنے',
    'Your community':'آپ کی کمیونٹی','For you':'آپ کے لیے','Stories':'اسٹوریز','Latest posts':'تازہ پوسٹس','Explore':'دریافت کریں','Reels':'ریلز','Chats':'چیٹس','Profile':'پروفائل','Home':'ہوم','Search':'تلاش','Create post':'پوسٹ بنائیں','Share post':'پوسٹ شیئر کریں','Share story':'اسٹوری شیئر کریں','Online':'آن لائن','Offline':'آف لائن','Find friends':'دوست تلاش کریں','Open Messages':'پیغامات کھولیں','Open Chats':'چیٹس کھولیں','My Profile':'میری پروفائل','Enable notifications':'نوٹیفکیشنز فعال کریں','Private Chat':'نجی چیٹ','Your people. Your conversations.':'آپ کے اپنے، آپ کی گفتگو۔','Stay connected':'رابطے میں رہیں','Search users':'صارفین تلاش کریں','Edit profile':'پروفائل میں ترمیم کریں','Save profile':'پروفائل محفوظ کریں','Followers':'فالوورز','Following':'فالوونگ','Posts':'پوسٹس','Saved':'محفوظ شدہ','Comments':'تبصرے','Like':'پسند کریں','Share':'شیئر کریں','Settings':'سیٹنگز','Language / زبان':'زبان / Language',

    'Schedule message':'پیغام شیڈول کریں','Scheduled messages':'شیڈول کیے گئے پیغامات','Cancel scheduled message':'شیڈول پیغام منسوخ کریں','Cancel':'منسوخ کریں',
    'End-to-end encryption':'اینڈ ٹو اینڈ انکرپشن','End-to-end encrypted · text messages only on this phase':'اینڈ ٹو اینڈ محفوظ · فی الحال صرف ٹیکسٹ پیغامات','Private chat · encryption not enabled':'نجی چیٹ · انکرپشن فعال نہیں','Set up end-to-end encryption':'اینڈ ٹو اینڈ انکرپشن سیٹ اپ کریں','Unable to decrypt on this device':'اس ڈیوائس پر پیغام ڈی کرپٹ نہیں ہو سکا',
    'Share screen':'اسکرین شیئر کریں','Stop sharing':'شیئرنگ بند کریں','Connection interrupted — trying to reconnect…':'کنکشن منقطع ہے — دوبارہ رابطہ ہو رہا ہے…',
    'Account & Data':'اکاؤنٹ اور ڈیٹا','Export your information or request account deletion':'اپنی معلومات ایکسپورٹ کریں یا اکاؤنٹ حذف کرنے کی درخواست دیں','Download a JSON copy of your profile, conversations you belong to, messages, saved items, settings and attachment details.':'اپنی پروفائل، گفتگو، پیغامات، محفوظ آئٹمز، سیٹنگز اور اٹیچمنٹ کی JSON کاپی ڈاؤن لوڈ کریں۔','Export my data (JSON)':'میرا ڈیٹا ایکسپورٹ کریں','Delete account':'اکاؤنٹ حذف کریں','You can submit an account deletion request after confirming your password. Your account is not deleted immediately; the request must be processed securely by the app administrator.':'پاس ورڈ کی تصدیق کے بعد اکاؤنٹ حذف کرنے کی درخواست دیں۔ اکاؤنٹ فوری حذف نہیں ہوگا؛ منتظم اسے محفوظ طریقے سے مکمل کرے گا۔','Confirm your current password':'اپنا موجودہ پاس ورڈ تصدیق کریں','I understand this submits an account deletion request.':'میں سمجھتا ہوں کہ یہ اکاؤنٹ حذف کرنے کی درخواست ہے۔','Request account deletion':'اکاؤنٹ حذف کرنے کی درخواست دیں','Cancel pending deletion request':'زیرِ التوا درخواست منسوخ کریں',

    'Encrypted Backup & Restore':'انکرپٹڈ بیک اپ اور بحالی',
    'Create a password-protected backup including your messages and private media. Restore only merges your own messages into rooms you can still access; it does not recreate deleted rooms or other members\' messages.':'اپنے پیغامات اور نجی میڈیا کا پاس ورڈ سے محفوظ بیک اپ بنائیں۔ بحالی صرف ان چیٹس میں آپ کے اپنے پیغامات شامل کرے گی جن تک آپ کو رسائی ہے؛ حذف شدہ رومز یا دوسرے اراکین کے پیغامات واپس نہیں آئیں گے۔',
    'Backup password (12+ characters)':'بیک اپ پاس ورڈ (کم از کم 12 حروف)',
    'Confirm backup password':'بیک اپ پاس ورڈ کی تصدیق کریں',
    'Create encrypted backup':'انکرپٹڈ بیک اپ بنائیں',
    'Choose Pvt App backup file':'Pvt App بیک اپ فائل منتخب کریں',
    'Backup password':'بیک اپ پاس ورڈ',
    'I understand restore merges data without deleting existing chats.':'میں سمجھتا ہوں کہ بحالی موجودہ چیٹس حذف کیے بغیر ڈیٹا شامل کرے گی۔',
    'Only my own messages and media in accessible rooms will be restored.':'صرف میری اپنی رسائی والی چیٹس کے پیغامات اور میڈیا بحال ہوں گے۔',
    'Validate & restore backup':'بیک اپ کی تصدیق اور بحالی',
    'Keep the backup file and password separately. Pvt App cannot reset a lost backup password. Current browser flow supports manual backups up to 100 MB of media.':'بیک اپ فائل اور پاس ورڈ الگ محفوظ رکھیں۔ Pvt App کھویا ہوا بیک اپ پاس ورڈ واپس نہیں لا سکتی۔ فی الحال براؤزر میں 100 MB تک میڈیا کا دستی بیک اپ دستیاب ہے۔',
    'Loading backup history…':'بیک اپ ہسٹری لوڈ ہو رہی ہے…',
    'No encrypted backup has been created from this account yet.':'اس اکاؤنٹ سے ابھی تک کوئی انکرپٹڈ بیک اپ نہیں بنایا گیا۔',
    'Backup history unavailable.':'بیک اپ ہسٹری دستیاب نہیں۔',
    'Password Management':'پاس ورڈ مینجمنٹ','Change your password securely':'اپنا پاس ورڈ محفوظ طریقے سے تبدیل کریں','Current password':'موجودہ پاس ورڈ','New password':'نیا پاس ورڈ','Confirm new password':'نئے پاس ورڈ کی تصدیق کریں','Update password':'پاس ورڈ تبدیل کریں','Change Email Address':'ای میل ایڈریس تبدیل کریں','Confirmation email will be sent':'تصدیقی ای میل بھیجی جائے گی','New email address':'نیا ای میل ایڈریس','Send email change confirmation':'ای میل تبدیلی کی تصدیق بھیجیں','Email changes take effect only after the confirmation steps required by your Supabase Auth settings are completed.':'ای میل تبدیلی Supabase کی تصدیقی کارروائی مکمل ہونے کے بعد نافذ ہوگی۔','Choose a new password for your account.':'اپنے اکاؤنٹ کے لیے نیا پاس ورڈ منتخب کریں۔','Back to sign in':'سائن اِن پر واپس جائیں','Forgot password?':'پاس ورڈ بھول گئے؟',
    'Two-step verification':'دو مرحلوں کی تصدیق','Enter the current code from your authenticator app to continue.':'جاری رکھنے کے لیے اپنے آتھنٹیکیٹر ایپ کا موجودہ کوڈ درج کریں۔','6-digit authenticator code':'6 ہندسوں کا آتھنٹیکیٹر کوڈ','Verify and continue':'تصدیق کریں اور جاری رکھیں','Account Security':'اکاؤنٹ سیکیورٹی','Authenticator and signed-in sessions':'آتھنٹیکیٹر اور فعال سیشنز','Set up authenticator app':'آتھنٹیکیٹر ایپ سیٹ اپ کریں','Verification code':'تصدیقی کوڈ','Verify and enable 2FA':'تصدیق کرکے 2FA فعال کریں','Cancel setup':'سیٹ اپ منسوخ کریں','Turn off authenticator':'آتھنٹیکیٹر بند کریں','Current session':'موجودہ سیشن','Sign out other devices':'دیگر ڈیوائسز سے سائن آؤٹ کریں','This device':'یہ ڈیوائس','Two-step verification is enabled.':'دو مرحلوں کی تصدیق فعال ہے۔','Two-step verification is not enabled.':'دو مرحلوں کی تصدیق فعال نہیں ہے۔',
    'Welcome to your chat':'اپنی چیٹ میں خوش آمدید',
    'Sign in or create an account to continue.':'جاری رکھنے کے لیے سائن اِن کریں یا اکاؤنٹ بنائیں۔',
    'Email':'ای میل','Password':'پاس ورڈ','Sign in':'سائن اِن','Forgot password?':'پاس ورڈ بھول گئے؟',
    'New here?':'یہاں نئے ہیں؟','Create account':'اکاؤنٹ بنائیں','Already registered?':'پہلے سے رجسٹرڈ ہیں؟',
    'Your messages':'آپ کے پیغامات','Add a friend and start a conversation. Your chats will appear here.':'دوست شامل کریں اور گفتگو شروع کریں۔ آپ کی چیٹس یہاں نظر آئیں گی۔',
    'Find friends':'دوست تلاش کریں','Messages':'پیغامات','Notifications':'نوٹیفکیشنز','Back':'واپس','Save privacy settings':'پرائیویسی سیٹنگز محفوظ کریں',
    'Direct messages':'ذاتی پیغامات','Group messages':'گروپ پیغامات','Friend requests':'دوستی کی درخواستیں',
    'Alerts from one-to-one chats':'ذاتی چیٹس کے الرٹس','Alerts from group conversations':'گروپ گفتگو کے الرٹس',
    'Alerts when someone sends a request':'درخواست موصول ہونے پر الرٹ',
    'Read Receipts':'دیکھے جانے کی رسید','Typing Indicators':'ٹائپنگ اشارے','Last Seen':'آخری بار آن لائن',
    'Enabled':'فعال','Disabled':'غیر فعال','Everyone':'سب لوگ','Friends only':'صرف دوست','Nobody':'کوئی نہیں',
    'Signed in':'سائن اِن ہیں','Sign out':'سائن آؤٹ','Write a message…':'پیغام لکھیں…',
    'Share image':'تصویر شیئر کریں','Share document':'دستاویز شیئر کریں','Record voice message':'وائس پیغام ریکارڈ کریں',
    'Voice message':'وائس پیغام','Cancel':'منسوخ','Stop':'روکیں','Saved Messages':'محفوظ پیغامات',
    'Search conversations':'گفتگو تلاش کریں','Search messages':'پیغامات تلاش کریں','Create group chat':'گروپ چیٹ بنائیں',
    'Your private space to connect with friends, share messages and stay in touch.':'دوستوں سے رابطے، پیغامات شیئر کرنے اور بات چیت کے لیے آپ کی نجی جگہ۔',
    'Welcome to Pvt App':'پی وی ٹی ایپ میں خوش آمدید','Save':'محفوظ کریں','Send':'بھیجیں','Delete':'حذف کریں',
    'Reply':'جواب دیں','Forward':'آگے بھیجیں','Edit':'ترمیم کریں','Copy':'کاپی کریں','Close':'بند کریں',
    'Online':'آن لائن','Offline':'آف لائن','Typing…':'ٹائپ کر رہے ہیں…','Active now':'ابھی فعال',
    'Privacy Controls':'پرائیویسی کنٹرولز','Settings':'سیٹنگز','English':'English','اردو':'اردو'
  };
  const reverse=Object.fromEntries(Object.entries(translations).map(([en,ur])=>[ur,en]));
  const skipSelector='#chat-messages,#chat-message-input,#chat-user-email,input,textarea,[contenteditable="true"],script,style';
  let lang='en',observer=null,scheduled=false;
  function convertText(root){
    const map=lang==='ur'?translations:reverse;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){
      if(!node.nodeValue.trim()||node.parentElement?.closest(skipSelector))return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }});
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(node=>{const raw=node.nodeValue,trim=raw.trim(),translated=map[trim];if(translated)node.nodeValue=raw.replace(trim,translated);});
    root.querySelectorAll?.('[placeholder],[title],[aria-label]').forEach(el=>{
      ['placeholder','title','aria-label'].forEach(attr=>{const val=el.getAttribute(attr);if(val&&map[val])el.setAttribute(attr,map[val]);});
    });
  }
  function setLanguage(next,save=true){
    lang=next==='ur'?'ur':'en';
    document.documentElement.lang=lang==='ur'?'ur':'en';
    document.documentElement.dir=lang==='ur'?'rtl':'ltr';
    document.documentElement.dataset.language=lang;
    if(save){try{localStorage.setItem('pvt-app-language',lang);}catch(e){}}
    convertText(document.body);
    const picker=document.getElementById('chat-language-select');if(picker)picker.value=lang;
    window.dispatchEvent(new CustomEvent('pvt-language-change',{detail:{language:lang}}));
  }
  function init(){
    try{lang=localStorage.getItem('pvt-app-language')==='ur'?'ur':'en';}catch(e){lang='en';}
    setLanguage(lang,false);
    const picker=document.getElementById('chat-language-select');
    picker?.addEventListener('change',()=>setLanguage(picker.value));
    observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;convertText(document.body);});});
    observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  }
  window.pvtI18n={setLanguage,getLanguage:()=>lang,translate:(value)=>((lang==='ur'?translations:reverse)[value]||value)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();