
(() => {
  
  const input = document.getElementById('khayaalInput');
  const voiceBtn = document.getElementById('voiceBtn');
  const manifestBtn = document.getElementById('manifestBtn');
  const clearBtn = document.getElementById('clearBtn');
  const poem = document.getElementById('poem');
  const voiceAuto = document.getElementById('voiceAuto');
  const saveAuto = document.getElementById('saveAuto');

 
  const resonanceCanvas = document.getElementById('resonanceCanvas');

 
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  
  let audioCtx, analyser, oscillator, gainNode;
  
  let spotifyMediaNodes = { source: null, gain: null, audioEl: null };
  let resonAnimationId;
  let musicOscillators = [];
  let musicActive = false;
  const musicToggleBtn = document.getElementById('musicToggleBtn');

  
  const moods = {
    happy: {colorClass:'theme-happy', color:'#ffd166', freq:520, desc:"Hope hums in bright light."},
    sad: {colorClass:'theme-sad', color:'#6bb0ff', freq:220, desc:"A slow tide of memory."},
    calm: {colorClass:'theme-calm', color:'#7ee7ff', freq:330, desc:"Deep, silent seas of thought."},
    angry: {colorClass:'theme-angry', color:'#ff6b6b', freq:120, desc:"A sharp pulse of fire."},
    strange: {colorClass:'theme-default', color:'#7ee7ff', freq:400, desc:"An unknown ripple."}
  };

  const keywordMap = {
    happy: ['happy','joy','love','bliss','excited','hope','delight','smile'],
    sad: ['sad','lonely','lost','tear','melancholy','sorry','grief','hurt'],
    calm: ['calm','peace','relax','quiet','serene','sleep','dream','meditate'],
    angry: ['angry','rage','mad','hate','furious','annoyed','frustrate']
  };

  function detectMood(text){
    const t = (text||'').toLowerCase();
    for(const [m,arr] of Object.entries(keywordMap)){
      for(const k of arr){
        if(t.includes(k)) return m;
      }
    }
    if(t.includes('!')) return 'angry';
    if(t.includes('?')) return 'strange';
    return 'calm';
  }

  function generateLine(mood, text){
    const base = moods[mood] ? moods[mood].desc : moods['strange'].desc;
    return `"${text}" — ${base}`;
  }

  function initAudio(){
    if(audioCtx) return;
    audioCtx = new AudioContext();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    gainNode = audioCtx.createGain();
    gainNode.gain.value = 0.001;
    analyser.connect(audioCtx.destination);
    gainNode.connect(analyser);
  }

  function playTone(freq){
    if(!audioCtx) initAudio();
    if(oscillator) try{ oscillator.stop(); }catch(e){}
    oscillator = audioCtx.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = freq;
    oscillator.connect(gainNode);
    oscillator.start();
    gainNode.gain.cancelScheduledValues(audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.03, audioCtx.currentTime + 0.6);
    setTimeout(() => {
      if(!gainNode) return;
      gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.8);
      try{ oscillator.stop(audioCtx.currentTime + 0.9); } catch(e){}
    }, 2400);
  }

  function startMusicLoop(moodKey){
    if(!audioCtx) initAudio();
    musicActive = true;
    if(musicToggleBtn) musicToggleBtn.innerText = '⏹️ Stop Music';
    
    const musicNotes = {
      happy: [523.25, 659.25, 784.00, 659.25, 523.25, 659.25], // C, E, G (major)
      sad: [329.63, 293.66, 246.94, 293.66, 329.63, 246.94], // E, D, B (minor)
      calm: [261.63, 329.63, 392.00, 329.63, 261.63, 329.63], // C, E, G (slow)
      angry: [440.00, 587.33, 440.00, 587.33, 440.00, 523.25] // A, D (intense)
    };
    const notes = musicNotes[moodKey] || musicNotes.calm;
    const noteDuration = 800; // ms per note
    let noteIdx = 0;

    function playNextNote(){
      if(!musicActive) return;
      const freq = notes[noteIdx % notes.length];
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + (noteDuration / 1000) * 0.9);
      
      osc.connect(gain);
      gain.connect(analyser);
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + noteDuration / 1000);
      
      musicOscillators.push(osc);
      noteIdx++;
      
      setTimeout(playNextNote, noteDuration);
    }
    playNextNote();
  }

  function stopMusicLoop(){
    musicActive = false;
    if(musicToggleBtn) musicToggleBtn.innerText = '🎵 Play Music';
    musicOscillators.forEach(osc => {
      try { osc.stop(); } catch(e){}
    });
    musicOscillators = [];
  }

  const SPOTIFY_CLIENT_ID = '3987d4782b5d41d89867570b02ae2fc5'; // your Spotify Client ID
  const SPOTIFY_REDIRECT_URI = 'https://cheyenne-nongarrulous-geoffrey.ngrok-free.dev'; // Ensure this matches your Spotify app settings
  let spotifyToken = localStorage.getItem('sp_token') || null;
  let spotifyCurrentAudio = null;

  function base64UrlEncode(buffer) {
    return btoa(String.fromCharCode(...new Uint8Array(buffer)))
      .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }

  async function sha256(str) {
    const buf = new TextEncoder().encode(str);
    return await crypto.subtle.digest('SHA-256', buf);
  }

  function randomString(len=128){
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return [...arr].map(n => ('0' + (n % 36).toString(36)).slice(-1)).join('');
  }

  async function startSpotifyAuth() {
    const verifier = randomString(128);
    const challengeBuf = await sha256(verifier);
    const code_challenge = base64UrlEncode(challengeBuf);
    localStorage.setItem('sp_code_verifier', verifier);
    const params = new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      response_type: 'code',
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge
    });
    window.location = 'https://accounts.spotify.com/authorize?' + params.toString();
  }

  async function finishSpotifyAuth(){
    const qs = new URLSearchParams(location.search);
    const code = qs.get('code');
    if(!code) return null;
    const verifier = localStorage.getItem('sp_code_verifier');
    if(!verifier) return null;
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
      client_id: SPOTIFY_CLIENT_ID,
      code_verifier: verifier
    });
    try{
      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      });
      const data = await res.json();
      if(data.access_token){
        localStorage.setItem('sp_token', data.access_token);
        spotifyToken = data.access_token;
        
        window.history.replaceState({}, document.title, window.location.pathname);
        return data;
      }
    }catch(e){ console.error('Spotify token exchange error:', e); }
    return null;
  }

  async function searchAndPlaySpotify(songName){
    if(!spotifyToken){
      alert('Please connect to Spotify first.');
      return;
    }
    try{
      const q = encodeURIComponent(songName);
      const url = `https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`;
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + spotifyToken }});
      const j = await r.json();
      const track = j?.tracks?.items?.[0];
      if(!track){
        console.warn('No track found for:', songName);
        return;
      }
      if(track.preview_url){
       
        try {
          if(spotifyCurrentAudio){ spotifyCurrentAudio.pause(); }
          if(spotifyMediaNodes.source) { try { spotifyMediaNodes.source.disconnect(); } catch(e){} }
          if(spotifyMediaNodes.gain) { try { spotifyMediaNodes.gain.disconnect(); } catch(e){} }
        } catch(e) { console.warn('cleanup previous spotify nodes failed', e); }
        spotifyMediaNodes = { source: null, gain: null, audioEl: null };

        spotifyCurrentAudio = new Audio(track.preview_url);
        spotifyCurrentAudio.crossOrigin = 'anonymous';
        spotifyCurrentAudio.loop = false;
        try { if(!audioCtx) initAudio(); if(audioCtx.state === 'suspended') await audioCtx.resume(); } catch(e){}

        try {
          if (audioCtx && typeof audioCtx.createMediaElementSource === 'function') {
            const src = audioCtx.createMediaElementSource(spotifyCurrentAudio);
            const mg = audioCtx.createGain(); mg.gain.value = 0.9;
            try { src.connect(mg); mg.connect(analyser); } catch(e){ console.warn('connect media nodes failed', e); }
            spotifyMediaNodes = { source: src, gain: mg, audioEl: spotifyCurrentAudio };
          }
        } catch(e){ console.warn('Failed to create media nodes for preview', e); }

        spotifyCurrentAudio.play().catch(e => console.error('Preview play error:', e));
      } else {
        console.warn('No preview available for track:', track.name);
      }
    }catch(e){ console.error('Spotify search error:', e); }
  }

  
  window.addEventListener('load', async () => {
    if(location.search.includes('code=') && !spotifyToken){
      const result = await finishSpotifyAuth();
      if(result) console.log('Spotify token obtained.');
    }
  });

  function manifest(text, opts = {save:true, autoSound:true}){
    if(!text || !text.trim()) {
      poem.innerText = 'Please type or speak a Khayaal...';
      return;
    }
    const moodKey = detectMood(text);
    const mood = moods[moodKey] || moods['calm'];

    // theme
    document.body.classList.remove('theme-happy','theme-sad','theme-calm','theme-angry','theme-default');
    document.body.classList.add(mood.colorClass);

    const line = generateLine(moodKey, text);
    poem.innerText = line;

    try{ startMusicLoop(moodKey); } catch(e){}

    // start/refresh spectrum visualization
    try{ 
      if(typeof startSpectrumAnimation === 'function') startSpectrumAnimation();
    }catch(e){ console.warn('Spectrum error:', e); }

    if(opts.save && saveAuto && saveAuto.checked){
      saveKhayaal({text, mood: moodKey, poem: line, time: (new Date()).toISOString()});
    }
  }

  // localStorage helpers
  function loadKhayaals(){
    try{ const raw = localStorage.getItem('khayaals_v1'); return raw ? JSON.parse(raw) : []; }catch(e){ return []; }
  }
  function saveKhayaal(obj){
    const arr = loadKhayaals(); arr.unshift(obj); localStorage.setItem('khayaals_v1', JSON.stringify(arr)); renderGallery();
  }
  function clearKhayaals(){ localStorage.removeItem('khayaals_v1'); renderGallery(); }

  // Voice input (Web Speech)
  function startSpeech() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SpeechRecognition) { alert('Speech recognition not supported. Use Chrome.'); return; }
    const recog = new SpeechRecognition();
    recog.lang = 'en-US';
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.onresult = e => {
      const txt = e.results[0][0].transcript;
      if(input) input.value = txt;
      if(voiceAuto && voiceAuto.checked){
        manifest(txt, {save: saveAuto.checked, autoSound:true});
      }
    };
    recog.onerror = (ev) => { console.warn(ev); }
    recog.start();
  }

  if(manifestBtn) manifestBtn.addEventListener('click', () => { const txt = input.value.trim(); try{ if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); }catch(e){} manifest(txt, {save: saveAuto.checked, autoSound:true}); });
  if(voiceBtn) voiceBtn.addEventListener('click', startSpeech);
  if(clearBtn) clearBtn.addEventListener('click', () => { if(input) input.value = ''; if(poem) poem.innerText = 'Your Khayaal will appear here...'; });
  if(musicToggleBtn) musicToggleBtn.addEventListener('click', () => { musicActive ? stopMusicLoop() : startMusicLoop(detectMood(input.value || 'calm')); });

  function wireButtonPressStates(){
    const allButtons = document.querySelectorAll('button');
    allButtons.forEach(btn => {
      btn.addEventListener('pointerdown', (e) => { btn.classList.add('pressed'); });
      ['pointerup','pointercancel','pointerleave'].forEach(ev => btn.addEventListener(ev, () => { btn.classList.remove('pressed'); }));
    });

    const navLinks = document.querySelectorAll('.topbar nav a');
    navLinks.forEach(a => a.addEventListener('click', (e) => {
      navLinks.forEach(x=> x.classList.remove('active'));
      a.classList.add('active');
    }));
  }
  try { wireButtonPressStates(); } catch(e){}

  // Spotify button event listeners
  const spotifyConnectBtn = document.getElementById('spotifyConnectBtn');
  const spotifyPlayBtn = document.getElementById('spotifyPlayBtn');
  const spotifySongInput = document.getElementById('spotifySongInput');
  const spotifyStatus = document.getElementById('spotifyStatus');

  if(spotifyConnectBtn) spotifyConnectBtn.addEventListener('click', async () => {
    if(SPOTIFY_CLIENT_ID === 'YOUR_SPOTIFY_CLIENT_ID_HERE'){
      alert('Please set SPOTIFY_CLIENT_ID in script.js first.');
      return;
    }
    await startSpotifyAuth();
  });

  if(spotifyPlayBtn) spotifyPlayBtn.addEventListener('click', () => {
    const song = spotifySongInput?.value.trim();
    if(!song){
      alert('Please enter a song name.');
      return;
    }
    searchAndPlaySpotify(song);
  });

  if(spotifySongInput) spotifySongInput.addEventListener('keypress', (e) => {
    if(e.key === 'Enter'){
      spotifyPlayBtn?.click();
    }
  });

  
  const checkSpotifyStatus = setInterval(() => {
    if(spotifyToken){
      if(spotifyStatus) spotifyStatus.innerText = '✅ Connected to Spotify';
      clearInterval(checkSpotifyStatus);
    }
  }, 500);

 
  function getYouTubeApiKey(){ return localStorage.getItem('yt_api_key') || ''; }
  const youtubeInput = document.getElementById('youtubeInput');
  const youtubePlayBtn = document.getElementById('youtubePlayBtn');
  const youtubeSearchBtn = document.getElementById('youtubeSearchBtn');
  const youtubeOpenSearchBtn = document.getElementById('youtubeOpenSearchBtn');
  const youtubeStatus = document.getElementById('youtubeStatus');
  const youtubeAutoTop = document.getElementById('youtubeAutoTop');

  function parseYouTubeIdFromUrl(url) {
    if (!url) return null;
    try {
      const u = url.trim();
      const byId = u.match(/(?:v=|\/embed\/|youtu\.be\/|\/v\/)([A-Za-z0-9_-]{11})/);
      if (byId && byId[1]) return byId[1];
      if (/^[A-Za-z0-9_-]{11}$/.test(u)) return u;
    } catch (e) {}
    return null;
  }

  function showYouTubeEmbed(videoId, title) {
    console.info('showYouTubeEmbed called for', videoId, title);
    if (!videoId) return;
    // ensure an outer embed wrap exists and use a single persistent player area inside it
    let wrap = document.getElementById('youtubeEmbedWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'youtubeEmbedWrap';
      const parent = document.getElementById('youtubeControls') || document.body;
      parent.appendChild(wrap);
    }
    
    async function tryEmbed() {
      let embeddable = null; // unknown
      const key = getYouTubeApiKey();
      if (key) {
        try {
          const info = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=${videoId}&key=${key}`);
          if (info.ok) {
            const json = await info.json();
            const item = json.items && json.items[0];
            if (item && item.status) {
              embeddable = !!item.status.embeddable;
              if (item.snippet && item.snippet.title) title = title || item.snippet.title;
            }
          }
        } catch (e) {
          console.warn('YouTube API embeddable check failed', e);
          embeddable = null;
        }
      }

      if (embeddable === false) {
        const thumb = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
        const img = document.createElement('img');
        img.src = thumb;
        img.alt = title || 'YouTube thumbnail';
        img.style.cssText = 'width:100%;height:auto;border-radius:6px;display:block;margin-bottom:6px;';
        const info = document.createElement('div');
        info.style.cssText = 'font-size:13px;color:var(--muted)';
        info.innerHTML = `${title ? (title + '<br/>') : ''}This video cannot be embedded — open it on YouTube to play.`;
        const link = document.createElement('a');
        link.href = `https://www.youtube.com/watch?v=${videoId}`;
        link.target = '_blank';
        link.rel = 'noopener';
        link.innerText = 'Open on YouTube';
        link.style.cssText = 'display:inline-block;margin-top:8px;color:var(--accent)';
        wrap.appendChild(img);
        wrap.appendChild(info);
        wrap.appendChild(link);
        return;
      }


      const singlePlayerId = 'youtube_single_player';
      let playerContainer = document.getElementById(singlePlayerId);
      if (!playerContainer) {
        playerContainer = document.createElement('div');
        playerContainer.id = singlePlayerId;
        playerContainer.style.width = '100%';
        playerContainer.style.height = '160px';
        playerContainer.style.position = 'relative';
        wrap.innerHTML = '';
        wrap.appendChild(playerContainer);
      }

      function loadYouTubeIframeAPI() {
        return new Promise((resolve) => {
          if (window.YT && window.YT.Player) return resolve(window.YT);
          if (window._youtubeApiLoading) {
            const t = setInterval(() => { if(window.YT && window.YT.Player) { clearInterval(t); resolve(window.YT); } }, 100);
            return;
          }
          window._youtubeApiLoading = true;
          const s = document.createElement('script');
          s.src = 'https://www.youtube.com/iframe_api';
          document.head.appendChild(s);
          const wait = setInterval(() => {
            if (window.YT && window.YT.Player) { clearInterval(wait); resolve(window.YT); }
          }, 120);
        });
      }

      try {
        await loadYouTubeIframeAPI();
        const singlePlayerId = 'youtube_single_player';
        let singleContainer = document.getElementById(singlePlayerId);
        if (!singleContainer) {
          singleContainer = document.createElement('div');
          singleContainer.id = singlePlayerId;
          singleContainer.style.width = '100%';
          singleContainer.style.height = '160px';
          playerContainer.innerHTML = '';
          playerContainer.appendChild(singleContainer);
        }

        function ensureOverlay() {
          let ov = document.getElementById('youtube_autoplay_overlay');
          if (!ov) {
            ov = document.createElement('div');
            ov.id = 'youtube_autoplay_overlay';
            ov.style.cssText = 'position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;pointer-events:auto;';
            const btn = document.createElement('button');
            btn.innerText = 'Click to start playback';
            btn.style.cssText = 'padding:10px 14px;border-radius:8px;border:0;background:var(--accent);color:#000;cursor:pointer;font-weight:700;';
            btn.addEventListener('click', () => {
              console.info('Overlay clicked — user gesture granted');
              try { window._ytUserGestureGranted = true; } catch(e){}
              try { if (window._youtubePlayer && window._youtubePlayer.playVideo) window._youtubePlayer.playVideo(); } catch(e){}
              // hide overlay after explicit user click
              ov.style.display = 'none';
            });
            ov.appendChild(btn);
            // position overlay relative to player container
            playerContainer.style.position = 'relative';
            playerContainer.appendChild(ov);
          }
          return ov;
        }

        if (window._youtubePlayer && typeof window._youtubePlayer.loadVideoById === 'function') {
          try {
            window._ytPlayState = window._ytPlayState || { lastVideoId: null, tries: 0 };
            if (window._ytPlayState.lastVideoId !== videoId) window._ytPlayState.tries = 0;
            window._ytPlayState.lastVideoId = videoId;

            const tryPlaySequence = async () => {
              window._ytPlayState.tries += 1;
              console.info('YT tryPlaySequence attempt', window._ytPlayState.tries, 'for', videoId);
              try {
             
                window._youtubePlayer.loadVideoById(videoId);
                try { window._youtubePlayer.playVideo(); } catch(e){}
              } catch (errPrimary) {
                console.warn('primary loadVideoById failed', errPrimary);
                try {
                  window._youtubePlayer.cueVideoById(videoId);
                } catch(e) { console.warn('cueVideoById failed', e); }
                try { window._youtubePlayer.playVideo(); } catch(e){}
              }

              // small delay then check state
              await new Promise(res => setTimeout(res, 420));
              let st = null;
              try { if(typeof window._youtubePlayer.getPlayerState === 'function') st = window._youtubePlayer.getPlayerState(); } catch(e){ console.warn('getPlayerState error', e); }
              console.info('YT player state after attempt:', st);
              // if not playing and retries remain, escalate
              if (st !== YT.PlayerState.PLAYING && window._ytPlayState.tries < 3) {
                console.info('Not playing yet — retrying play attempt for', videoId);
                await tryPlaySequence();
                return;
              }
              // if still not playing and max retries reached, try to rebuild player
              if (st !== YT.PlayerState.PLAYING && window._ytPlayState.tries >= 3) {
                console.warn('Player failed to play after retries, destroying and recreating player for', videoId);
                try { window._youtubePlayer.destroy(); } catch (e) { console.warn('destroy failed', e); }
                window._youtubePlayer = null;
                // small pause to allow iframe cleanup
                await new Promise(res => setTimeout(res, 150));
                // recreate fresh player instance to get a clean state
                try {
                  const recreated = new YT.Player(singlePlayerId, {
                    height: '160', width: '100%', videoId: videoId,
                    playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
                    events: {
                      onReady: function(ev) { try{ ev.target.playVideo(); }catch(e){} },
                      onStateChange: function(ev2){ if(ev2.data === YT.PlayerState.PLAYING){ const ov = document.getElementById('youtube_autoplay_overlay'); if(ov) ov.style.display='none'; } }
                    }
                  });
                  window._youtubePlayer = recreated;
                } catch (recreateErr) { console.error('Failed to recreate YT player', recreateErr); }
              }
            };

            // run the sequence
            tryPlaySequence();
            console.info('YT player: loadVideoById requested for', videoId);
            // ensure overlay is present so user can click to allow playback if autoplay blocked
            const ov = ensureOverlay(); ov.style.display = 'flex';
          } catch (e) { console.warn('loadVideoById failed, attempting to cueVideo', e); try { window._youtubePlayer.cueVideoById(videoId); } catch(e2){} }
        } else {
          // create one player instance and store globally
          const player = new YT.Player(singlePlayerId, {
            height: '160', width: '100%', videoId: videoId,
            playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
            events: {
              onReady: function(ev) {
                console.info('YT player ready — attempting play for', videoId);
                // show overlay and attempt play (overlay stays if autoplay blocked)
                try { ensureOverlay().style.display = 'flex'; } catch(e){}
                try { ev.target.playVideo(); } catch(e){}
                // slight retry: try again after a short timeout in case the browser delays the autoplay allowance
                setTimeout(()=>{ try{ ev.target.playVideo(); }catch(e){} }, 250);
              },
              onStateChange: function(ev) {
                console.info('YT player state change', ev.data);
                // state 1 == playing
                const overlay = document.getElementById('youtube_autoplay_overlay');
                if (ev.data === YT.PlayerState.PLAYING) {
                  if (overlay) overlay.style.display = 'none';
                } else if (ev.data === YT.PlayerState.PAUSED || ev.data === YT.PlayerState.CUED || ev.data === YT.PlayerState.UNSTARTED) {
                  // autoplay may be blocked — show overlay if not playing after a short timeout
                    setTimeout(() => {
                    try { if (player.getPlayerState && player.getPlayerState() !== YT.PlayerState.PLAYING) { if(!window._ytUserGestureGranted) ensureOverlay().style.display = 'flex'; } } catch(e){}
                  }, 700);
                }
              },
              onError: function(ev) {
                // embedding or other error — display fallback thumbnail + open link
                console.warn('YouTube player error', ev.data);
                console.info('Player error: will show fallback UI. Error code:', ev.data);
                try { if (window._youtubePlayer && window._youtubePlayer.destroy) window._youtubePlayer.destroy(); } catch(e){}
                playerContainer.innerHTML = '';
                const thumb = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
                const img = document.createElement('img');
                img.src = thumb; img.alt = title || 'YouTube thumbnail';
                img.style.cssText = 'width:100%;height:auto;border-radius:6px;display:block;margin-bottom:6px;';
                const info2 = document.createElement('div');
                info2.style.cssText = 'font-size:13px;color:var(--muted)';
                info2.innerHTML = `${title ? (title + '<br/>') : ''}This video cannot be embedded — open it on YouTube to play.`;
                const link2 = document.createElement('a');
                link2.href = `https://www.youtube.com/watch?v=${videoId}`; link2.target='_blank'; link2.rel='noopener'; link2.innerText='Open on YouTube';
                link2.style.cssText = 'display:inline-block;margin-top:8px;color:var(--accent)';
                playerContainer.appendChild(img); playerContainer.appendChild(info2); playerContainer.appendChild(link2);
              }
            }
          });
          window._youtubePlayer = player;
        }
        // ensure overlay element exists but hidden initially
        try { const ov = document.getElementById('youtube_autoplay_overlay'); if (ov) ov.style.display = 'none'; } catch(e){}
      } catch (e) {
        // if API loading/creation fails, fall back to normal iframe embed
        console.warn('YT API failed, falling back to iframe', e);
        const iframeFail = document.createElement('iframe');
        iframeFail.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`;
        iframeFail.width = '100%'; iframeFail.height = '160'; iframeFail.allow = 'autoplay; encrypted-media; picture-in-picture'; iframeFail.frameBorder = '0';
        playerContainer.innerHTML = ''; playerContainer.appendChild(iframeFail);
      }
    }

    tryEmbed();
    const parent = document.getElementById('youtubeControls') || document.body;
    if (!document.getElementById('youtubeEmbedWrap')) parent.appendChild(wrap);
  }

  async function searchYouTubeAndPlay(query) {
    if (!query || !query.trim()) { if (youtubeStatus) youtubeStatus.innerText = 'Type search terms or paste a URL.'; return; }
    const key = getYouTubeApiKey();
    if (!key) { if (youtubeStatus) youtubeStatus.innerText = 'No YouTube API key — paste a link instead.'; return; }
    try {
      if (youtubeStatus) youtubeStatus.innerText = 'Searching YouTube…';
      const q = encodeURIComponent(query.trim());
          const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=${q}&key=${key}`;
      const r = await fetch(url);
      if (!r.ok) {
        const txt = await r.text().catch(()=>'<no body>');
        // build friendly message from response JSON when possible
        let friendly = `YouTube search failed: ${r.status}`;
        try {
          const js = JSON.parse(txt);
          if (js && js.error && js.error.message) friendly += ' — ' + js.error.message;
        } catch (e) {}
        if (r.status === 400) friendly += ' (Bad request — check API key, enable YouTube Data API v3, and ensure query is valid)';
        if (r.status === 403) friendly += ' (Access denied — check API key restrictions/quota or enable billing)';
        if (r.status === 401) friendly += ' (Unauthorized — API key invalid)';
        if (youtubeStatus) youtubeStatus.innerText = friendly;
        console.error('YouTube search error', r.status, txt);
        return;
      }
      const j = await r.json();
      const item = j.items && j.items[0];
      if (!item) { if (youtubeStatus) youtubeStatus.innerText = 'No results found.'; return; }
      const vid = item.id.videoId;
      const title = item.snippet && item.snippet.title;
      showYouTubeEmbed(vid, title);
      if (youtubeStatus) youtubeStatus.innerText = `Playing: ${title}`;
    } catch (e) {
      console.error('YouTube search error', e);
      if (youtubeStatus) youtubeStatus.innerText = 'Search failed — see console.';
    }
  }

  // UI wiring for YouTube API key set/clear
  const youtubeApiKeyInput = document.getElementById('youtubeApiKeyInput');
  const youtubeSetKeyBtn = document.getElementById('youtubeSetKeyBtn');
  const youtubeTestKeyBtn = document.getElementById('youtubeTestKeyBtn');
  const youtubeClearKeyBtn = document.getElementById('youtubeClearKeyBtn');
  if (youtubeSetKeyBtn && youtubeApiKeyInput) {
    youtubeSetKeyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const v = (youtubeApiKeyInput.value||'').trim();
      if(!v){ if(youtubeStatus) youtubeStatus.innerText = 'Enter an API key before clicking Set.'; return; }
      localStorage.setItem('yt_api_key', v);
      if(youtubeStatus) youtubeStatus.innerText = 'YouTube API key saved — Search enabled.';
      // auto-run a quick test and update the key status indicator
      (async () => {
        const testBtn = document.getElementById('youtubeTestKeyBtn');
        try {
          if(testBtn) testBtn.click();
        }catch(e){}
      })();
    });
  }
  if (youtubeTestKeyBtn && youtubeApiKeyInput) {
    youtubeTestKeyBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const v = (youtubeApiKeyInput.value||'').trim();
      if(!v){ if(youtubeStatus) youtubeStatus.innerText = 'Paste a key to test it.'; return; }
      if (youtubeStatus) youtubeStatus.innerText = 'Testing API key…';
      try{
        const testUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=test&key=${encodeURIComponent(v)}`;
        const r = await fetch(testUrl);
        const text = await r.text();
        if(r.ok){
          if(youtubeStatus) youtubeStatus.innerText = 'API key looks valid — Search ready.';
          const ks = document.getElementById('youtubeKeyStatus'); if(ks) ks.innerText = 'Key valid'; ks && (ks.style.color = 'var(--accent)');
        } else {
          let msg = `YouTube test failed: ${r.status}`;
          try{ const js = JSON.parse(text); if(js.error && js.error.message) msg += ' — ' + js.error.message; }catch(e){}
          if(youtubeStatus) youtubeStatus.innerText = msg + ' — make sure the key is enabled for YouTube Data API v3 and not restricted by HTTP referrers.';
          const ks = document.getElementById('youtubeKeyStatus'); if(ks) ks.innerText = 'Key invalid'; ks && (ks.style.color = '#ff8b8b');
        }
      }catch(err){ console.error('YT key test failed', err); if(youtubeStatus) youtubeStatus.innerText = 'Test failed — network or invalid key.'; }
    });
  }
  if (youtubeClearKeyBtn) {
    youtubeClearKeyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      localStorage.removeItem('yt_api_key');
      if(youtubeApiKeyInput) youtubeApiKeyInput.value = '';
      if(youtubeStatus) youtubeStatus.innerText = 'YouTube API key cleared — paste links to play.';
      const ks = document.getElementById('youtubeKeyStatus'); if(ks) { ks.innerText = ''; }
    });
  }

  // Add 'Check Embed' button logic
  const youtubeCheckEmbedBtn = document.getElementById('youtubeCheckEmbedBtn');
  async function checkVideoEmbeddability(videoId){
    if(!videoId) { if(youtubeStatus) youtubeStatus.innerText = 'No video ID provided to check.'; return; }
    const key = getYouTubeApiKey();
    if(!key){ if(youtubeStatus) youtubeStatus.innerText = 'No API key set — paste key to enable embeddability checks.'; return; }
    try{
      if(youtubeStatus) youtubeStatus.innerText = 'Checking embeddability…';
      const url = `https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=${videoId}&key=${encodeURIComponent(key)}`;
      const r = await fetch(url);
      const txt = await r.text().catch(()=>'<no body>');
      if(!r.ok){
        let msg = `Embeddability check failed: ${r.status}`;
        try{ const js = JSON.parse(txt); if(js.error && js.error.message) msg += ' — ' + js.error.message; } catch(e){}
        if(youtubeStatus) youtubeStatus.innerText = msg; return;
      }
      const j = JSON.parse(txt);
      const item = j.items && j.items[0];
      if(!item){ if(youtubeStatus) youtubeStatus.innerText = 'No video found for that id.'; return; }
      const embeddable = item.status && item.status.embeddable;
      const restricted = item.status && (item.status.regionRestriction || item.status.license);
      const title = item.snippet && item.snippet.title;
      if(embeddable){ if(youtubeStatus) youtubeStatus.innerText = `Embeddable: yes — ${title}`; }
      else {
        let reason = 'Embedding disabled or restricted';
        if(item.status && item.status.failureReason) reason = item.status.failureReason;
        if(youtubeStatus) youtubeStatus.innerText = `Embeddable: no — ${reason} — ${title}`;
      }
    } catch(e){ console.error('checkVideoEmbeddability error', e); if(youtubeStatus) youtubeStatus.innerText = 'Embeddability check failed — see console.'; }
  }

  if(youtubeCheckEmbedBtn){
    youtubeCheckEmbedBtn.addEventListener('click', (e)=>{
      e.preventDefault();
      const val = (youtubeInput && youtubeInput.value) ? youtubeInput.value.trim() : '';
      const id = parseYouTubeIdFromUrl(val);
      if(!id){ if(youtubeStatus) youtubeStatus.innerText = 'Paste a YouTube URL or ID and click Check Embed.'; return; }
      checkVideoEmbeddability(id);
    });
  }

  if (youtubePlayBtn && youtubeInput) {
    youtubePlayBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const value = (youtubeInput.value || '').trim();
      const id = parseYouTubeIdFromUrl(value);
      if (id) {
        showYouTubeEmbed(id);
        if (youtubeStatus) youtubeStatus.innerText = 'Playing link';
      } else {
        const key = getYouTubeApiKey();
        const autoTop = (youtubeAutoTop && youtubeAutoTop.checked) || localStorage.getItem('yt_auto_top') === '1';
        if (key && autoTop) {
          // user prefers automatic top-result playback
          searchYouTubeAndPlay(value);
        } else if (key) {
          if (youtubeStatus) youtubeStatus.innerText = 'Search available — click "Search & Play" or enable Auto play top result.';
        } else if (youtubeStatus) youtubeStatus.innerText = 'Paste a full YouTube link or add a YT API key in localStorage as "yt_api_key".';
      }
    });
  }

  if (youtubeSearchBtn && youtubeInput) {
    youtubeSearchBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const q = (youtubeInput.value || '').trim();
      searchYouTubeAndPlay(q);
    });
  }

  // Open a YouTube search results page in a new tab (no API key required)
  if (youtubeOpenSearchBtn && youtubeInput) {
    youtubeOpenSearchBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const q = (youtubeInput.value || '').trim();
      if (!q) {
        if (youtubeStatus) youtubeStatus.innerText = 'Type search terms or paste a link first.';
        return;
      }
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      window.open(url, '_blank');
      if (youtubeStatus) youtubeStatus.innerText = 'Opened YouTube search in a new tab.';
    });
  }

  // initialize Auto Top option
  try {
    const stored = localStorage.getItem('yt_auto_top');
    if (youtubeAutoTop) youtubeAutoTop.checked = (stored === '1');
    if (youtubeAutoTop) youtubeAutoTop.addEventListener('change', (e) => {
      localStorage.setItem('yt_auto_top', e.target.checked ? '1':'0');
      if (youtubeStatus) youtubeStatus.innerText = e.target.checked ? 'Auto play top result enabled' : 'Auto play top result disabled';
    });
  } catch (e) { /* ignore */ }

  if (youtubeInput) youtubeInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') youtubePlayBtn?.click();
  });


  const galleryDiv = document.getElementById('gallery');
  const clearAllBtn = document.getElementById('clearAll');
  const replayPoem = document.getElementById('replayPoem');

  function renderGallery(){
    if(!galleryDiv) return;
    galleryDiv.innerHTML = '';
    const arr = loadKhayaals();
    if(arr.length === 0){ galleryDiv.innerHTML = '<p style="color:#9aa3b2">No Khayaals saved yet.</p>'; return; }
    arr.forEach((k, idx) => {
      const card = document.createElement('div'); card.className='card';
      const title = document.createElement('h4'); title.innerText = k.text.length>36? (k.text.slice(0,36)+'...'):k.text;
      const p = document.createElement('p'); p.innerText = k.poem;
      const meta = document.createElement('div'); meta.className='meta'; meta.innerText = `${k.mood} • ${(new Date(k.time)).toLocaleString()}`;
      const btns = document.createElement('div'); btns.style.marginTop='10px';
      const replay = document.createElement('button'); replay.innerText='Replay'; replay.onclick = () => replayKhayaal(k);
      const del = document.createElement('button'); del.innerText='Delete'; del.style.marginLeft='8px';
      del.onclick = () => { const arr2 = loadKhayaals().filter(x=> x.time !== k.time); localStorage.setItem('khayaals_v1', JSON.stringify(arr2)); renderGallery(); }
      btns.appendChild(replay); btns.appendChild(del);
      card.appendChild(title); card.appendChild(p); card.appendChild(meta); card.appendChild(btns);
      galleryDiv.appendChild(card);
    });
  }
  if(clearAllBtn) clearAllBtn.addEventListener('click', () => { if(confirm('Clear all saved Khayaals?')) clearKhayaals(); });

  function replayKhayaal(k){
    if(replayPoem) replayPoem.innerText = k.poem;
    const moodKey = k.mood || detectMood(k.text);
    document.body.classList.remove('theme-happy','theme-sad','theme-calm','theme-angry','theme-default');
    const mood = moods[moodKey] || moods['calm'];
    document.body.classList.add(mood.colorClass);
    try{ playTone(mood.freq); startSpectrum && startSpectrum(2800); } catch(e){}
  }

  document.addEventListener('DOMContentLoaded', () => {
    if(galleryDiv) renderGallery();
    if(poem && poem.innerText.trim() === '') poem.innerText = 'Your Khayaal will appear here...';
  });

  
  function sizeCanvasToDisplay(canvas) {
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    canvas.width = Math.floor(w * ratio);
    canvas.height = Math.floor(h * ratio);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    return ctx;
  }

  const starsCanvas = document.getElementById('starsCanvas');
  const dustCanvas = document.getElementById('dustCanvas');
  const shootCanvas = document.getElementById('shootCanvas');
  const constellationCanvas = document.getElementById('constellationCanvas');
  const planetsCanvas = document.getElementById(' planetsCanvas'); 
  const spectrumCanvas = document.getElementById('spectrumCanvas');

  function getCanvasById(id){
    let c = document.getElementById(id);
    if(!c) {
      c = document.querySelector(`canvas[id$="${id}"]`);
    }
    return c;
  }

  const starsC = getCanvasById('starsCanvas');
  const dustC = getCanvasById('dustCanvas');
  const shootC = getCanvasById('shootCanvas');
  const constC = getCanvasById('constellationCanvas');
  const planetsC = getCanvasById('planetsCanvas');

  let starsCtx, dustCtx, shootCtx, constCtx, planetsCtx;
  if(starsC) starsCtx = sizeCanvasToDisplay(starsC);
  if(dustC) dustCtx = sizeCanvasToDisplay(dustC);
  if(shootC) shootCtx = sizeCanvasToDisplay(shootC);
  if(constC) constCtx = sizeCanvasToDisplay(constC);
  if(planetsC) planetsCtx = sizeCanvasToDisplay(planetsC);
  let spectrumCtx, spectrumAnimId;
  if(spectrumCanvas) spectrumCtx = sizeCanvasToDisplay(spectrumCanvas);
  if(resonanceCanvas) {
    sizeCanvasToDisplay(resonanceCanvas);
  }
  
  const starField = [];
  function generateStars(count = 200) {
    if(!starsCtx || !starsC) return;
    starField.length = 0;
    const W = starsC.clientWidth || innerWidth;
    const H = starsC.clientHeight || innerHeight;
    for(let i=0;i<count;i++){
      starField.push({
        x: Math.random()*W,
        y: Math.random()*H,
        r: Math.random()*1.6 + 0.4,
        twinkle: Math.random()*2 + 1,
        phase: Math.random()*Math.PI*2,
        hue: 190 + Math.random()*120
      });
    }
  }
  function drawStars(t) {
    if(!starsCtx) return;
    const W = starsC.clientWidth || innerWidth;
    const H = starsC.clientHeight || innerHeight;
    starsCtx.clearRect(0,0,W,H);
    for(const s of starField){
      const alpha = 0.15 + 0.6 * (0.5 + 0.5 * Math.sin((t/s.twinkle) + s.phase));
      starsCtx.beginPath();
      starsCtx.fillStyle = `rgba(255,255,255,${alpha})`;
      starsCtx.arc(s.x, s.y, s.r, 0, Math.PI*2);
      starsCtx.fill();
    }
  }

  // DUST LAYER
  const dusts = [];
  function generateDust(count = 120) {
    if(!dustCtx) return;
    dusts.length = 0;
    const W = dustC.clientWidth || innerWidth;
    const H = dustC.clientHeight || innerHeight;
    for(let i=0;i<count;i++){
      dusts.push({
        x: Math.random()*W,
        y: Math.random()*H,
        vx: (Math.random()-0.5)*0.1,
        vy: (Math.random()*0.2)+0.02,
        size: Math.random()*1.8+0.2,
        alpha: Math.random()*0.35+0.05
      });
    }
  }
  function drawDust() {
    if(!dustCtx) return;
    const W = dustC.clientWidth || innerWidth;
    const H = dustC.clientHeight || innerHeight;
    dustCtx.clearRect(0,0,W,H);
    for(const d of dusts){
      d.x += d.vx;
      d.y += d.vy;
      if(d.y > H+10) { d.y = -10; d.x = Math.random()*W; }
      dustCtx.beginPath();
      dustCtx.fillStyle = `rgba(200,220,255,${d.alpha})`;
      dustCtx.arc(d.x,d.y,d.size,0,Math.PI*2);
      dustCtx.fill();
    }
  }

  // SHOOTING STARS
  const shoots = [];
  function spawnShootingStar() {
    if(!shootCtx) return;
    const W = shootC.clientWidth || innerWidth;
    const H = shootC.clientHeight || innerHeight;
    const startX = Math.random()*W*0.8 + W*0.1;
    const startY = Math.random()*H*0.3 + H*0.05;
    const len = Math.random()*200 + 120;
    const speed = Math.random()*6 + 3;
    const angle = (Math.PI/4) + Math.random()*0.6; // diagonal
    shoots.push({
      x: startX, y: startY,
      vx: Math.cos(angle)*speed * (Math.random()>0.5?1:-1),
      vy: Math.sin(angle)*speed,
      life: 0, maxLife: Math.random()*40 + 40,
      len
    });
  }
  function drawShootingStars() {
    if(!shootCtx) return;
    const W = shootC.clientWidth || innerWidth;
    const H = shootC.clientHeight || innerHeight;
    shootCtx.clearRect(0,0,W,H);
    for(let i = shoots.length-1; i>=0; i--){
      const s = shoots[i];
      s.x += s.vx; s.y += s.vy; s.life++;
      const trailX = s.x - s.vx * s.len/8;
      const trailY = s.y - s.vy * s.len/8;
      const alpha = 1 - (s.life / s.maxLife);
      shootCtx.beginPath();
      const grad = shootCtx.createLinearGradient(trailX, trailY, s.x, s.y);
      grad.addColorStop(0, `rgba(255,255,255,0)`);
      grad.addColorStop(0.6, `rgba(255,240,200,${Math.min(0.28, alpha*0.28)})`);
      // reduce the final white intensity to avoid bright central halo
      grad.addColorStop(1, `rgba(255,240,200,${Math.min(0.22, alpha*0.22)})`);
      shootCtx.strokeStyle = grad;
      shootCtx.lineWidth = 2.5;
      shootCtx.beginPath(); shootCtx.moveTo(trailX, trailY); shootCtx.lineTo(s.x,s.y); shootCtx.stroke();
      if(s.life > s.maxLife) shoots.splice(i,1);
    }
  }

  // CONSTELLATION LINES (react to mouse)
  const starNodes = []; // reuse some stars for constellation connection
  let mouseX = -9999, mouseY = -9999;
  let lastMouseMove = 0;
  function generateStarNodes(count = 60) {
    if(!constCtx) return;
    starNodes.length = 0;
    const W = constC.clientWidth || innerWidth;
    const H = constC.clientHeight || innerHeight;
    for(let i=0;i<count;i++){
      starNodes.push({
        x: Math.random()*W,
        y: Math.random()*H,
        r: Math.random()*1.8+0.6,
        hue: 190 + Math.random()*120
      });
    }
  }
  function drawConstellation() {
    if(!constCtx) return;
    const W = constC.clientWidth || innerWidth;
    const H = constC.clientHeight || innerHeight;
    constCtx.clearRect(0,0,W,H);
    // draw nodes
    for(const n of starNodes){
      const dmx = n.x - mouseX;
      const dmy = n.y - mouseY;
      const dist = Math.sqrt(dmx*dmx + dmy*dmy);
      // draw node
      constCtx.beginPath();
      constCtx.fillStyle = `rgba(200,220,255,${dist < 180 ? 0.9 : 0.18})`;
      constCtx.arc(n.x, n.y, n.r, 0, Math.PI*2);
      constCtx.fill();
      // connect if near mouse or near each other
      if(dist < 180) {
        const alpha = 1 - (dist / 180);
        constCtx.beginPath();
        constCtx.strokeStyle = `rgba(180,220,255,${0.25 * alpha})`;
        constCtx.moveTo(n.x, n.y);
        constCtx.lineTo(mouseX, mouseY);
        constCtx.stroke();
      }
    }
    // optional: connect nearby nodes
    for(let i=0;i<starNodes.length;i++){
      for(let j=i+1;j<starNodes.length;j++){
        const a = starNodes[i], b = starNodes[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.sqrt(dx*dx + dy*dy);
        if(d < 120) {
          constCtx.beginPath();
          constCtx.strokeStyle = `rgba(200,220,255,${0.03 + (0.07*(1 - d/120))})`;
          constCtx.moveTo(a.x,a.y); constCtx.lineTo(b.x,b.y); constCtx.stroke();
        }
      }
    }
  }

  function onMouseMove(e) {
    mouseX = e.clientX;
    mouseY = e.clientY;
    lastMouseMove = Date.now();
  }

  // PLANETS: draw a few colored circles on planetsCanvas for depth
  const planets = [];
  function generatePlanets() {
    if(!planetsCtx) return;
    planets.length = 0;
    const W = planetsC.clientWidth || innerWidth;
    const H = planetsC.clientHeight || innerHeight;
    planets.push({x: W*0.14, y: H*0.23, r: Math.min(W,H)*0.07, hue: 270, speed:0.02, vy:0.01, alpha:0.95});
    planets.push({x: W*0.78, y: H*0.68, r: Math.min(W,H)*0.05, hue: 200, speed:0.015, vy:0.008, alpha:0.9});
    planets.push({x: W*0.5, y: H*0.45, r: Math.min(W,H)*0.035, hue: 30, speed:0.01, vy:0.005, alpha:0.85});
  }
  function drawPlanets(t) {
    if(!planetsCtx) return;
    const W = planetsC.clientWidth || innerWidth;
    const H = planetsC.clientHeight || innerHeight;
    planetsCtx.clearRect(0,0,W,H);
    for(const p of planets){
      p.x += Math.sin(t * p.speed) * 0.15;
      p.y += Math.cos(t * p.speed) * p.vy;
      // draw planet base (solid-ish color)
      planetsCtx.beginPath();
      planetsCtx.fillStyle = `hsla(${p.hue}, 70%, 45%, ${0.9*p.alpha})`;
      planetsCtx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      planetsCtx.fill();
      // small soft highlight (avoid large radial fills)
      const highlightAlpha = Math.min(0.12, 0.06 * p.alpha + 0.02);
      planetsCtx.beginPath();
      const hx = p.x - p.r*0.18;
      const hy = p.y - p.r*0.22;
      const hr = Math.max(2, p.r * 0.28);
      planetsCtx.fillStyle = `hsla(${p.hue}, 80%, 85%, ${highlightAlpha})`;
      planetsCtx.arc(hx, hy, hr, 0, Math.PI*2);
      planetsCtx.fill();
    }
  }

  // RESONANCE (top canvas) — a simple pulsing ring reacting to audio analyser
  function startResonance(moodKey) {
  if (!resonanceCanvas) return;
  const ctx = resonanceCanvas.getContext("2d");
  sizeCanvasToDisplay(resonanceCanvas);

  // ensure audio is initialized
  try {
    if (!audioCtx) initAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) {}

  // ensure analyser exists
  if (!analyser && audioCtx) {
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.8;
  }
  if (!analyser) return;

  const accent = (
    getComputedStyle(document.body).getPropertyValue("--accent") ||
    "#7ee7ff"
  ).trim();

  if (resonAnimationId) cancelAnimationFrame(resonAnimationId);

  const data = new Uint8Array(analyser.frequencyBinCount);

  let rotation = 0;

  function animate() {
    analyser.getByteFrequencyData(data);

    const W = resonanceCanvas.width;
    const H = resonanceCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H / 2;

    // base globe
    const globeRadius = Math.min(W, H) * 0.18;
    const bass = data[3] / 255;
    const hueShift = bass * 160;

    const glowHue = 200 + hueShift;
    const glow = 30 + bass * 50;

    // glowing center orb
    ctx.beginPath();
    ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
    ctx.fillStyle = accent + "33"; // accent but translucent
    ctx.shadowBlur = glow;
    ctx.shadowColor = `hsl(${glowHue}, 90%, 60%)`;
    ctx.fill();
    ctx.shadowBlur = 0;

    // orbiting frequency bars
    const bars = 360;
    const orbitRadius = globeRadius * 1.35;
    const barMaxLength = globeRadius * 0.7;

    rotation += 0.01; // speed of rotation

    for (let i = 0; i < bars; i++) {
      const index = Math.floor((i / bars) * data.length);
      const amp = data[index] / 255;
      const barLength = amp * barMaxLength;

      const angle = rotation + (i * Math.PI * 2) / bars;

      const x1 = cx + Math.cos(angle) * orbitRadius;
      const y1 = cy + Math.sin(angle) * orbitRadius;

      const x2 = cx + Math.cos(angle) * (orbitRadius + barLength);
      const y2 = cy + Math.sin(angle) * (orbitRadius + barLength);

      const colorHue = glowHue + amp * 80;

      ctx.strokeStyle = `hsl(${colorHue}, 100%, 65%)`;
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    resonAnimationId = requestAnimationFrame(animate);
  }

  resonAnimationId = requestAnimationFrame(animate);
}

  // CIRCULAR AUDIO SPECTRUM (permanent, smooth, and decorative)
  /* ============================================
   FINAL PATCHED CIRCULAR AUDIO SPECTRUM
   ============================================ */
function startSpectrumAnimation() {
  if (!spectrumCanvas) return;
  if (!spectrumCtx) spectrumCtx = spectrumCanvas.getContext("2d");

  // Ensure AudioContext + analyser exist
  try {
    if (!audioCtx) initAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) {
    console.warn("AudioContext init failed:", e);
  }

  // If analyser still missing, create a fallback
  if (!analyser) {
    try {
      if (audioCtx && audioCtx.createAnalyser) {
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.75;
      }
    } catch (e) {
      console.warn("Could not create fallback analyser:", e);
      return;
    }
  }

  const ctx = spectrumCtx;
  const canvas = spectrumCanvas;

  const W = canvas.width;
  const H = canvas.height;
  const CX = W / 2;
  const CY = H / 2;

  const dataArray = new Uint8Array(analyser.frequencyBinCount);
  const baseRadius = Math.min(W, H) * 0.28;

  cancelAnimationFrame(spectrumAnimId);

  function draw() {
    analyser.getByteFrequencyData(dataArray);

    ctx.clearRect(0, 0, W, H);

    // Beat level (bass frequencies)
    const beat = dataArray[4] / 255;
    const hue = 200 + beat * 160; // color change
    const glow = beat * 40;       // glow pulse

    // Draw circular bars
    for (let i = 0; i < dataArray.length; i++) {
      const angle = (i / dataArray.length) * Math.PI * 2;

      const amp = dataArray[i] / 255;
      const barLength = baseRadius + amp * 45;

      const x1 = CX + Math.cos(angle) * baseRadius;
      const y1 = CY + Math.sin(angle) * baseRadius;

      const x2 = CX + Math.cos(angle) * barLength;
      const y2 = CY + Math.sin(angle) * barLength;

      ctx.strokeStyle = `hsl(${hue}, 90%, 60%)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Glow pulse on the canvas
    canvas.style.filter = `drop-shadow(0 0 ${glow}px hsl(${hue},100%,60%))`;

    spectrumAnimId = requestAnimationFrame(draw);
  }

  draw();
}


  // hide some heavy visual layers temporarily (to avoid bright halo during manifest)
  function hideLayersTemporarily(duration = 3000) {
    const ids = ['nebula-layer','cosmic-overlay','planetsCanvas','starsCanvas','dustCanvas','shootCanvas','constellationCanvas'];
    const prev = [];
    ids.forEach(id => {
      const el = document.getElementById(id) || document.querySelector(`canvas[id$="${id}"]`);
      if(!el) return prev.push(null);
      prev.push({el, display: el.style.display || ''});
      el.style.display = 'none';
    });
    setTimeout(()=>{
      prev.forEach(p => { if(!p) return; try{ p.el.style.display = p.display; }catch(e){} });
    }, duration + 50);
  }

  // MASTER ANIMATION LOOP (drives each layer)
  let lastTime = 0;
  let spawnTimer = 0;
  function animateAll(now) {
    const t = now * 0.001;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // draw each layer
    drawStars(now*0.001);
    drawDust();
    drawShootingStars();
    drawConstellation();
    drawPlanets(now*0.001);

    // occasionally spawn shooting stars
    spawnTimer += dt;
    if(spawnTimer > 1.3 + Math.random()*2.6) {
      spawnShootingStar();
      spawnTimer = 0;
    }

    requestAnimationFrame(animateAll);
  }

  // init / resize everything
  function initAll() {
    // canvas size
    if(starsC) sizeCanvasToDisplay(starsC);
    if(dustC) sizeCanvasToDisplay(dustC);
    if(shootC) sizeCanvasToDisplay(shootC);
    if(constC) sizeCanvasToDisplay(constC);
    if(planetsC) sizeCanvasToDisplay(planetsC);
    if(resonanceCanvas) sizeCanvasToDisplay(resonanceCanvas);

    // generate assets
    generateStars(220);
    generateDust(140);
    generateStarNodes(70);
    generatePlanets();

    // event listeners
    window.addEventListener('resize', () => {
      try {
        if(starsC) sizeCanvasToDisplay(starsC);
        if(dustC) sizeCanvasToDisplay(dustC);
        if(shootC) sizeCanvasToDisplay(shootC);
        if(constC) sizeCanvasToDisplay(constC);
        if(planetsC) sizeCanvasToDisplay(planetsC);
        if(spectrumCanvas) sizeCanvasToDisplay(spectrumCanvas);
      } catch(e){}
    });

    window.addEventListener('mousemove', (e) => {
      // throttle updates for performance
      const now = Date.now();
      if(now - lastMouseMove > 12) { onMouseMove(e); lastMouseMove = now; }
    });

    // start loop
    requestAnimationFrame(animateAll);
  }

  // launch
  document.addEventListener('DOMContentLoaded', () => {
    initAll();
    if(galleryDiv) renderGallery();
    try{ startSpectrumAnimation && startSpectrumAnimation(); }catch(e){}
  });

 
  window._spawnStar = spawnShootingStar;

 
  (function(){
    const layerIds = ['resonanceCanvas','spectrumCanvas','planetsCanvas','starsCanvas','dustCanvas','shootCanvas','constellationCanvas'];
    function getCanvas(id){
      if(!id) return null;
      let c = document.getElementById(id);
      if(c) return c;
      // fallback to query by suffix
      return document.querySelector(`canvas[id$="${id}"]`);
    }
    window._toggleLayer = function(id){ const c = getCanvas(id); if(!c) return console.warn('Canvas not found:',id); c.style.display = (c.style.display==='none'?'':'none'); console.log(id,'display ->',c.style.display); };
    window._isolateLayer = function(id){ layerIds.forEach(i=>{ const c=getCanvas(i); if(!c) return; c.style.display = (i===id?'':'none'); }); console.log('Isolated ->',id); };
    window._showAllLayers = function(){ layerIds.forEach(i=>{ const c=getCanvas(i); if(c) c.style.display=''; }); console.log('All canvases shown'); };
    window._hideAllLayers = function(){ layerIds.forEach(i=>{ const c=getCanvas(i); if(c) c.style.display='none'; }); console.log('All canvases hidden'); };
    window._cycleLayers = function(ms = 1200){ const order = layerIds.map(getCanvas).filter(Boolean); if(order.length===0) return console.warn('No canvases found to cycle'); let idx = 0; const restore = ()=>{ order.forEach(c=>c.style.display=''); console.log('cycle finished, restored canvases'); };
      const step = ()=>{
        if(idx>0) order[idx-1].style.display = '';
        if(idx >= order.length) return restore();
        order.forEach((c, i)=> c.style.display = (i===idx? '': 'none'));
        console.log('Showing', order[idx].id);
        idx++;
        setTimeout(step, ms);
      };
      step();
    };
  })();
  async function playYouTubeOnGlobe(youtubeUrl) {
  const res = await fetch(`http://localhost:3000/extract?url=${encodeURIComponent(youtubeUrl)}`);
  const data = await res.json();

  const audio = new Audio();
  audio.crossOrigin = "anonymous";
  audio.src = data.audioUrl;

  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaElementSource(audio);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;

  src.connect(analyser);
  analyser.connect(ctx.destination);

  audio.play();

  startGlobeBeatEngine(analyser);
}


})(); 