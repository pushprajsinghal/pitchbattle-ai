// ==========================================
// STATE MANAGEMENT
// ==========================================
const state = {
  p1: { name: 'Player 1', side: null, score: 0 },
  p2: { name: 'Player 2', side: null, score: 0 },
  selectedPhase: null,
  gameActive: false,
  isPaused: false,
  timer: 300, // 5 minutes in seconds
  activeEffects: {
    p1: 'Normal',
    p2: 'Normal'
  },
  balls: [],
  blocks: [],
  paddles: {
    p1: { y: 0, w: 15, h: 100, dy: 0 },
    p2: { y: 0, w: 15, h: 100, dy: 0 }
  },
  lastHitBy: null, // 1 or 2
  screenShake: 0
};

// ==========================================
// AUDIO SYSTEM (SYNTHESIZED)
// ==========================================
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  
  if (type === 'paddle') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(300, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.5, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
    osc.start(); osc.stop(audioCtx.currentTime + 0.1);
  } else if (type === 'block') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.5, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
    osc.start(); osc.stop(audioCtx.currentTime + 0.1);
  } else if (type === 'event') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.5);
    gain.gain.setValueAtTime(1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
    osc.start(); osc.stop(audioCtx.currentTime + 0.5);
  } else if (type === 'miss') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(200, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(50, audioCtx.currentTime + 0.3);
    gain.gain.setValueAtTime(1, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    osc.start(); osc.stop(audioCtx.currentTime + 0.3);
  }
}

// Config
const PADDLE_SPEED = 8;
const BALL_BASE_SPEED = 5;
let GAME_LOOP;
let TIMER_INT;
let EVENT_INT;

// ==========================================
// UI NAVIGATION
// ==========================================
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
  
  if (screenId === 'team-select') initTeamSelect();
}

// ==========================================
// TEAM SELECT LOGIC
// ==========================================
async function initTeamSelect() {
  document.getElementById('live-ticker').innerText = `🏏 LIVE: Fetching real match data...`;
  
  try {
    // Fetch REAL live match using CricAPI with user's Key
    const API_KEY = "b54cc5ab-fdb9-489a-9e33-77db3325d7c7";
    const response = await fetch(`https://api.cricapi.com/v1/currentMatches?apikey=${API_KEY}&offset=0`);
    
    if(!response.ok) throw new Error("CricAPI Error");
    const data = await response.json();
    
    if (data.status !== "success" || !data.data || data.data.length === 0) {
        throw new Error("No live matches found in API");
    }
    
    // Prioritize IPL matches, then any live match
    let targetMatch = data.data.find(m => m.matchStarted && (m.name.toUpperCase().includes("IPL") || m.name.toUpperCase().includes("PREMIER LEAGUE"))) 
                      || data.data.find(m => m.matchStarted) 
                      || data.data[0];
    
    let matchString = targetMatch.name;
    if (targetMatch.score && targetMatch.score.length > 0) {
        // Build a score string like: TeamA 150/3 vs TeamB
        const scores = targetMatch.score.map(s => `${s.inning}: ${s.r}/${s.w} (${s.o})`).join(" | ");
        matchString = `🔥 ${targetMatch.name} - ${scores}`;
        // Set initial score tracking
        state.prevLiveScore = { r: targetMatch.score[0].r, w: targetMatch.score[0].w, o: targetMatch.score[0].o };
    }

    document.getElementById('live-ticker').innerText = `🏏 LIVE: ${matchString}`;
    state.liveMatchString = matchString;

  } catch(e) {
    console.error("Live fetch error:", e);
    // Fallback
    const teams = ["CSK 165/4 vs MI", "RCB 210/2 vs KKR", "RR 130/5 vs GT", "DC 180/3 vs PBKS"];
    const t = teams[Math.floor(Math.random()*teams.length)];
    document.getElementById('live-ticker').innerText = `🏏 LIVE: ${t} | Offline Fallback`;
    state.liveMatchString = t;
  }
}

// ---- MULTIPLAYER LOGIC ----
function joinRoom() {
  const code = document.getElementById('room-code').value;
  if(code.length < 4) {
    showToast("⚠️ Please enter a 4-digit room code.");
    return;
  }
  
  document.getElementById('mp-status').innerText = "Connecting...";
  
  // Mock Connection Delay
  setTimeout(() => {
    document.getElementById('mp-status').innerText = `✅ Connected to Room: ${code}`;
    document.getElementById('mp-status').classList.add('connected');
    document.getElementById('p2-name').value = "Friend_" + code;
    showToast(`🌐 Friend connected successfully!`);
    
    // Auto-select something for P2
    selectSide(2, 'bowling');
  }, 1500);
}

function selectSide(playerNum, side) {
  state[`p${playerNum}`].side = side;
  
  // UI Update
  document.getElementById(`p${playerNum}-bat`).classList.remove('selected');
  document.getElementById(`p${playerNum}-bowl`).classList.remove('selected');
  
  if (side === 'batting') {
    document.getElementById(`p${playerNum}-bat`).classList.add('selected');
  } else {
    document.getElementById(`p${playerNum}-bowl`).classList.add('selected');
  }
  
  checkReady();
}

function selectOver(phase) {
  state.selectedPhase = phase;
  
  document.getElementById('ov-powerplay').classList.remove('selected');
  document.getElementById('ov-middle').classList.remove('selected');
  document.getElementById('ov-death').classList.remove('selected');
  
  document.getElementById(`ov-${phase}`).classList.add('selected');
  
  checkReady();
}

function checkReady() {
  const btn = document.getElementById('btn-play');
  if (state.p1.side && state.p2.side && state.selectedPhase) {
    btn.style.opacity = '1';
    btn.style.pointerEvents = 'auto';
  } else {
    btn.style.opacity = '0.5';
    btn.style.pointerEvents = 'none';
  }
}

// Init run
checkReady();

// ==========================================
// START GAME
// ==========================================
function startGame() {
  state.p1.name = document.getElementById('p1-name').value || 'Player 1';
  state.p2.name = document.getElementById('p2-name').value || 'Player 2';
  
  showScreen('game-screen');
  initGameUI();
  initCanvas();
  
  // Show countdown
  const cdOverlay = document.getElementById('countdown-ov');
  const cdNum = document.getElementById('cd-num');
  cdOverlay.style.display = 'flex';
  
  let count = 3;
  cdNum.innerText = count;
  
  const cdInt = setInterval(() => {
    count--;
    if (count > 0) {
      cdNum.innerText = count;
    } else if (count === 0) {
      cdNum.innerText = "BATTLE!";
    } else {
      clearInterval(cdInt);
      cdOverlay.style.display = 'none';
      startMatch();
    }
  }, 1000);
}

function initGameUI() {
  // Scoreboard
  document.getElementById('sb-p1').innerText = state.p1.name;
  document.getElementById('sb-p2').innerText = state.p2.name;
  document.getElementById('sd-p1').innerText = state.p1.side;
  document.getElementById('sd-p2').innerText = state.p2.side;
  document.getElementById('sb-phase').innerText = state.selectedPhase.toUpperCase();
  
  // Real live match data in AI panel
  document.getElementById('lb-teams').innerText = state.liveMatchString || "Live Cricket";
  
  // Effects board
  document.getElementById('eff-p1-name').innerText = state.p1.name;
  document.getElementById('eff-p2-name').innerText = state.p2.name;
  
  // Chat
  const select = document.getElementById('chat-who');
  select.innerHTML = `<option value="1">${state.p1.name}</option><option value="2">${state.p2.name}</option>`;
}

// ==========================================
// CANVAS ENGINE
// ==========================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

function initCanvas() {
  // Make it responsive but fixed ratio is better
  canvas.width = 800;
  canvas.height = 600;
  
  // Reset objects
  state.paddles.p1.y = canvas.height/2 - state.paddles.p1.h/2;
  state.paddles.p2.y = canvas.height/2 - state.paddles.p2.h/2;
  
  state.balls = [{
    x: canvas.width/2,
    y: canvas.height/2,
    dx: BALL_BASE_SPEED * (Math.random() > 0.5 ? 1 : -1),
    dy: BALL_BASE_SPEED * (Math.random() > 0.5 ? 1 : -1),
    r: 8,
    speedMult: 1,
    history: []
  }];
  
  state.blocks = [];
  createBlocks();
  
  state.p1.score = 0;
  state.p2.score = 0;
  updateScoreUI();
}

function createBlocks() {
  state.blocks = []; // Clear old blocks
  // Create a denser center grid of blocks
  const rows = 12; // More rows
  const cols = 6;  // More columns
  const bw = 30;
  const bh = 35;
  const padding = 8;
  const offsetX = canvas.width/2 - ((cols*(bw+padding))/2);
  const offsetY = 40;
  
  for(let r=0; r<rows; r++) {
    for(let c=0; c<cols; c++) {
      state.blocks.push({
        x: offsetX + c*(bw+padding),
        y: offsetY + r*(bh+padding),
        w: bw,
        h: bh,
        active: true,
        color: `hsl(${Math.random()*360}, 80%, 60%)`
      });
    }
  }
}

// Keys
const keys = { w:false, s:false, ArrowUp:false, ArrowDown:false };
window.addEventListener('keydown', e => {
  if (keys.hasOwnProperty(e.key)) keys[e.key] = true;
  if (e.key.toLowerCase() === 'p') {
    if (state.gameActive) togglePause();
  }
});
window.addEventListener('keyup', e => {
  if (keys.hasOwnProperty(e.key)) keys[e.key] = false;
});

function startMatch() {
  state.gameActive = true;
  state.isPaused = false;
  GAME_LOOP = requestAnimationFrame(update);
  
  TIMER_INT = setInterval(() => {
    if(!state.isPaused) {
      state.timer--;
      const m = Math.floor(state.timer/60).toString().padStart(2,'0');
      const s = (state.timer%60).toString().padStart(2,'0');
      document.getElementById('sb-timer').innerText = `${m}:${s}`;
      if(state.timer <= 0) endGame();
    }
  }, 1000);
  
  // Start mock events
  startMockEvents();
}

function togglePause() {
  state.isPaused = !state.isPaused;
  document.getElementById('pause-ov').style.display = state.isPaused ? 'flex' : 'none';
  if (!state.isPaused) GAME_LOOP = requestAnimationFrame(update);
}
function resumeGame() { togglePause(); }

function update() {
  if (!state.gameActive || state.isPaused) return;
  
  movePaddles();
  moveBalls();
  draw();
  
  GAME_LOOP = requestAnimationFrame(update);
}

function movePaddles() {
  // P1
  if (keys.w && state.paddles.p1.y > 0) state.paddles.p1.y -= PADDLE_SPEED;
  if (keys.s && state.paddles.p1.y < canvas.height - state.paddles.p1.h) state.paddles.p1.y += PADDLE_SPEED;
  
  // P2
  if (keys.ArrowUp && state.paddles.p2.y > 0) state.paddles.p2.y -= PADDLE_SPEED;
  if (keys.ArrowDown && state.paddles.p2.y < canvas.height - state.paddles.p2.h) state.paddles.p2.y += PADDLE_SPEED;
}

function moveBalls() {
  state.balls.forEach(ball => {
    // Record history for trail
    ball.history.push({x: ball.x, y: ball.y});
    if (ball.history.length > 15) ball.history.shift();

    ball.x += ball.dx * ball.speedMult;
    ball.y += ball.dy * ball.speedMult;
    
    // Top/Bottom bounce
    if (ball.y - ball.r < 0 || ball.y + ball.r > canvas.height) {
      ball.dy *= -1;
      playSound('paddle');
    }
    
    // Left/Right out of bounds (Paddle Miss)
    if (ball.x < -30) {
      // P1 missed, P2 gets 5 points
      state.p2.score += 5;
      resetBall(ball);
      updateScoreUI();
      triggerAIRoast(state.p1.name);
      playSound('miss');
      state.screenShake = 20;
    } else if (ball.x > canvas.width + 30) {
      // P2 missed, P1 gets 5 points
      state.p1.score += 5;
      resetBall(ball);
      updateScoreUI();
      triggerAIRoast(state.p2.name);
      playSound('miss');
      state.screenShake = 20;
    }
    
    // Paddle Collisions
    // P1
    if (ball.x - ball.r < 30 + state.paddles.p1.w && ball.y > state.paddles.p1.y && ball.y < state.paddles.p1.y + state.paddles.p1.h) {
      ball.dx = Math.abs(ball.dx) + 0.2; // Speed up slightly on hit
      ball.dy += (ball.y - (state.paddles.p1.y + state.paddles.p1.h/2)) * 0.1; // Add English based on hit position
      state.lastHitBy = 1;
      createSparks(ball.x, ball.y, '#00f0ff');
      playSound('paddle');
      state.screenShake = 3;
    }
    // P2
    if (ball.x + ball.r > canvas.width - 30 - state.paddles.p2.w && ball.y > state.paddles.p2.y && ball.y < state.paddles.p2.y + state.paddles.p2.h) {
      ball.dx = -Math.abs(ball.dx) - 0.2; // Speed up slightly on hit
      ball.dy += (ball.y - (state.paddles.p2.y + state.paddles.p2.h/2)) * 0.1; // Add English
      state.lastHitBy = 2;
      createSparks(ball.x, ball.y, '#ff0055');
      playSound('paddle');
      state.screenShake = 3;
    }
    
    // Block Collisions
    state.blocks.forEach(b => {
      if(b.active) {
        if(ball.x + ball.r > b.x && ball.x - ball.r < b.x + b.w &&
           ball.y + ball.r > b.y && ball.y - ball.r < b.y + b.h) {
          b.active = false;
          ball.dx *= -1;
          createSparks(b.x + b.w/2, b.y + b.h/2, b.color);
          playSound('block');
          state.screenShake = 8;
          
          if(state.lastHitBy === 1) state.p1.score += 10;
          if(state.lastHitBy === 2) state.p2.score += 10;
          updateScoreUI();
          
          // Continuous Wave System
          const activeBlocks = state.blocks.filter(blk => blk.active).length;
          if(activeBlocks === 0) {
            createBlocks(); // Respawn!
            playSound('event');
            state.screenShake = 20;
            showToast("🌊 WAVE CLEARED! NEXT WAVE!");
          }
        }
      }
    });
  });
}

function resetBall(ball) {
  ball.x = canvas.width/2;
  ball.y = canvas.height/2;
  ball.dx = BALL_BASE_SPEED * (Math.random() > 0.5 ? 1 : -1);
  ball.dy = BALL_BASE_SPEED * (Math.random() > 0.5 ? 1 : -1);
  ball.speedMult = 1;
  ball.history = [];
}

let sparks = [];
function createSparks(x, y, color) {
  for(let i=0; i<10; i++) {
    sparks.push({
      x, y,
      vx: (Math.random()-0.5)*10,
      vy: (Math.random()-0.5)*10,
      life: 1,
      color
    });
  }
}

function draw() {
  // Clear
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Screen Shake Application
  ctx.save();
  if (state.screenShake > 0) {
    const dx = (Math.random() - 0.5) * state.screenShake;
    const dy = (Math.random() - 0.5) * state.screenShake;
    ctx.translate(dx, dy);
    state.screenShake *= 0.85;
    if (state.screenShake < 0.5) state.screenShake = 0;
  }
  
  // Center line
  ctx.setLineDash([10, 15]);
  ctx.beginPath();
  ctx.moveTo(canvas.width/2, 0);
  ctx.lineTo(canvas.width/2, canvas.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.stroke();
  ctx.setLineDash([]);
  
  // Paddles
  ctx.fillStyle = '#00f0ff';
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 15;
  ctx.fillRect(30, state.paddles.p1.y, state.paddles.p1.w, state.paddles.p1.h);
  // Paddle inner highlight
  ctx.fillStyle = '#fff';
  ctx.shadowBlur = 0;
  ctx.fillRect(35, state.paddles.p1.y + 5, 5, state.paddles.p1.h - 10);
  
  ctx.fillStyle = '#ff0055';
  ctx.shadowColor = '#ff0055';
  ctx.shadowBlur = 15;
  ctx.fillRect(canvas.width - 30 - state.paddles.p2.w, state.paddles.p2.y, state.paddles.p2.w, state.paddles.p2.h);
  // Paddle inner highlight
  ctx.fillStyle = '#fff';
  ctx.shadowBlur = 0;
  ctx.fillRect(canvas.width - 30 - state.paddles.p2.w + 5, state.paddles.p2.y + 5, 5, state.paddles.p2.h - 10);
  
  // Blocks
  state.blocks.forEach(b => {
    if(b.active) {
      // Base Block
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      
      // Glass/Highlight overlay
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(b.x, b.y, b.w, 4); // Top highlight
      ctx.fillRect(b.x, b.y, 4, b.h); // Left highlight
      
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
  });
  
  // Balls
  state.balls.forEach(ball => {
    // Ball Trail
    if (ball.history && ball.history.length > 0) {
      ctx.beginPath();
      for (let i = 0; i < ball.history.length; i++) {
        const pt = ball.history[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
      ctx.lineWidth = ball.r * 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    
    // Solid Ball
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI*2);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 20;
    ctx.fill();
  });
  
  // Sparks
  ctx.shadowBlur = 5;
  for(let i=sparks.length-1; i>=0; i--) {
    let s = sparks[i];
    s.x += s.vx;
    s.y += s.vy;
    s.life -= 0.05;
    if(s.life <= 0) {
      sparks.splice(i, 1);
    } else {
      ctx.globalAlpha = s.life;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.fillRect(s.x, s.y, 4, 4);
      ctx.globalAlpha = 1;
    }
  }
  
  ctx.restore(); // Restore context so screen shake doesn't affect UI outside
}

function updateScoreUI() {
  document.getElementById('sc-p1').innerText = state.p1.score;
  document.getElementById('sc-p2').innerText = state.p2.score;
}

// ==========================================
// MATCH EVENTS & EFFECTS (CORE LOGIC)
// ==========================================
const MOCK_EVENTS = [
  { type: 'six', icon: '6️⃣', text: 'SIX RUNS!', raw: 'SIX' },
  { type: 'four', icon: '4️⃣', text: 'BOUNDARY!', raw: 'FOUR' },
  { type: 'wicket', icon: '🔴', text: 'WICKET!', raw: 'WICKET' },
  { type: 'dot', icon: '⚫', text: 'DOT BALL', raw: 'DOT' }
];

let livePollInterval;
async function pollLiveMatch() {
  if (!state.gameActive || state.isPaused) return;
  try {
    const API_KEY = "b54cc5ab-fdb9-489a-9e33-77db3325d7c7";
    const response = await fetch(`https://api.cricapi.com/v1/currentMatches?apikey=${API_KEY}&offset=0`);
    if(!response.ok) return;
    const data = await response.json();
    
    let targetMatch = data.data.find(m => m.matchStarted && (m.name.toUpperCase().includes("IPL") || m.name.toUpperCase().includes("PREMIER LEAGUE"))) 
                      || data.data.find(m => m.matchStarted);
                      
    if (!targetMatch || !targetMatch.score || targetMatch.score.length === 0) return;

    const latestScore = targetMatch.score[0];
    const currentRuns = latestScore.r;
    const currentWickets = latestScore.w;
    
    // Update AI Panel Live String
    const scores = targetMatch.score.map(s => `${s.inning}: ${s.r}/${s.w} (${s.o})`).join(" | ");
    state.liveMatchString = `🔥 ${targetMatch.name} - ${scores}`;
    if(document.getElementById('lb-teams')) {
       document.getElementById('lb-teams').innerText = state.liveMatchString;
    }

    // Detect changes and trigger real events
    if (state.prevLiveScore) {
      let rDiff = currentRuns - state.prevLiveScore.r;
      let wDiff = currentWickets - state.prevLiveScore.w;

      let evType = null;
      let evText = null;

      if (wDiff > 0) {
          evType = "wicket"; evText = "WICKET FELL IN LIVE MATCH!";
      } else if (rDiff >= 6) {
          evType = "six"; evText = "MASSIVE SIX IN LIVE MATCH!";
      } else if (rDiff >= 4) {
          evType = "four"; evText = "FOUR RUNS IN LIVE MATCH!";
      } else if (rDiff === 0 && latestScore.o > state.prevLiveScore.o) {
          evType = "dot"; evText = "DOT BALL IN LIVE MATCH!";
      }

      if (evType) {
          playSound('event');
          state.screenShake = 30;
          document.getElementById('lb-event').innerText = `🔥 REAL IPL ALERT: ${evText}`;
          showToast(`📡 IPL REAL EVENT: ${evText}`);
          
          applyEffects(1, state.p1.side, evType);
          applyEffects(2, state.p2.side, evType);
          
          const msg = `<div class="ai-bubble-wrap"><div class="ai-bubble">🏏 ${evText} - Physics changed!</div></div>`;
          addMsgToDom(document.getElementById('ai-msgs'), msg);
          speakText(`Real match event! ${evText}`);
      }
    }
    
    state.prevLiveScore = { r: currentRuns, w: currentWickets, o: latestScore.o };
    
  } catch(e) {
    console.error("Polling error", e);
  }
}

function startMockEvents() {
  // Start real live polling every 45 seconds (to save API limits)
  livePollInterval = setInterval(pollLiveMatch, 45000);

  // Trigger mock event every 20-30 seconds as fallback/filler
  function scheduleNext() {
    if(!state.gameActive) return;
    const delay = Math.random() * 10000 + 20000; // Slower mock events now
    EVENT_INT = setTimeout(() => {
      if(!state.isPaused) triggerMatchEvent();
      scheduleNext();
    }, delay);
  }
  scheduleNext();
}

function triggerMatchEvent() {
  const ev = MOCK_EVENTS[Math.floor(Math.random() * MOCK_EVENTS.length)];
  
  // Play event sound & huge screen shake
  playSound('event');
  state.screenShake = 30;
  
  // Update AI Panel Live box
  document.getElementById('lb-event').innerText = `🔥 ${ev.text}`;
  
  // Update Feed
  const feed = document.getElementById('ev-feed');
  feed.innerHTML = `<div class="ev-item">${ev.icon} <strong>${ev.raw}</strong> on the last ball!</div>` + feed.innerHTML;
  
  // Flash Overlay
  const flash = document.getElementById('event-flash');
  document.getElementById('fl-icon').innerText = ev.icon;
  document.getElementById('fl-text').innerText = ev.text;
  flash.classList.add('show');
  setTimeout(() => flash.classList.remove('show'), 2000);
  
  // AI Commentary
  generateAICommentary(ev);
  
  // Apply Game Mechanics based on Sides
  applyEffects(1, state.p1.side, ev.type);
  applyEffects(2, state.p2.side, ev.type);
}

function applyEffects(pNum, side, evType) {
  let effect = 'Normal';
  let badgeClass = '';
  
  if (side === 'batting') {
    if (evType === 'six') effect = 'Triple Ball';
    if (evType === 'four') effect = 'Slow Ball';
    if (evType === 'wicket') effect = 'Fast Ball';
  } else if (side === 'bowling') {
    if (evType === 'wicket') effect = 'Triple Ball';
    if (evType === 'dot') effect = 'Slow Ball';
    if (evType === 'six') effect = 'Fast Ball';
  }
  
  // Apply globally to the ball (since they share the canvas, effects apply to the environment)
  // To make it feel balanced, we just change the balls array based on the latest effect
  if (effect === 'Triple Ball') {
    badgeClass = 'triple';
    // If less than 3 balls, spawn more
    while(state.balls.length < 3) {
      let b = Object.assign({}, state.balls[0]);
      b.dx *= -1;
      b.dy *= (Math.random()>0.5?1:-1);
      state.balls.push(b);
    }
    showToast(`🟢 TRIPLE BALL MULTIPLIER ACTIVE!`);
  } 
  else if (effect === 'Slow Ball') {
    badgeClass = 'slow';
    state.balls.forEach(b => b.speedMult = 0.5);
    showToast(`🔵 BALL SPEED REDUCED!`);
  }
  else if (effect === 'Fast Ball') {
    badgeClass = 'fast';
    state.balls.forEach(b => b.speedMult = 1.8);
    showToast(`🔴 FAST BALL - HARD MODE!`);
  }
  else {
    // Reset to normal if a dot ball happens while batting, etc.
    state.balls.forEach(b => b.speedMult = 1);
    state.balls.splice(1); // Keep only 1 ball
  }
  
  // Update UI Badge
  const badge = document.getElementById(`eff-p${pNum}`);
  badge.innerText = effect;
  badge.className = `eff-badge ${badgeClass}`;
}

// ==========================================
// AI COACH SYSTEM (REAL AI + VOICE + ROAST)
// ==========================================
let GEMINI_API_KEY = "AIzaSyAwd_GTjUjPtfOqsTpn6vT1M7yLkFumrwI";

let lastRoastTime = 0;
async function triggerAIRoast(missedPlayerName) {
  if (!GEMINI_API_KEY) return;
  // Cooldown of 15 seconds so it doesn't spam too much
  if (Date.now() - lastRoastTime < 15000) return;
  lastRoastTime = Date.now();

  const msgs = document.getElementById('ai-msgs');
  const typingId = 'typing-' + Date.now();
  addMsgToDom(msgs, `<div class="ai-bubble-wrap" id="${typingId}"><div class="ai-bubble">🤖 Roasting... 🔥</div></div>`);

  const context = `You are a funny AI commentator. ${missedPlayerName} just missed the ball in a friendly block-breaker game. Tease them playfully in exactly 1 short sentence. Use Hinglish and funny emojis (like 🤣, 🤦‍♂️). Keep it very lighthearted, friendly, and completely safe. MUST BE UNIQUE AND DIFFERENT. Random Seed: ${Math.random()}`;

  try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: context }] }] })
      });
      const data = await response.json();
      
      if (!data.candidates || !data.candidates[0].content) {
          console.error("AI Error:", data);
          throw new Error("Response blocked");
      }
      
      let roastText = data.candidates[0].content.parts[0].text;
      document.getElementById(typingId).innerHTML = `<div class="ai-bubble" style="background:rgba(255,0,85,0.2); border-color:#ff0055;">💀 ${roastText}</div>`;
      msgs.scrollTop = msgs.scrollHeight;
      speakText(roastText);
  } catch(e) {
      const fbs = [
        "Bhai thoda dhyaan se khel! 🤣",
        "Aise khelega toh haar jayega pakka! 🤦‍♂️",
        "Lagta hai ball dikhi nahi tujhe! 😂",
        "Arre yaar, itna aasan catch chhod diya! 💀",
        "Focus kar bhai, focus! 🧐"
      ];
      let msg = fbs[Math.floor(Math.random() * fbs.length)];
      document.getElementById(typingId).innerHTML = `<div class="ai-bubble" style="background:rgba(255,0,85,0.2); border-color:#ff0055;">💀 ${msg}</div>`;
  }
}

function generateAICommentary(ev) {
  const msgs = document.getElementById('ai-msgs');
  let txt = "";
  
  if(ev.type === 'six') txt = "Kya shot tha! Sixer! Game me Triple ball chance! Aggressive khelo!";
  if(ev.type === 'wicket') txt = "Oh ho, Wicket gir gaya! Game mechanics badal gaye hain, dhyaan se!";
  if(ev.type === 'four') txt = "Boundary! Slow ball aayegi, control karna easy hai ab.";
  if(ev.type === 'dot') txt = "Dot ball... Pressure build ho raha hai.";
  
  addMsgToDom(msgs, `<div class="ai-bubble-wrap"><div class="ai-bubble">🤖 ${txt}</div></div>`);
  // Hata diya auto-speech taaki background events baar-baar na bolen
}

async function sendAI(textOverride = null) {
  const inp = document.getElementById('ai-input');
  const userText = textOverride || inp.value;
  if(!userText.trim()) return;
  
  const msgs = document.getElementById('ai-msgs');
  
  // User question bubble
  addMsgToDom(msgs, `<div class="ai-bubble-wrap" style="justify-content:flex-end"><div class="ai-bubble" style="background:rgba(255,255,255,0.1);color:#fff">${userText}</div></div>`);
  
  if(!textOverride) inp.value = '';
  
  // Show typing indicator
  const typingId = 'typing-' + Date.now();
  addMsgToDom(msgs, `<div class="ai-bubble-wrap" id="${typingId}"><div class="ai-bubble">🤖 Soch raha hoon... ⏳</div></div>`);

  if (!GEMINI_API_KEY) {
      document.getElementById(typingId).innerHTML = `<div class="ai-bubble">🤖 Mere paas Gemini API key nahi hai! 😢 API Key daalo phir baat karte hain!</div>`;
      return;
  }

  // Context for AI
  const context = `You are 'PitchBattle Coach', an energetic AI cricket coach and commentator. 
🔥 LIVE CRICKET MATCH DATA: "${state.liveMatchString || 'No live match right now'}"
Game State: Current Phase is ${state.selectedPhase || 'Not Started'}. Player 1 (${state.p1.name}) Score is ${state.p1.score}, Player 2 (${state.p2.name}) Score is ${state.p2.score}.

Instructions:
1. If the user asks "kya ho raha hai match mein" or anything about the live match, you MUST tell them the LIVE CRICKET MATCH DATA above in a fun, exciting way.
2. If they ask about the block breaker game strategy, guide them.
3. Reply strictly in 'Hinglish' (Hindi written in English alphabet) mixed with English. Keep it 1-2 sentences. Be funny and use emojis.
User says: "${userText}"`;

  try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
              contents: [{ parts: [{ text: context }] }]
          })
      });
      const data = await response.json();
      let aiText = data.candidates[0].content.parts[0].text;
      
      document.getElementById(typingId).innerHTML = `<div class="ai-bubble">🤖 ${aiText}</div>`;
      msgs.scrollTop = msgs.scrollHeight;
      
      // Speak the response out loud
      speakText(aiText);
      
  } catch(e) {
      document.getElementById(typingId).innerHTML = `<div class="ai-bubble">🤖 Network Error yaar! Connection check karo.</div>`;
  }
}

// ---- VOICE RECOGNITION (Live Baat) ----
let recognition;
if ('webkitSpeechRecognition' in window) {
    recognition = new webkitSpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'hi-IN'; // Listen in Hindi/Hinglish
    
    recognition.onresult = function(event) {
        const transcript = event.results[0][0].transcript;
        document.getElementById('ai-input').value = transcript;
        sendAI(transcript);
        document.getElementById('ai-mic').classList.remove('active');
        voiceActive = false;
    };
    recognition.onerror = function(e) {
        showToast("🎙️ Voice Error: " + e.error);
        document.getElementById('ai-mic').classList.remove('active');
        voiceActive = false;
    };
    recognition.onend = function() {
        document.getElementById('ai-mic').classList.remove('active');
        voiceActive = false;
    }
}

let voiceActive = false;
function toggleVoice() {
  if(!recognition) {
      showToast("⚠️ Tumhara browser voice input support nahi karta (Use Chrome).");
      return;
  }
  voiceActive = !voiceActive;
  const btn = document.getElementById('ai-mic');
  if(voiceActive) {
    btn.classList.add('active');
    showToast("🎙️ Bolna shuru karo... (Listening)");
    recognition.start();
  } else {
    btn.classList.remove('active');
    recognition.stop();
  }
}

// ---- TEXT TO SPEECH (Live Reply) ----
function speakText(text) {
    if (!window.speechSynthesis) return;
    
    // Purani aawaz ko roko agar wo bol raha hai
    window.speechSynthesis.cancel();
    
    // Remove emojis for better pronunciation
    const cleanText = text.replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '');
    
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'hi-IN'; // Speak in Indian accent
    utterance.rate = 1.1;     // Slightly fast and energetic
    utterance.pitch = 1.2;
    window.speechSynthesis.speak(utterance);
}

// ==========================================
// CHAT & EMOJIS
// ==========================================
function sendChat() {
  const inp = document.getElementById('chat-inp');
  if(!inp.value.trim()) return;
  
  const who = document.getElementById('chat-who').value;
  const msgs = document.getElementById('chat-msgs');
  
  const name = who === "1" ? state.p1.name : state.p2.name;
  const pClass = who === "1" ? "p1" : "p2";
  
  const html = `
    <div class="chat-bubble-wrap ${pClass}">
      <div class="c-name">${name}</div>
      <div class="c-text">${inp.value}</div>
    </div>
  `;
  addMsgToDom(msgs, html);
  inp.value = '';
}

async function autoRoastFriend() {
  if (!GEMINI_API_KEY) return;
  const who = document.getElementById('chat-who').value; // 1 or 2
  const myName = who === "1" ? state.p1.name : state.p2.name;
  const oppName = who === "1" ? state.p2.name : state.p1.name;
  const myScore = who === "1" ? state.p1.score : state.p2.score;
  const oppScore = who === "1" ? state.p2.score : state.p1.score;

  const inp = document.getElementById('chat-inp');
  inp.value = "Generating savage roast... ⏳";
  
  const context = `You are playing a friendly 1v1 game. You are ${myName} (Score: ${myScore}). You are playing against your friend ${oppName} (Score: ${oppScore}). Generate EXACTLY ONE sentence of funny, friendly trash talk against ${oppName}. Write in completely informal Hinglish. Use 1-2 funny emojis. Keep it very playful and safe. MUST BE UNIQUE AND DIFFERENT. Random Seed: ${Math.random()}`;

  try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: context }] }] })
      });
      const data = await response.json();
      
      if (!data.candidates || !data.candidates[0].content) {
          console.error("AI Error:", data);
          throw new Error("Response blocked");
      }
      
      let roastText = data.candidates[0].content.parts[0].text.trim();
      inp.value = roastText;
      sendChat(); // Auto send it
  } catch(e) {
      const fbs = [
        `Bhai ${oppName}, tu toh gaya aaj! 🤣`,
        `Score dekh apna ${oppName}, sharam kar! 💀`,
        `Tere bas ki baat nahi hai ${oppName}! 😂`,
        `Lagta hai bachcha khel raha hai saamne! 👶`,
        `Haar maan le ${oppName}, time bachega! 😆`
      ];
      inp.value = fbs[Math.floor(Math.random() * fbs.length)];
      sendChat(); // Fallback auto send
  }
}

function quickEmoji(emo) {
  const who = document.getElementById('chat-who').value;
  const msgs = document.getElementById('chat-msgs');
  const pClass = who === "1" ? "p1" : "p2";
  
  const html = `
    <div class="chat-bubble-wrap ${pClass}">
      <div class="c-text" style="font-size:2rem; background:transparent; border:none; padding:0">${emo}</div>
    </div>
  `;
  addMsgToDom(msgs, html);
  
  // Visual spawn on canvas
  spawnFloatingEmoji(emo);
}

function spawnFloatingEmoji(emo) {
  const ov = document.getElementById('emoji-bomb-ov');
  const el = document.createElement('div');
  el.className = 'floating-emoji';
  el.innerText = emo;
  el.style.left = Math.random() * 80 + 10 + '%';
  ov.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function emojiBomb() {
  const emojis = ['😂','🔥','💀','😎','💥'];
  for(let i=0; i<20; i++) {
    setTimeout(() => {
      spawnFloatingEmoji(emojis[Math.floor(Math.random()*emojis.length)]);
    }, i * 100);
  }
}

function addMsgToDom(container, html) {
  container.innerHTML += html;
  container.scrollTop = container.scrollHeight;
}

// ==========================================
// UTILS & ENDGAME
// ==========================================
function showToast(msg) {
  const t = document.getElementById('toast');
  t.innerText = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

function confirmQuit() {
  document.getElementById('quit-modal').style.display = 'flex';
}
function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}
function quitGame() {
  closeModal('quit-modal');
  endGame();
}

function endGame() {
  state.gameActive = false;
  cancelAnimationFrame(GAME_LOOP);
  clearInterval(TIMER_INT);
  clearTimeout(EVENT_INT);
  
  showScreen('game-over');
  
  document.getElementById('go-p1n').innerText = state.p1.name;
  document.getElementById('go-p1s').innerText = state.p1.score;
  document.getElementById('go-p2n').innerText = state.p2.name;
  document.getElementById('go-p2s').innerText = state.p2.score;
  
  let winnerText = "It's a Tie!";
  if(state.p1.score > state.p2.score) winnerText = `🏆 ${state.p1.name} Wins!`;
  if(state.p2.score > state.p1.score) winnerText = `🏆 ${state.p2.name} Wins!`;
  
  document.getElementById('go-winner').innerText = winnerText;
  
  document.getElementById('go-stats').innerHTML = `
    Phase Played: <strong>${state.selectedPhase.toUpperCase()}</strong><br/>
    Total Time: <strong>${Math.floor((300 - state.timer)/60)}m ${(300 - state.timer)%60}s</strong>
  `;
}

function playAgain() {
  showScreen('team-select');
  // Reset states
  state.p1.side = null;
  state.p2.side = null;
  state.selectedPhase = null;
  state.timer = 300;
  
  document.querySelectorAll('.side-btn').forEach(b => b.classList.remove('selected'));
  document.querySelectorAll('.over-btn').forEach(b => b.classList.remove('selected'));
  checkReady();
}
