// Fix duplicate icon in More button cleanly
    document.querySelector('[data-tab="more"] .fa-grid-2')?.remove();

    // ==================== LOCAL STORAGE STATE ====================
    const STORE_KEY = 'shifa_dream_world_mobile_v1';
    const defaultState = {
      favorites: [],
      hearts: 25,
      ownedGifts: [],
      polaroids: [
        { img: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=500&q=80', caption: 'Halke gulabi phool Mootiii ke liye' }
      ],
      stickies: [
        'Oye Mootiii, zyada overthink na kiya karo.',
        'Tumhari hansi achi lagti hai, bas banti raha karo.'
      ],
      diary: [
        { title: 'Pehla Note', date: new Date().toLocaleDateString(), body: 'Jo bhi dil mein ho yahan likh diya karo. Ye sirf yahin save rehta hai.' }
      ],
      bestQuiz: 0,
      moods: []
    };

    function loadState() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        return {
          ...defaultState, ...saved,
          favorites: Array.isArray(saved.favorites) ? saved.favorites.filter(Number.isInteger) : [],
          hearts: Number.isFinite(Number(saved.hearts)) ? Math.max(0, Number(saved.hearts)) : defaultState.hearts,
          ownedGifts: Array.isArray(saved.ownedGifts) ? saved.ownedGifts : [],
          polaroids: Array.isArray(saved.polaroids) ? saved.polaroids : defaultState.polaroids,
          stickies: Array.isArray(saved.stickies) ? saved.stickies : defaultState.stickies,
          diary: Array.isArray(saved.diary) ? saved.diary : defaultState.diary,
          moods: Array.isArray(saved.moods) ? saved.moods : []
        };
      } catch (error) { return { ...defaultState }; }
    }
    let state = loadState();
    function localDateKey(date = new Date()) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    function escapeHTML(value) {
      return String(value ?? '').replace(/[&<>\"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[ch]));
    }
    function saveState() {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
      } catch (e) {
        toast('Storage full ho gaya — chhoti photo try karo.');
      }
      syncStats();
    }

    function syncStats() {
      document.getElementById('top-hearts').textContent = state.hearts;
      document.getElementById('stat-hearts').textContent = state.hearts;
      document.getElementById('stat-favs').textContent = state.favorites.length;
      document.getElementById('fav-num').textContent = state.favorites.length;
      document.getElementById('stat-diary').textContent = state.diary.length;
    }

    function toast(msg) {
      const el = document.getElementById('toast');
      document.getElementById('toast-msg').textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.add('hidden'), 2200);
    }

    // ==================== SUBTLE BACKGROUND MUSIC ====================
    let musicOn = false;
    let musicVolume = Number(localStorage.getItem('shifa_music_volume') || 35) / 100;
    let audioCtx = null, chimeTimer = null;
    const chords = [
      [261.63, 329.63, 392.00],
      [220.00, 261.63, 329.63],
      [174.61, 220.00, 261.63],
      [196.00, 246.94, 293.66]
    ];
    let chordIdx = 0;

    function playSoftChime() {
      if (!audioCtx || !musicOn) return;
      const notes = chords[chordIdx++ % chords.length];
      notes.forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = audioCtx.currentTime + i * 0.18;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.07 * musicVolume), t + 0.5);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(t); osc.stop(t + 3.3);
      });
    }

    function startBackgroundMusic() {
      musicOn = true;
      const btn = document.getElementById('music-toggle-btn');
      const icon = document.getElementById('music-icon');
      btn.classList.add('music-pulse');
      icon.className = 'fa-solid fa-music text-sm';

      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) { musicOn = false; btn.classList.remove('music-pulse'); toast('Audio is browser mein supported nahi'); return; }
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      clearInterval(chimeTimer);
      playSoftChime();
      chimeTimer = setInterval(playSoftChime, 4200);
    }

    function stopBackgroundMusic() {
      musicOn = false;
      const btn = document.getElementById('music-toggle-btn');
      const icon = document.getElementById('music-icon');
      btn.classList.remove('music-pulse');
      icon.className = 'fa-solid fa-volume-xmark text-sm';
      clearInterval(chimeTimer);
      if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
    }

    document.getElementById('music-toggle-btn').addEventListener('click', () => {
      if (musicOn) stopBackgroundMusic();
      else startBackgroundMusic();
    });

    // ==================== FALLING PETALS ====================
    function spawnPetal() {
      const layer = document.getElementById('petal-layer');
      const p = document.createElement('div');
      p.className = 'petal';
      const s = 12 + Math.random() * 10;
      const c = ['#FFD1DF', '#FFE4EC', '#F8BBD0'][Math.floor(Math.random() * 3)];
      p.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path fill="${c}" d="M12 2C7 2 3 7 3 13c0 5 4 9 9 9s9-4 9-9c0-6-4-11-9-11z"/></svg>`;
      p.style.left = Math.random() * 96 + '%';
      p.style.animationDuration = (10 + Math.random() * 8) + 's';
      layer.appendChild(p);
      setTimeout(() => p.remove(), 19000);
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setInterval(() => { if (!document.hidden && document.querySelector('#main-app:not(.hidden)')) spawnPetal(); }, 3500);
    }

    // ==================== NAVIGATION & AUTH ====================
    const welcomeScreen = document.getElementById('welcome-screen');
    const passcodeScreen = document.getElementById('passcode-screen');
    const mainApp = document.getElementById('main-app');

    document.getElementById('btn-enter').addEventListener('click', () => {
      startBackgroundMusic();
      welcomeScreen.classList.add('hidden');
      passcodeScreen.classList.remove('hidden');
    });

    document.getElementById('btn-back-welcome').addEventListener('click', () => {
      passcodeScreen.classList.add('hidden');
      welcomeScreen.classList.remove('hidden');
    });

    document.getElementById('passcode-form').addEventListener('submit', e => {
      e.preventDefault();
      const val = document.getElementById('passcode-input').value.trim().toLowerCase();
      if (val === 'mootiii') {
        passcodeScreen.classList.add('hidden');
        mainApp.classList.remove('hidden');
        syncStats();
        toast('Welcome, Mootiii');
      } else {
        toast('Passcode sahi nahi hai');
      }
    });

    document.getElementById('btn-lock-app').addEventListener('click', () => {
      mainApp.classList.add('hidden');
      passcodeScreen.classList.remove('hidden');
      document.getElementById('passcode-input').value = '';
      stopBackgroundMusic();
    });

    const tabTitles = {
      home: 'Pvt App',
      letter: 'Mera Khat',
      reasons: '100 Reasons',
      garden: 'Flower Garden',
      more: 'Aur Bhi Kuch',
      chat: 'Private Chat',
      social: 'Friends',
      profile: 'My Profile'
    };

    function switchTab(tab) {
      document.querySelectorAll('.app-tab').forEach(el => el.classList.add('hidden'));
      document.getElementById('tab-' + tab).classList.remove('hidden');
      document.querySelectorAll('.bnav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.getElementById('header-title').textContent = tabTitles[tab] || 'Pvt App';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (tab === 'garden') setTimeout(() => { resizeGarden(); requestAnimationFrame(drawGarden); }, 40);
    }

    document.querySelectorAll('.bnav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    // ==================== LIVE LOVE COUNTER ====================
    const START_DATE_KEY = 'shifa_dream_world_start_date';
    const startDateInput = document.getElementById('start-date-input');
    const storedStartDate = localStorage.getItem(START_DATE_KEY) || '2024-02-14';
    startDateInput.value = storedStartDate;
    let startDate = new Date(storedStartDate + 'T00:00:00');
    startDateInput.addEventListener('change', () => {
      const selected = new Date(startDateInput.value + 'T00:00:00');
      if (!startDateInput.value || Number.isNaN(selected.getTime()) || selected > new Date()) {
        toast('Valid past ya aaj ki date select karo'); startDateInput.value = localStorage.getItem(START_DATE_KEY) || '2024-02-14'; return;
      }
      startDate = selected; localStorage.setItem(START_DATE_KEY, startDateInput.value); updateCounter();
    });
    function updateCounter() {
      const diff = Math.max(0, Date.now() - startDate.getTime());
      document.getElementById('cnt-days').textContent = Math.floor(diff / 86400000);
      document.getElementById('cnt-hours').textContent = String(Math.floor((diff / 3600000) % 24)).padStart(2, '0');
      document.getElementById('cnt-mins').textContent = String(Math.floor((diff / 60000) % 60)).padStart(2, '0');
      document.getElementById('cnt-secs').textContent = String(Math.floor((diff / 1000) % 60)).padStart(2, '0');
    }
    updateCounter();
    setInterval(updateCounter, 1000);

    // ==================== DAILY NOTE ====================
    const dailyNotes = [
      'Aaj paani peena mat bhoolna, Mootiii.',
      'Tumse thodi si baat kar ke din halka ho jata hai.',
      'Zyada overthink na kiya karo, sab set ho jayega.',
      'Tumhara gussa bhi cute hai, bas jaldi maan jaya karo.',
      'Aaj koi achi cheez khana, banta hai.'
    ];
    let dIdx = 0;
    const DAILY_REWARD_KEY = 'shifa_dream_world_daily_reward';
    const dailyButton = document.getElementById('btn-daily-note');
    function syncDailyReward() {
      const claimed = localStorage.getItem(DAILY_REWARD_KEY) === new Date().toDateString();
      const savedNote = localStorage.getItem(DAILY_REWARD_KEY + '_note');
      if (claimed && savedNote) document.getElementById('daily-note-text').textContent = savedNote;
      dailyButton.disabled = claimed;
      dailyButton.textContent = claimed ? 'Aaj ka note dekh liya' : 'Note Kholo (+5 Hearts)';
      dailyButton.classList.toggle('opacity-60', claimed);
    }
    syncDailyReward();
    dailyButton.addEventListener('click', () => {
      if (localStorage.getItem(DAILY_REWARD_KEY) === new Date().toDateString()) return toast('Aaj ka reward mil chuka hai');
      const note = dailyNotes[dIdx++ % dailyNotes.length];
      document.getElementById('daily-note-text').textContent = note;
      state.hearts += 5; localStorage.setItem(DAILY_REWARD_KEY, new Date().toDateString());
      localStorage.setItem(DAILY_REWARD_KEY + '_note', note);
      saveState(); syncDailyReward(); toast('+5 Hearts mile');
    });

    // ==================== LOVE LETTER ====================
    const letterText = `Shifa,

Koi badi badi baatein likhna nahi aata mujhe, bas jo dil mein tha woh seedha likh diya.

Pata hi nahi chala kab tum meri daily routine ka sabse acha hissa ban gayin. Din kitna hi boring kyun na ho, tumhara ek chhota message dekh kar mood khud hi theek ho jata hai.

Tumhari hansi, chhoti baaton par nakhre, aur phir itna khayal rakhna — ye sab bohot real lagta hai. Bas itna chahta hoon ke tum hamesha aise hi khush raho.

Jab bhi koi baat pareshan kare, apna khayal rakhna aur kisi bharosemand insan se baat kar lena.`;
    let typeTimer, typed = false;
    function runLetter() {
      const el = document.getElementById('letter-body');
      el.textContent = '';
      clearInterval(typeTimer);
      let i = 0;
      typeTimer = setInterval(() => {
        el.textContent += letterText.charAt(i++);
        if (i >= letterText.length) clearInterval(typeTimer);
      }, 22);
    }
    document.getElementById('envelope-trigger').addEventListener('click', () => {
      document.getElementById('envelope-box').classList.add('envelope-open');
      setTimeout(() => {
        document.getElementById('letter-paper').classList.remove('hidden');
        if (!typed) { typed = true; runLetter(); }
      }, 420);
    });
    document.getElementById('btn-replay-letter').addEventListener('click', runLetter);

    // ==================== 100 NATURAL REASONS ====================
    const reasons100 = [
      'Tumhari hansi din ko halka kar deti hai.',
      'Tumhari baaton mein apnapan mehsoos hota hai.',
      'Tum chhoti chhoti khushiyan notice karti ho.',
      'Tumhari honesty qabil-e-qadr hai.',
      'Tum mushkil baat bhi samjha deti ho.',
      'Tumhari creativity har cheez ko khaas banati hai.',
      'Tum apne goals ke liye koshish karti ho.',
      'Tumhari curiosity se nayi baatein seekhne ko milti hain.',
      'Tum dusron ki baat tawajjo se sunti ho.',
      'Tum apni galti maan sakti ho.',
      'Tumhari simplicity achi lagti hai.',
      'Tumhari sense of humour mood fresh kar deti hai.',
      'Tum apne andaaz mein unique ho.',
      'Tum chhoti achievements celebrate karti ho.',
      'Tumhare ideas interesting hote hain.',
      'Tum apni pasand khul kar batati ho.',
      'Tum kisi ka din behtar bana sakti ho.',
      'Tumhari mehnat nazar aati hai.',
      'Tum naye experiences ke liye open ho.',
      'Tum apne andaaz se yaad reh jati ho.',
      'Tumhari awaaz pehchani si lagti hai.',
      'Tumhare messages mein warmth hoti hai.',
      'Tum kabhi kabhi funny observations karti ho.',
      'Tum apni favourite cheezon ke bare mein excitement se batati ho.',
      'Tumhara andaaz natural hai.',
      'Tum apni boundaries samajhti ho.',
      'Tum dusron ki privacy ka khayal rakhti ho.',
      'Tum apne faislon par sochti ho.',
      'Tum mushkil waqt mein himmat dikhati ho.',
      'Tumhari baat karne ki style alag hai.',
      'Tum achi memories sambhal kar rakhti ho.',
      'Tum apni family ko importance deti ho.',
      'Tum naye skills seekhne ki koshish karti ho.',
      'Tum apne doston ki baat yaad rakhti ho.',
      'Tumhari kindness chhoti baaton mein dikhti hai.',
      'Tum kisi ko encourage kar sakti ho.',
      'Tum apni pasand ka music enjoy karti ho.',
      'Tumhari imagination achi hai.',
      'Tum kisi cheez ko detail se samajhna chahti ho.',
      'Tum apne mood ko words de sakti ho.',
      'Tumhari smile photos mein bhi chamakti hai.',
      'Tumhari energy kabhi kabhi sab ko hansa deti hai.',
      'Tum apne favourite moments share karti ho.',
      'Tum simple plans ko bhi special bana deti ho.',
      'Tumhari baaton se naye topics nikal aate hain.',
      'Tum apne comfort ka khayal rakhti ho.',
      'Tum zaroorat par break lena jaanti ho.',
      'Tum apni growth ko importance deti ho.',
      'Tum dusron ki achievements par khush hoti ho.',
      'Tum apne promises ko serious leti ho.',
      'Tumhara patience appreciate karne layak hai.',
      'Tum apni language mein pyari lagti ho.',
      'Tumhari favourite stories sunna interesting hota hai.',
      'Tum kisi jagah ki chhoti details notice karti ho.',
      'Tum apni choices khud karna pasand karti ho.',
      'Tum apni feelings express karne ki koshish karti ho.',
      'Tumhari baaton mein sincerity hoti hai.',
      'Tum kisi boring din mein bhi fun dhoond leti ho.',
      'Tumhare saath conversation natural rehti hai.',
      'Tumhari positive aadatein inspire karti hain.',
      'Tum kisi ki help karne se pehle samajhne ki koshish karti ho.',
      'Tum apni favourite memories dobara yaad karti ho.',
      'Tumhari curiosity conversations ko interesting banati hai.',
      'Tumhara confidence waqt ke saath grow karta hai.',
      'Tum apne kaam ko behtar banana chahti ho.',
      'Tumhari thoughtful suggestions kaam aati hain.',
      'Tum chhoti details ko importance deti ho.',
      'Tumhare jokes unexpected hote hain.',
      'Tum apni favourite books ya shows par achi baat karti ho.',
      'Tum kisi naye idea ko explore karti ho.',
      'Tum apne aas paas ki beauty notice karti ho.',
      'Tumhari laugh contagious ho sakti hai.',
      'Tum apne andaaz mein care show karti ho.',
      'Tum apne logon ke liye waqt nikalti ho.',
      'Tum apni achievements par fakhr kar sakti ho.',
      'Tum apne aap ko improve karne ki koshish karti ho.',
      'Tum kisi ko judge karne se pehle sunti ho.',
      'Tum apni creativity se ordinary cheez ko special bana deti ho.',
      'Tumhari presence conversation ko lively banati hai.',
      'Tum apne favourite snacks ko enjoy karti ho.',
      'Tumhare saath random topics par baat ho sakti hai.',
      'Tum apni baat seedhe andaaz mein keh sakti ho.',
      'Tum kabhi kabhi chhoti baat par bhi hans deti ho.',
      'Tum apni pasand ke rangon ko achi tarah choose karti ho.',
      'Tum apne sapnon ke bare mein sochti ho.',
      'Tum kisi ki effort ko appreciate karti ho.',
      'Tum apni mistakes se seekh sakti ho.',
      'Tumhari thoughtful messages yaad rehti hain.',
      'Tum apne favourite din ko special bana leti ho.',
      'Tumhare ideas mein apna pan hota hai.',
      'Tum apni khushi ko celebrate karna deserve karti ho.',
      'Tumhara perspective naya angle dikhata hai.',
      'Tum apni life mein naye experiences add karti ho.',
      'Tum apne liye achi cheezein choose kar sakti ho.',
      'Tumhari individuality tumhari pehchan hai.',
      'Tum apni baat kehne ka hausla rakhti ho.',
      'Tum apne aas paas achi energy la sakti ho.',
      'Tumhari kindness matter karti hai.',
      'Tumhari mehnat ka result dekhna acha lagta hai.',
      'Tum jaisi ho, apni jagah important ho.',
    ];

    let rFilter = 'all', rSearch = '';
    function renderReasons() {
      const box = document.getElementById('reasons-list');
      let list = reasons100.map((t, i) => ({ t, i }));
      if (rFilter === 'fav') list = list.filter(x => state.favorites.includes(x.i));
      if (rSearch) list = list.filter(x => x.t.toLowerCase().includes(rSearch.toLowerCase()));
      if (!list.length) {
        box.innerHTML = `<div class="soft-card p-6 text-center text-xs text-[#A66E83]">Abhi kuch nahi mila.</div>`;
        return;
      }
      box.innerHTML = list.map(x => {
        const fav = state.favorites.includes(x.i);
        return `
          <div class="soft-card px-4 py-3.5 flex items-center justify-between gap-3">
            <div class="flex items-start gap-2.5">
              <span class="text-[10px] font-bold text-[#E97FA3] mt-0.5">#${x.i + 1}</span>
              <p class="text-sm text-[#7A4458] leading-snug">${escapeHTML(x.t)}</p>
            </div>
            <button onclick="toggleFav(${x.i})" class="shrink-0 w-9 h-9 rounded-full bg-[#FFF5F7] flex items-center justify-center active:scale-90 transition">
              <i class="${fav ? 'fa-solid' : 'fa-regular'} fa-heart ${fav ? 'text-[#E97FA3]' : 'text-[#F8BBD0]'}"></i>
            </button>
          </div>`;
      }).join('');
    }
    function toggleFav(i) {
      if (state.favorites.includes(i)) state.favorites = state.favorites.filter(x => x !== i);
      else { state.favorites.push(i); toast('Favorite mein save ho gaya'); }
      saveState(); renderReasons();
    }
    document.getElementById('filter-all').addEventListener('click', () => {
      rFilter = 'all';
      document.getElementById('filter-all').className = 'flex-1 py-2.5 rounded-xl bg-[#E97FA3] text-white text-xs font-bold';
      document.getElementById('filter-fav').className = 'flex-1 py-2.5 rounded-xl bg-[#FFE4EC] text-[#7A4458] border border-[#F8BBD0] text-xs font-bold';
      renderReasons();
    });
    document.getElementById('filter-fav').addEventListener('click', () => {
      rFilter = 'fav';
      document.getElementById('filter-fav').className = 'flex-1 py-2.5 rounded-xl bg-[#E97FA3] text-white text-xs font-bold';
      document.getElementById('filter-all').className = 'flex-1 py-2.5 rounded-xl bg-[#FFE4EC] text-[#7A4458] border border-[#F8BBD0] text-xs font-bold';
      renderReasons();
    });
    document.getElementById('reason-search').addEventListener('input', e => { rSearch = e.target.value; renderReasons(); });

    // ==================== FLOWER GARDEN CANVAS ====================
    const gCanvas = document.getElementById('garden-canvas');
    const gCtx = gCanvas.getContext('2d');
    const flowers = [];
    function resizeGarden() {
      const r = gCanvas.parentElement.getBoundingClientRect();
      if (!r.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      gCanvas.width = Math.round(r.width * dpr);
      gCanvas.height = Math.round(r.height * dpr);
      gCanvas.style.width = r.width + 'px'; gCanvas.style.height = r.height + 'px';
      gCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gCanvas.dataset.cssWidth = r.width; gCanvas.dataset.cssHeight = r.height;
    }
    function addFlower(x, y) {
      const types = ['rose', 'tulip', 'lavender'];
      flowers.push({
        x, y,
        type: types[Math.floor(Math.random() * types.length)],
        stemH: 0,
        targetH: Math.max(45, Number(gCanvas.dataset.cssHeight || gCanvas.clientHeight) - y),
        bloom: 0,
        phase: Math.random() * Math.PI * 2,
        scale: 0.8 + Math.random() * 0.45
      });
    }
    gCanvas.addEventListener('pointerdown', e => {
      const r = gCanvas.getBoundingClientRect();
      addFlower(e.clientX - r.left, e.clientY - r.top);
    });
    document.getElementById('btn-clear-garden').addEventListener('click', () => { flowers.length = 0; });
    document.getElementById('btn-bouquet').addEventListener('click', () => {
      for (let i = 0; i < 6; i++) {
        addFlower(Number(gCanvas.dataset.cssWidth || gCanvas.clientWidth) * (0.22 + i * 0.11), Number(gCanvas.dataset.cssHeight || gCanvas.clientHeight) * (0.3 + Math.random() * 0.25));
      }
      toast('Baby pink bouquet ready');
    });

    function drawGarden(t) {
      if (gCanvas.width && gCanvas.height) {
        const canvasW = Number(gCanvas.dataset.cssWidth || gCanvas.clientWidth);
        const canvasH = Number(gCanvas.dataset.cssHeight || gCanvas.clientHeight);
        gCtx.clearRect(0, 0, canvasW, canvasH);
        flowers.forEach(f => {
          if (f.stemH < f.targetH) f.stemH += 4;
          if (f.stemH > f.targetH * 0.6 && f.bloom < 1) f.bloom += 0.035;
          const sway = Math.sin(t * 0.0018 + f.phase) * 6;
          const tx = f.x + sway * (f.stemH / Math.max(1, f.targetH));
          const ty = canvasH - f.stemH;

          gCtx.beginPath();
          gCtx.strokeStyle = 'rgba(122, 179, 138, 0.85)';
          gCtx.lineWidth = 2.5;
          gCtx.moveTo(f.x, canvasH);
          gCtx.quadraticCurveTo(f.x + sway * 0.3, canvasH - f.stemH * 0.5, tx, ty);
          gCtx.stroke();

          if (f.bloom > 0.08) {
            gCtx.save();
            gCtx.translate(tx, ty);
            gCtx.scale(f.bloom * f.scale, f.bloom * f.scale);
            if (f.type === 'rose') {
              ['#FFD1DF', '#F8BBD0', '#E97FA3'].forEach((col, layer) => {
                gCtx.fillStyle = col;
                const rad = 18 - layer * 5;
                for (let p = 0; p < 6; p++) {
                  gCtx.rotate(Math.PI / 3 + layer * 0.3);
                  gCtx.beginPath();
                  gCtx.ellipse(rad * 0.55, 0, rad * 0.6, rad * 0.42, 0, 0, Math.PI * 2);
                  gCtx.fill();
                }
              });
            } else if (f.type === 'tulip') {
              gCtx.fillStyle = '#E97FA3';
              gCtx.beginPath(); gCtx.ellipse(-5, 0, 7, 13, -0.25, 0, Math.PI * 2); gCtx.fill();
              gCtx.beginPath(); gCtx.ellipse(5, 0, 7, 13, 0.25, 0, Math.PI * 2); gCtx.fill();
              gCtx.fillStyle = '#FFD1DF';
              gCtx.beginPath(); gCtx.ellipse(0, -2, 7, 14, 0, 0, Math.PI * 2); gCtx.fill();
            } else {
              gCtx.fillStyle = '#D8B4E2';
              for (let k = 0; k < 5; k++) {
                gCtx.beginPath(); gCtx.ellipse(k % 2 ? -4 : 4, -k * 6, 4.5, 3.2, 0, 0, Math.PI * 2); gCtx.fill();
              }
            }
            gCtx.restore();
          }
        });
      }
      if (!document.hidden && !document.getElementById('tab-garden').classList.contains('hidden')) {
        requestAnimationFrame(drawGarden);
      }
    }

    // ==================== SLIDE-UP SHEETS (MORE TAB) ====================
    const sheetRoot = document.getElementById('sheet-root');
    const sheetTitle = document.getElementById('sheet-title');
    const sheetContent = document.getElementById('sheet-content');
    let sheetRaf = null;

    function closeSheet() {
      sheetRoot.classList.add('hidden');
      if (sheetRaf) { cancelAnimationFrame(sheetRaf); sheetRaf = null; }
    }
    document.getElementById('sheet-close').addEventListener('click', closeSheet);
    sheetRoot.addEventListener('click', e => { if (e.target === sheetRoot) closeSheet(); });

    function openSheet(type) {
      if (sheetRaf) { cancelAnimationFrame(sheetRaf); sheetRaf = null; }
      sheetRoot.classList.remove('hidden');

      if (type === 'mood') {
        sheetTitle.textContent = 'Mood Garden';
        const moods = [
          {e:'😊',n:'Happy'},{e:'🌸',n:'Calm'},{e:'🥰',n:'Loved'},{e:'😴',n:'Tired'},
          {e:'😟',n:'Worried'},{e:'😢',n:'Sad'},{e:'😤',n:'Frustrated'},{e:'✨',n:'Hopeful'}
        ];
        const today = localDateKey();
        const todayMood = state.moods.find(m => m.date === today);
        sheetContent.innerHTML = `
          <div class="pink-card p-4 mb-4 text-center"><p class="text-xs text-[#A66E83]">Aaj tum kaisa mehsoos kar rahi ho?</p><div class="grid grid-cols-4 gap-2 mt-3">${moods.map(m=>`<button class="mood-choice soft-card p-2" data-mood="${m.n}"><span class="text-2xl block">${m.e}</span><span class="text-[10px] font-bold">${m.n}</span></button>`).join('')}</div></div>
          <p class="text-xs font-bold text-[#7A4458] mb-2">Recent mood history</p>
          <div id="mood-history" class="space-y-2"></div>
          <p class="text-[10px] text-[#A66E83] mt-3">Mood entries isi device par save hoti hain.</p>`;
        const drawMoods = () => {
          const el = document.getElementById('mood-history');
          const recent = [...state.moods].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10);
          el.innerHTML = recent.length ? recent.map(m=>`<div class="soft-card p-3 flex items-center justify-between"><span class="text-sm font-bold">${escapeHTML(m.emoji)} ${escapeHTML(m.name)}</span><span class="text-[10px] text-[#A66E83]">${escapeHTML(m.date)}</span></div>`).join('') : '<p class="text-xs text-[#A66E83]">Abhi mood history nahi hai.</p>';
        };
        sheetContent.querySelectorAll('.mood-choice').forEach(btn=>btn.addEventListener('click',()=>{
          const mood=moods.find(m=>m.n===btn.dataset.mood); const entry={date:today,name:mood.n,emoji:mood.e};
          const idx=state.moods.findIndex(m=>m.date===today); if(idx>=0) state.moods[idx]=entry; else state.moods.push(entry);
          saveState(); document.getElementById('home-mood').textContent=`${mood.e} ${mood.n}`; toast('Aaj ka mood save ho gaya'); drawMoods();
        }));
        if (todayMood) document.getElementById('home-mood').textContent=`${todayMood.emoji} ${todayMood.name}`;
        drawMoods();
      }

      if (type === 'settings') {
        sheetTitle.textContent = 'Settings & Backup';
        const theme = localStorage.getItem('shifa_theme') || 'pink';
        sheetContent.innerHTML = `
          <div class="soft-card p-4 space-y-3 mb-3">
            <div><p class="text-sm font-bold text-[#7A4458]">Dream World theme</p><p class="text-[10px] text-[#A66E83]">Apni favourite look choose karo.</p></div>
            <div class="grid grid-cols-2 gap-2"><button data-theme-choice="pink" class="theme-choice p-3 rounded-xl">🌸 Pink Dream</button><button data-theme-choice="lavender" class="theme-choice p-3 rounded-xl">💜 Lavender</button><button data-theme-choice="night" class="theme-choice p-3 rounded-xl">🌙 Midnight</button><button data-theme-choice="peach" class="theme-choice p-3 rounded-xl">🍑 Peach Glow</button></div>
          </div>
          <div class="soft-card p-4 space-y-3 mb-3"><p class="text-sm font-bold text-[#7A4458]">Ambient sound</p><label class="block text-xs text-[#A66E83]">Volume <input id="music-volume" type="range" min="0" max="100" value="${Math.round(musicVolume*100)}" class="w-full mt-2"></label><p class="text-[10px] text-[#A66E83]">Browser mein generated soft chimes hain, song streaming nahi.</p></div>
          <div class="soft-card p-4 space-y-2"><p class="text-sm font-bold text-[#7A4458]">Your memories backup</p><p class="text-[10px] text-[#A66E83]">Backup file mein diary aur photos ho sakti hain. Is file ko private rakhein.</p><button id="backup-export" class="w-full py-3 rounded-xl bg-[#E97FA3] text-white text-xs font-bold">Download Backup</button><label class="block text-xs font-bold text-[#7A4458]">Restore backup<input id="backup-import" type="file" accept="application/json,.json" class="block w-full mt-2 text-xs"></label></div>`;
        sheetContent.querySelectorAll('[data-theme-choice]').forEach(btn=>btn.addEventListener('click',()=>setTheme(btn.dataset.themeChoice)));
        document.getElementById('music-volume').addEventListener('input',e=>{musicVolume=Number(e.target.value)/100;localStorage.setItem('shifa_music_volume',e.target.value);});
        document.getElementById('backup-export').addEventListener('click',exportBackup);
        document.getElementById('backup-import').addEventListener('change',importBackup);
      }

      if (type === 'openWhen') {
        sheetTitle.textContent = 'Open When...';
        const items = [
          { t: 'You miss me', m: 'Seedha message ya call karo, sharma kyun rahi ho?' },
          { t: 'You feel low', m: 'Paani piyo, thoda aaram karo. Sab theek ho jayega, main hoon.' },
          { t: "You can't sleep", m: 'Phone side par rakho aur aaram se so jao. Kal baat karte hain.' },
          { t: 'You need a smile', m: 'Woh moment yaad karo jab gussa kartay kartay khud hi hans deti ho.' }
        ];
        sheetContent.innerHTML = `<div class="space-y-3">${items.map(x => `
          <div class="pink-card p-4 space-y-1">
            <div class="text-xs font-bold text-[#E97FA3]">Open when ${x.t}</div>
            <p class="text-sm text-[#7A4458]">${x.m}</p>
          </div>`).join('')}</div>`;
      }

      if (type === 'aquarium') {
        sheetTitle.textContent = 'Blush Aquarium';
        sheetContent.innerHTML = `
          <div class="rounded-2xl overflow-hidden border border-[#F8BBD0] bg-gradient-to-b from-[#FCE7EF] to-[#E8B8CB]">
            <canvas id="aq-canvas" class="w-full h-[340px] block touch-none"></canvas>
          </div>
          <p class="text-[11px] text-center text-[#A66E83] mt-2">Paani par ungli ghumao, fish peeche aayengi.</p>`;
        const c = document.getElementById('aq-canvas');
        const ctx = c.getContext('2d');
        c.width = c.parentElement.clientWidth || 360; c.height = 340;
        const ptr = { x: c.width / 2, y: 170 };
        c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; });
        const fish = Array.from({ length: 6 }, (_, i) => ({
          x: Math.random() * c.width, y: 60 + Math.random() * 220,
          vx: (i % 2 ? 1 : -1) * (0.7 + Math.random() * 0.7),
          col: ['#E97FA3', '#F8BBD0', '#FFFFFF', '#FFD1DF'][i % 4], sz: 11 + Math.random() * 5
        }));
        const bub = Array.from({ length: 14 }, () => ({ x: Math.random() * c.width, y: Math.random() * 340, r: 2 + Math.random() * 3.5 }));
        function loopAq(t) {
          ctx.clearRect(0, 0, c.width, c.height);
          // Subtle caustics
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath(); ctx.ellipse(c.width * 0.5 + Math.sin(t * 0.001) * 40, 0, 120, 180, 0, 0, Math.PI * 2); ctx.fill();
          bub.forEach(b => {
            b.y -= 0.7; if (b.y < -8) { b.y = 348; b.x = Math.random() * c.width; }
            ctx.beginPath(); ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
          });
          fish.forEach(f => {
            f.x += f.vx + (ptr.x - f.x) * 0.003;
            f.y += Math.sin(t * 0.002 + f.sz) * 0.4 + (ptr.y - f.y) * 0.003;
            if (f.x < -25) f.x = c.width + 20; if (f.x > c.width + 25) f.x = -20;
            ctx.save(); ctx.translate(f.x, f.y); if (f.vx < 0) ctx.scale(-1, 1);
            ctx.fillStyle = f.col;
            ctx.beginPath(); ctx.ellipse(0, 0, f.sz, f.sz * 0.55, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.moveTo(-f.sz, 0); ctx.lineTo(-f.sz * 1.5, -f.sz * 0.5); ctx.lineTo(-f.sz * 1.5, f.sz * 0.5); ctx.fill();
            ctx.restore();
          });
          sheetRaf = requestAnimationFrame(loopAq);
        }
        sheetRaf = requestAnimationFrame(loopAq);
      }

      if (type === 'universe') {
        sheetTitle.textContent = 'Constellation';
        sheetContent.innerHTML = `
          <div class="relative rounded-2xl overflow-hidden bg-gradient-to-b from-[#3B1D28] to-[#6E354A] border border-[#F8BBD0]">
            <canvas id="st-canvas" class="w-full h-[320px] block"></canvas>
            <div id="st-msg" class="hidden absolute bottom-3 left-3 right-3 bg-white/95 text-[#7A4458] p-3 rounded-xl text-xs font-bold shadow"></div>
          </div>
          <p class="text-[11px] text-center text-[#A66E83] mt-2">Chamakte sitaron (M) par tap karo.</p>`;
        const c = document.getElementById('st-canvas');
        const ctx = c.getContext('2d');
        c.width = c.parentElement.clientWidth || 360; c.height = 320;
        const bg = Array.from({ length: 65 }, () => ({ x: Math.random() * c.width, y: Math.random() * 320, r: 0.7 + Math.random() * 1.2 }));
        const pts = [
          { x: 0.22, y: 0.74, m: 'Tumhare saath sukoon milta hai, Mootiii.' },
          { x: 0.28, y: 0.28, m: 'Tumhari har dua qabool ho.' },
          { x: 0.50, y: 0.54, m: 'Itna khul kar sirf tumse baat hoti hai.' },
          { x: 0.72, y: 0.28, m: 'Aasman dekh kar tum yaad aati ho.' },
          { x: 0.78, y: 0.74, m: 'Bas aise hi saath rehna.' }
        ];
        c.addEventListener('pointerdown', e => {
          const r = c.getBoundingClientRect();
          const cx = e.clientX - r.left, cy = e.clientY - r.top;
          const hit = pts.find(p => Math.hypot(p.x * c.width - cx, p.y * c.height - cy) < 28);
          if (hit) {
            const box = document.getElementById('st-msg');
            box.textContent = hit.m; box.classList.remove('hidden');
          }
        });
        function loopSt(t) {
          ctx.clearRect(0, 0, c.width, c.height);
          bg.forEach((s, i) => {
            ctx.fillStyle = `rgba(255,240,245,${0.35 + Math.sin(t * 0.002 + i) * 0.3})`;
            ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
          });
          ctx.strokeStyle = 'rgba(248,187,208,0.6)'; ctx.lineWidth = 2;
          ctx.beginPath();
          pts.forEach((p, i) => i ? ctx.lineTo(p.x * c.width, p.y * c.height) : ctx.moveTo(p.x * c.width, p.y * c.height));
          ctx.stroke();
          pts.forEach((p, i) => {
            ctx.fillStyle = '#FFF5F7'; ctx.shadowBlur = 12; ctx.shadowColor = '#F8BBD0';
            ctx.beginPath(); ctx.arc(p.x * c.width, p.y * c.height, 6 + Math.sin(t * 0.004 + i) * 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
          });
          sheetRaf = requestAnimationFrame(loopSt);
        }
        sheetRaf = requestAnimationFrame(loopSt);
      }

      if (type === 'gallery') {
        sheetTitle.textContent = 'Polaroid Gallery';
        sheetContent.innerHTML = `
          <form id="pol-form" class="pink-card p-3.5 space-y-2.5 mb-4">
            <input id="pol-file" type="file" accept="image/*" class="w-full text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#E97FA3] file:text-white file:font-bold" />
            <input id="pol-cap" type="text" placeholder="Caption likho..." class="w-full px-3 py-2 rounded-xl bg-white border border-[#F8BBD0] text-xs" />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-[#E97FA3] text-white text-xs font-bold">Add Photo</button>
          </form>
          <div id="pol-list" class="grid grid-cols-2 gap-3"></div>`;
        const drawPol = () => {
          document.getElementById('pol-list').innerHTML = state.polaroids.map((p, i) => `
            <div class="polaroid relative">
              <img src="${escapeHTML(p.img)}" alt="${escapeHTML(p.caption)}" loading="lazy" class="w-full h-28 object-cover rounded-sm" />
              <div class="font-hand text-lg text-center mt-1 leading-tight">${escapeHTML(p.caption)}</div>
              <button onclick="state.polaroids.splice(${i},1);saveState();openSheet('gallery');" class="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-white/90 text-[#E97FA3] text-[10px]"><i class="fa-solid fa-trash"></i></button>
            </div>`).join('');
        };
        drawPol();
        document.getElementById('pol-form').addEventListener('submit', e => {
          e.preventDefault();
          const f = document.getElementById('pol-file').files[0];
          const c = document.getElementById('pol-cap').value.trim() || 'Pyari yaad';
          if (!f) return toast('Photo select karo');
          if (!f.type.startsWith('image/')) return toast('Sirf image file select karo');
          if (f.size > 8 * 1024 * 1024) return toast('Photo 8MB se chhoti honi chahiye');
          const r = new FileReader();
          r.onload = ev => {
            const img = new Image();
            img.onload = () => {
              const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
              const canvas = document.createElement('canvas'); canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
              canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
              const compressed = canvas.toDataURL('image/webp', 0.78);
              state.polaroids.unshift({ img: compressed, caption: c });
              saveState(); drawPol(); toast('Photo add ho gayi');
            };
            img.onerror = () => toast('Image read nahi ho saki'); img.src = ev.target.result;
          };
          r.readAsDataURL(f);
        });
      }

      if (type === 'wall') {
        sheetTitle.textContent = 'Memory Wall';
        sheetContent.innerHTML = `
          <form id="st-form" class="flex gap-2 mb-4">
            <input id="st-in" type="text" placeholder="Chhota note pin karo..." class="flex-1 px-3 py-2.5 rounded-xl bg-white border border-[#F8BBD0] text-xs" />
            <button type="submit" class="px-4 rounded-xl bg-[#E97FA3] text-white text-xs font-bold">Pin</button>
          </form>
          <div id="st-grid" class="grid grid-cols-2 gap-2.5"></div>`;
        const drawSt = () => {
          document.getElementById('st-grid').innerHTML = state.stickies.map((s, i) => `
            <div class="pink-card p-3 font-hand text-xl leading-snug relative">
              ${escapeHTML(s)}
              <button onclick="state.stickies.splice(${i},1);saveState();drawSt();" class="block mt-2 text-[10px] font-sans font-bold text-[#A66E83]">Remove</button>
            </div>`).join('');
        };
        window.drawSt = drawSt;
        drawSt();
        document.getElementById('st-form').addEventListener('submit', e => {
          e.preventDefault();
          const v = document.getElementById('st-in').value.trim();
          if (!v) return;
          if (v.length > 180) return toast('Note 180 characters se chhota rakho');
          state.stickies.unshift(v); saveState(); e.target.reset(); drawSt();
        });
      }

      if (type === 'diary') {
        sheetTitle.textContent = 'Private Diary';
        sheetContent.innerHTML = `
          <form id="dy-form" class="pink-card p-3.5 space-y-2.5 mb-4">
            <input id="dy-title" type="text" placeholder="Title..." class="w-full px-3 py-2 rounded-xl bg-white border border-[#F8BBD0] text-xs font-bold" />
            <textarea id="dy-body" rows="3" placeholder="Aaj kya hua..." class="w-full px-3 py-2 rounded-xl bg-white border border-[#F8BBD0] text-xs"></textarea>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-[#E97FA3] text-white text-xs font-bold">Save Entry</button>
          </form>
          <p class="text-[11px] text-[#A66E83] mb-3">Note: entries isi browser/device ke local storage mein hain; encrypted nahi hain. Shared device par sensitive information na likhein.</p>
          <div id="dy-list" class="space-y-2.5"></div>`;
        const drawDy = () => {
          document.getElementById('dy-list').innerHTML = state.diary.map((d, i) => `
            <div class="soft-card p-3.5 space-y-1">
              <div class="flex justify-between items-center">
                <span class="text-xs font-bold text-[#7A4458]">${escapeHTML(d.title)}</span>
                <button onclick="state.diary.splice(${i},1);saveState();openSheet('diary');" class="text-[10px] font-bold text-[#E97FA3]">Delete</button>
              </div>
              <div class="text-[10px] text-[#A66E83]">${escapeHTML(d.date)}</div>
              <p class="text-xs text-[#7A4458] whitespace-pre-line">${escapeHTML(d.body)}</p>
            </div>`).join('');
        };
        drawDy();
        document.getElementById('dy-form').addEventListener('submit', e => {
          e.preventDefault();
          const t = document.getElementById('dy-title').value.trim() || 'Note';
          const b = document.getElementById('dy-body').value.trim();
          if (!b) return toast('Diary note likho');
          if (t.length > 60 || b.length > 3000) return toast('Title 60 aur note 3000 characters tak rakho');
          state.diary.unshift({ title: t, body: b, date: new Date().toLocaleDateString() });
          saveState(); e.target.reset(); drawDy(); toast('Diary saved');
        });
      }

      if (type === 'quiz') {
        sheetTitle.textContent = 'Cute Quiz';
        const qs = [
          { q: 'Mera favorite nickname tumhare liye?', o: ['Shifa ji', 'Mootiii', 'Madam'], a: 1 },
          { q: 'Mood off ho to kya karna chahiye?', o: ['Chup rehna', 'Mujhe msg karna', 'Phone off'], a: 1 },
          { q: 'Ye app kis color theme mein hai?', o: ['Blue', 'Baby Pink', 'Green'], a: 1 }
        ];
        let qi = 0, sc = 0;
        const drawQ = () => {
          if (qi >= qs.length) {
            if (sc > state.bestQuiz) { state.bestQuiz = sc; saveState(); }
            sheetContent.innerHTML = `<div class="text-center py-6 space-y-3">
              <div class="text-4xl">🎀</div>
              <h4 class="font-serif-soft text-3xl font-bold text-[#7A4458]">${sc}/${qs.length} Sahi!</h4>
              <p class="text-xs text-[#A66E83]">Best Score: ${state.bestQuiz}/${qs.length}</p>
              <button onclick="openSheet('quiz')" class="px-5 py-2.5 rounded-full bg-[#E97FA3] text-white text-xs font-bold">Phir Se Khelo</button>
            </div>`;
            return;
          }
          const c = qs[qi];
          sheetContent.innerHTML = `<div class="space-y-3">
            <div class="text-[11px] font-bold text-[#E97FA3]">Sawaal ${qi + 1}/${qs.length}</div>
            <h4 class="text-base font-bold text-[#7A4458]">${c.q}</h4>
            ${c.o.map((opt, idx) => `<button data-opt="${idx}" class="q-opt w-full py-3 px-4 rounded-xl bg-white border border-[#F8BBD0] text-left text-sm font-bold text-[#7A4458] active:bg-[#FFE4EC]">${opt}</button>`).join('')}
          </div>`;
          sheetContent.querySelectorAll('.q-opt').forEach(b => b.addEventListener('click', () => {
            if (Number(b.dataset.opt) === c.a) { sc++; state.hearts += 10; saveState(); toast('Sahi! +10 Hearts'); }
            else toast('Koi nahi, agla try karo');
            qi++; drawQ();
          }));
        };
        drawQ();
      }

      if (type === 'shop') {
        sheetTitle.textContent = 'Gift Box & Shop';
        const items = [
          { id: 'bouquet', n: 'Pink Bouquet', e: '💐', c: 15 },
          { id: 'choc', n: 'Chocolates', e: '🍫', c: 10 },
          { id: 'teddy', n: 'Cute Teddy', e: '🧸', c: 20 },
          { id: 'chai', n: 'Garam Chai', e: '☕', c: 10 }
        ];
        sheetContent.innerHTML = `
          <div class="pink-card p-5 text-center mb-4">
            <div id="gbox" class="relative w-24 h-24 mx-auto gift-shake cursor-pointer">
              <div class="gift-lid absolute top-2 left-0 right-0 h-7 bg-[#E97FA3] rounded-lg z-10 flex items-center justify-center"><span class="absolute -top-4 text-2xl">🎀</span></div>
              <div class="absolute bottom-0 left-2 right-2 h-16 bg-[#D46A90] rounded-lg"></div>
            </div>
            <p id="gmsg" class="text-xs font-bold text-[#7A4458] mt-3">Tap box to open (+10 Hearts)</p>
          </div>
          <div class="grid grid-cols-2 gap-3" id="shop-items"></div>`;
        document.getElementById('gbox').addEventListener('click', function () {
          if (this.classList.contains('gift-opened')) return;
          this.classList.remove('gift-shake'); this.classList.add('gift-opened');
          document.getElementById('gmsg').textContent = 'Sabse pyara gift tum ho, Mootiii!';
          state.hearts += 10; saveState(); toast('+10 Hearts');
        });
        const drawShop = () => {
          document.getElementById('shop-items').innerHTML = items.map(it => {
            const own = state.ownedGifts.includes(it.id);
            return `<div class="soft-card p-3.5 text-center space-y-2">
              <div class="text-3xl">${it.e}</div>
              <div class="text-xs font-bold">${it.n}</div>
              ${own
                ? `<span class="inline-block px-3 py-1 rounded-full bg-[#FFE4EC] text-[#E97FA3] text-[10px] font-bold">Owned</span>`
                : `<button onclick="buyGift('${it.id}',${it.c})" class="w-full py-1.5 rounded-xl bg-[#E97FA3] text-white text-[11px] font-bold">${it.c} Hearts</button>`}
            </div>`;
          }).join('');
        };
        window.buyGift = (id, cost) => {
          if (state.hearts < cost) return toast('Thode Hearts aur jeeto pehle');
          state.hearts -= cost; state.ownedGifts.push(id); saveState(); drawShop(); toast('Gift mil gaya');
        };
        drawShop();
      }

      if (type === 'timeline') {
        sheetTitle.textContent = 'Timeline & Days';
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
        const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        let cal = '';
        for (let i = 0; i < first; i++) cal += '<div></div>';
        for (let d = 1; d <= days; d++) {
          const isT = d === now.getDate();
          const isS = d === 14;
          cal += `<div class="py-1.5 rounded-lg text-xs font-bold ${isT ? 'bg-[#E97FA3] text-white' : isS ? 'bg-[#FFD1DF] text-[#7A4458]' : 'bg-white/70'}">${d}</div>`;
        }
        sheetContent.innerHTML = `
          <div class="border-l-2 border-[#F8BBD0] pl-4 space-y-4 mb-5">
            <div><div class="text-[10px] font-bold text-[#E97FA3]">Shuruwat</div><div class="text-sm font-bold">Pehli Baat</div><p class="text-xs text-[#A66E83]">Itni aam si baat kab aadat ban gayi pata nahi chala.</p></div>
            <div><div class="text-[10px] font-bold text-[#E97FA3]">Nickname</div><div class="text-sm font-bold">"Mootiii"</div><p class="text-xs text-[#A66E83]">Tang karne ke liye rakha tha, ab sabse pyara lagta hai.</p></div>
            <div><div class="text-[10px] font-bold text-[#E97FA3]">Aaj</div><div class="text-sm font-bold">Pvt App</div><p class="text-xs text-[#A66E83]">Bas tumhare liye ek soft si baby pink jagah.</p></div>
          </div>
          <div class="pink-card p-3.5">
            <div class="text-xs font-bold text-center mb-2">${now.toLocaleString('default', { month: 'long', year: 'numeric' })}</div>
            <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#A66E83] mb-1"><div>S</div><div>M</div><div>T</div><div>W</div><div>T</div><div>F</div><div>S</div></div>
            <div class="grid grid-cols-7 gap-1 text-center">${cal}</div>
          </div>`;
      }
    }

    // ==================== THEMES, BACKUP & INSTALL ====================
    function setTheme(name, silent=false) {
      const valid=['pink','lavender','night','peach','aurora']; if(!valid.includes(name)) name='pink';
      document.documentElement.dataset.theme=name; localStorage.setItem('shifa_theme',name);
      const themeColors={pink:'#f7a8c4',lavender:'#cbb7f2',night:'#302039',peach:'#f2bda4',aurora:'#10101C'};
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',themeColors[name]);
      if(!silent) toast('Theme update ho gayi');
    }
    function exportBackup() {
      const payload={app:'Shifa Dream World',version:2,exportedAt:new Date().toISOString(),state,
        startDate:localStorage.getItem(START_DATE_KEY),dailyReward:localStorage.getItem(DAILY_REWARD_KEY),dailyNote:localStorage.getItem(DAILY_REWARD_KEY+'_note'),theme:localStorage.getItem('shifa_theme')||'pink',musicVolume:localStorage.getItem('shifa_music_volume')||'35'};
      const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}); const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='shifa-dream-world-backup.json';a.click();URL.revokeObjectURL(url);toast('Backup download ho gaya');
    }
    function importBackup(e) {
      const file=e.target.files?.[0]; if(!file) return;
      if(file.size>15*1024*1024){toast('Backup file bohot bari hai');return;}
      const reader=new FileReader(); reader.onload=()=>{
        try { const data=JSON.parse(reader.result); if(data.app!=='Shifa Dream World'||!data.state||typeof data.state!=='object') throw new Error('Invalid');
          const incoming=data.state;
          state={...defaultState,...incoming,
            favorites:Array.isArray(incoming.favorites)?incoming.favorites.filter(Number.isInteger):[],
            ownedGifts:Array.isArray(incoming.ownedGifts)?incoming.ownedGifts:[],
            polaroids:Array.isArray(incoming.polaroids)?incoming.polaroids:[],
            stickies:Array.isArray(incoming.stickies)?incoming.stickies:[],
            diary:Array.isArray(incoming.diary)?incoming.diary:[],moods:Array.isArray(incoming.moods)?incoming.moods:[]};
          saveState(); if(data.startDate) { localStorage.setItem(START_DATE_KEY,data.startDate); startDate=new Date(data.startDate+'T00:00:00'); startDateInput.value=data.startDate; updateCounter(); }
          if(data.theme) setTheme(data.theme,true); if(data.musicVolume) { localStorage.setItem('shifa_music_volume',String(data.musicVolume)); musicVolume=Number(data.musicVolume)/100; }
          if(data.dailyReward) localStorage.setItem(DAILY_REWARD_KEY,data.dailyReward); if(data.dailyNote) localStorage.setItem(DAILY_REWARD_KEY+'_note',data.dailyNote);
          syncStats(); syncDailyReward(); toast('Backup restore ho gaya'); closeSheet();
        } catch(err){toast('Backup file valid nahi hai');}
      }; reader.readAsText(file);
    }
    let installPrompt=null;
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;document.getElementById('btn-install-app')?.classList.remove('hidden');});
    document.getElementById('btn-install-app')?.addEventListener('click',async()=>{if(!installPrompt){toast('Browser menu se Add to Home Screen choose karein');return;}installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;});
    if('serviceWorker' in navigator && location.protocol!=='file:') window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
    setTheme('aurora',true);

    // ==================== INIT ====================
    window.onload = () => {
      syncStats();
      renderReasons();
      resizeGarden();
      syncDailyReward();
      const todaysMood=state.moods.find(m=>m.date===localDateKey());
      if(todaysMood) document.getElementById("home-mood").textContent=`${todaysMood.emoji} ${todaysMood.name}`;
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !document.getElementById('tab-garden').classList.contains('hidden')) requestAnimationFrame(drawGarden);
    });
