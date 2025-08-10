
// Simple SRS with Leitner boxes using localStorage
const STATE_KEY = "engPhrases_state_v1";
const PHRASES_URL = "phrases.json";
let phrases = [];
let queue = [];
let mode = "flashcard";
let current = null;
let progress = { done: 0, total: 0 };
let state = {
  boxes: {}, // id -> box (1..5)
  history: {}, // id -> {last: ISO, times: n}
  streak: 0,
  lastDay: null,
  dailyGoal: 15,
};

function loadState(){
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if(raw){ state = JSON.parse(raw); }
  } catch(e){ console.warn(e); }
  // init daily goal
  const sel = document.getElementById("dailyGoal");
  sel.value = String(state.dailyGoal || 15);
  sel.addEventListener("change", ()=>{
    state.dailyGoal = parseInt(sel.value,10);
    saveState();
    newDay();
  });
}
function saveState(){
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}
function todayStr(){
  const d = new Date();
  return d.toISOString().slice(0,10);
}
function updateStreak(increment=false){
  const today = todayStr();
  if(!state.lastDay){
    state.streak = increment ? 1 : 0;
  } else {
    // if consecutive day
    const last = new Date(state.lastDay);
    const now = new Date(today);
    const diff = (now - last) / (1000*60*60*24);
    if(diff === 1 && increment) state.streak += 1;
    else if(diff > 1 && increment) state.streak = 1;
  }
  if(increment) state.lastDay = today;
  document.getElementById("streakCount").textContent = state.streak || 0;
  saveState();
}

async function loadPhrases(){
  try {
    const res = await fetch(PHRASES_URL);
    const data = await res.json();
    phrases = data;
  } catch(e){
    console.warn("Failed to load phrases.json", e);
    phrases = [];
  }
  if(!phrases || phrases.length === 0){
    phrases = [{id:1, english:"Hello!", portuguese:"Olá!"}];
  }
}

function pickDailyQueue(){
  // choose N items, prioritizing lower boxes (harder)
  const goal = state.dailyGoal || 15;
  const withBox = phrases.map(p => ({...p, box: state.boxes[p.id] || 1 }));
  withBox.sort((a,b)=> (a.box - b.box) || (a.id - b.id));
  queue = withBox.slice(0, goal);
  progress.done = 0;
  progress.total = queue.length;
}

function showProgress(){
  const el = document.getElementById("progress");
  el.textContent = `Progress: ${progress.done}/${progress.total} · Mode: ${mode}`;
}

function nextCard(){
  if(queue.length === 0){
    document.getElementById("summary").classList.remove("hidden");
    document.getElementById("summary").innerHTML = `<h3>Daily session complete 🎉</h3>
      <p>You trained ${progress.total} phrases. Come back tomorrow!</p>`;
    updateStreak(true);
    document.getElementById("trainer").classList.add("hidden");
    return;
  }
  current = queue[0];
  document.getElementById("trainer").classList.remove("hidden");
  document.getElementById("summary").classList.add("hidden");
  document.getElementById("front").textContent = current.english;
  document.getElementById("back").textContent = current.portuguese;
  document.getElementById("back").classList.add("hidden");
  document.getElementById("typeArea").classList.toggle("hidden", mode!=="type");
  document.getElementById("mcArea").classList.toggle("hidden", mode!=="mc");
  document.getElementById("listenArea").classList.toggle("hidden", mode!=="listen");
  if(mode==="type"){
    document.getElementById("typeInput").value = "";
    document.getElementById("typeFeedback").textContent = "";
  }
  if(mode==="mc"){
    renderMC();
  }
  showProgress();
}

function reveal(){
  document.getElementById("back").classList.toggle("hidden");
}

function rate(score){
  // score: again (0), good (1), easy (2)
  const id = current.id;
  const box = state.boxes[id] || 1;
  let nextBox = box;
  if(score===0) nextBox = Math.max(1, box - 1);
  if(score===1) nextBox = Math.min(5, box + 0);
  if(score===2) nextBox = Math.min(5, box + 1);
  state.boxes[id] = nextBox;
  state.history[id] = { last: new Date().toISOString(), times: (state.history[id]?.times||0)+1 };
  saveState();
  // move current to end / remove
  queue.shift();
  queue.push(current); // spaced repetition within session
  progress.done += 1;
  if(progress.done >= progress.total){
    queue = [];
  }
  nextCard();
}

function setMode(m){
  mode = m;
  nextCard();
}

function renderMC(){
  const opts = [current.portuguese];
  while(opts.length < 4){
    const rand = phrases[Math.floor(Math.random()*phrases.length)].portuguese;
    if(!opts.includes(rand)) opts.push(rand);
  }
  for(let i=opts.length-1; i>0; i--){
    const j = Math.floor(Math.random()*(i+1));
    [opts[i], opts[j]] = [opts[j], opts[i]];
  }
  const wrap = document.getElementById("mcOptions");
  wrap.innerHTML = "";
  opts.forEach(o=>{
    const btn = document.createElement("button");
    btn.textContent = o;
    btn.onclick = ()=>{
      document.getElementById("mcFeedback").textContent = 
        (o===current.portuguese) ? "✅ Correct!" : `❌ Incorrect. Answer: ${current.portuguese}`;
    };
    wrap.appendChild(btn);
  });
}

function speak(text){
  if(!("speechSynthesis" in window)){ alert("Speech not supported in this browser."); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function shadow(seconds=5){
  speak(current.english);
  setTimeout(()=>{
    // silent window to shadow
    alert("Shadow now for " + seconds + " seconds. Press OK when done.");
  }, 1200);
}

async function importCSV(file){
  const text = await file.text();
  const rows = text.split(/\r?\n/).map(r=>r.split(","));
  const header = rows.shift();
  const idIdx = header.findIndex(h=>h.trim().toLowerCase()==="id");
  const enIdx = header.findIndex(h=>h.trim().toLowerCase()==="english");
  const ptIdx = header.findIndex(h=>h.trim().toLowerCase()==="portuguese");
  const imported = [];
  rows.forEach(r=>{
    const id = parseInt((r[idIdx]||"").trim(), 10);
    const en = (r[enIdx]||"").trim();
    const pt = (r[ptIdx]||"").trim();
    if(id && en){
      imported.push({id, english: en, portuguese: pt});
    }
  });
  imported.sort((a,b)=>a.id-b.id);
  phrases = imported;
  // Overwrite phrases.json in localStorage cache
  localStorage.setItem("phrases_json_backup", JSON.stringify(phrases));
  alert("Imported " + phrases.length + " phrases.");
  newDay();
}

function newDay(){
  pickDailyQueue();
  document.getElementById("trainer").classList.remove("hidden");
  document.getElementById("summary").classList.add("hidden");
  nextCard();
}

// UI bindings
document.addEventListener("DOMContentLoaded", async ()=>{
  loadState();
  document.getElementById("resetDay").onclick = newDay;
  document.querySelectorAll(".modeBtn").forEach(btn=>{
    btn.onclick = ()=> setMode(btn.dataset.mode);
  });
  document.getElementById("showBtn").onclick = reveal;
  document.getElementById("againBtn").onclick = ()=>rate(0);
  document.getElementById("goodBtn").onclick = ()=>rate(1);
  document.getElementById("easyBtn").onclick = ()=>rate(2);
  document.getElementById("checkBtn").onclick = ()=>{
    const val = document.getElementById("typeInput").value.trim().toLowerCase();
    const ans = (current.portuguese||"").trim().toLowerCase();
    const fb = document.getElementById("typeFeedback");
    if(!ans){ fb.textContent = "Reference translation empty. You can fill it in CSV later."; return; }
    fb.textContent = (val===ans) ? "✅ Correct!" : `❌ ${current.portuguese}`;
  };
  document.getElementById("speakBtn").onclick = ()=> speak(current.english);
  document.getElementById("shadowBtn").onclick = ()=> shadow(5);
  document.getElementById("importCsvBtn").onclick = ()=> document.getElementById("csvFileInput").click();
  document.getElementById("csvFileInput").addEventListener("change", (e)=>{
    if(e.target.files && e.target.files[0]) importCSV(e.target.files[0]);
  });

  await loadPhrases();
  // if we have a backup phrases in localStorage, use it (after first import)
  const backup = localStorage.getItem("phrases_json_backup");
  if(backup){ try{ phrases = JSON.parse(backup) || phrases; }catch(e){} }
  newDay();
  document.getElementById("streakCount").textContent = state.streak || 0;
});
