/* ---- cloud-only storage (added by scripts/patch-tracker.mjs) ---------------
   The account's cloud copy is the single source of truth: nothing is kept in
   localStorage or a file. The app waits for the cloud copy before it starts,
   sends changes back a few seconds after you stop (and when the tab is hidden
   or closed), and every write carries the version it last saw, so a second
   device can never be silently overwritten. */
   
const _hashUser = ((location.hash || "").match(/(?:^#|&)u=([^&]+)/) || [])[1] ? decodeURIComponent(((location.hash || "").match(/(?:^#|&)u=([^&]+)/) || [])[1]) : null;
if (_hashUser) { history.replaceState(null, "", location.pathname + location.search); }
const UKEY = String(_hashUser || window.__USER__ || "anon");

const CLOUD = {
  version:0, serverVersion:0, pending:false, blocked:false, busy:false, failing:false, booted:false,
  lastCode:null,
  timer:null, nag:null, lastSaved:null, lastQuestionsSync:null,
  state(){ return this.blocked ? "paused" : this.failing ? "offline" : this.busy ? "saving" : this.pending ? "pending" : "synced"; },
  paint(){
    const d = document.getElementById("dirtyDot"); if(!d) return;
    const st = this.state();
    d.classList.toggle("ok", st === "synced");
    d.classList.toggle("on", st === "pending" || st === "saving" || st === "offline");
    d.classList.toggle("err", st === "paused");
    d.title = {synced:"Saved to your account", pending:"Changes waiting to save", saving:"Saving…",
               offline:"Offline — will retry", paused:"Sync paused — a newer copy exists"}[st];
  },
  cleanup(){
    ["qlog.backup."+UKEY, "qlog.at."+UKEY, "qlog.ver."+UKEY, "qlog.backup", "qlog.at"].forEach(k=>{
      try{ window.localStorage.removeItem(k); }catch(e){} });
  },
  async load(){
    const ctl = new AbortController(), t = setTimeout(()=>ctl.abort(), 8000);
    try{
      const r = await fetch("/api/state", {cache:"no-store", signal:ctl.signal});
      return r.ok ? await r.json() : null;
    }catch(e){ return null; }
    finally{ clearTimeout(t); }
  },
  touch(){ this.pending = true; this.paint(); this.arm(); },
  arm(ms){
    if(!this.booted) return;
    if(this.blocked){
      if(!this.nag) this.nag = setTimeout(()=>{ this.nag = null; if(this.blocked && veil.hidden) this.conflict(); }, 60000);
      return;
    }
    if(this.timer) return;
    this.timer = setTimeout(()=>{ this.timer = null; this.flushNow(); }, ms || 25000);
  },
  pause(v){ this.serverVersion = v; this.blocked = true; this.paint(); this.conflict(); },
  async flushNow(){
    if(!this.booted || !this.pending || this.blocked || this.busy) return;
    const code = makeCode();
    if(code === this.lastCode){
      this.pending = false; this.paint();
      clearTimeout(this.timer); this.timer = null;
      return;
    }
    clearTimeout(this.timer); this.timer = null;
    this.busy = true; this.pending = false; this.paint();
    let saved = false;
    try{
      const rawJson = JSON.stringify({code, baseVersion:this.version});
      let body = rawJson;
      const headers = {"content-type":"application/json"};
      try {
        const stream = new Blob([rawJson]).stream().pipeThrough(new CompressionStream("gzip"));
        body = await new Response(stream).arrayBuffer();
        headers["content-encoding"] = "gzip";
      } catch(e) {}
      const payloadSize = body instanceof ArrayBuffer ? body.byteLength : body.length;
      const r = await fetch("/api/state", {method:"PUT", headers,
        body, keepalive: payloadSize < 60000});
      if(r.ok){
        this.version = (await r.json()).version;
        this.lastCode = code;
        this.failing = false; this.lastSaved = new Date(); this.cleanup(); saved = true;
      }
      else if(r.status === 409){
        const j = await r.json().catch(()=>({version:0}));
        this.pending = true;
        if(!j.version) this.version = 0; else this.pause(j.version);
      }
      else if(r.status === 401){ this.pending = true; this.failing = true; toast("Signed out — sign in again to keep saving"); }
      else { this.pending = true; this.failing = true; }
    }catch(e){ this.pending = true; this.failing = true; }
    finally{
      this.busy = false;
      this.paint();
      if(saved && !this.pending) this.syncGrindhouse(true);
      if(this.pending && !this.blocked && !this.timer) this.arm(this.failing ? 15000 : 1000);
    }
  },
  retryScreen(){
    return new Promise(res=>{
      const a = document.getElementById("app");
      a.innerHTML = `<div class="panel" style="margin-top:40px;text-align:center">
        <h2>Can't reach your saved progress</h2>
        <p class="sub">Check your connection. Nothing has been changed, and nothing will be saved until it loads.</p>
        <button class="btn primary" id="cbRetry">Try again</button></div>`;
      document.getElementById("cbRetry").onclick = ()=>res();
    });
  },
  /* runs once at start: the app does not draw until the cloud copy is in */
  async boot(){
    let cloud;
    for(;;){ cloud = await this.load(); if(cloud) break; await this.retryScreen(); }
    this.version = cloud.version | 0;
    this.lastCode = cloud.code;
    let src = cloud.code, migrate = false;
    if(!src){                                   /* first sign-in: rescue anything an earlier build kept in this browser */
      const old = LS.get("qlog.backup."+UKEY);
      if(old){ src = old; migrate = true; }
    }
    let unreadable = false;
    if(src){ try{ adoptCode(readCode(src)); }catch(e){ unreadable = true; } }
    if (!location.hash || location.hash === "#/") {
      location.hash = "#/ov";
    }
    this.booted = true;
    if(unreadable){ this.serverVersion = this.version; this.blocked = true; toast("Your saved copy could not be read — saving is paused"); }
    else if(migrate || this.pending){ this.pending = true; this.arm(1500); }   /* pending: a repair ran while loading */
    else this.cleanup();
    this.paint();
    this.syncGrindhouse(true);
    try { setInterval(() => { if(!document.hidden) this.syncGrindhouse(false); }, 300000); } catch(e) {}
  },
  async syncGrindhouse(force = false){
    try {
      if(!this.pending && !this.busy && !this.blocked){
        const studyDay = todayKey();
        const n = Math.min(9999, Object.values(S.stat[studyDay] || {}).reduce((a,b)=>a+b,0));
        const syncKey = studyDay + ":" + n;
        if(this.lastQuestionsSync !== syncKey){
          const questionResponse = await fetch("/api/gh/questions", {
            method:"POST",
            headers:{"content-type":"application/json"},
            body:JSON.stringify({n, btrackerCountSync:true, btrackerVersion:this.version})
          });
          if(questionResponse.ok) this.lastQuestionsSync = syncKey;
          else console.warn("[BTracker] Could not sync daily questions with Grindhouse:", questionResponse.status);
        }
      }
      const onSyncView = location.hash === "#/ov" || location.hash === "#/stats" || location.hash === "#/goals" || (typeof VIEW !== "undefined" && VIEW && (VIEW.name === "ov" || VIEW.name === "stats" || VIEW.name === "goals"));
      if (!force && !onSyncView) return;
      const r = await fetch("/api/gh/sync-overview", { cache: "no-store" });
      if (r.ok) {
        const syncData = await r.json();
        if (Array.isArray(syncData.subjects)) {
          window.__GH_SUBJECTS__ = syncData.subjects;
          if (S && S.x) S.x.ghSubjects = syncData.subjects;
        }
        let addedSessions = 0;
        let updatedSessions = 0;
        if (Array.isArray(syncData.sessions) && Array.isArray(S.log)) {
          const syncedIds = (S.x && S.x.ghSyncedIds) || (S.x.ghSyncedIds = {});
          const ghSubjects = Array.isArray(syncData.subjects) ? syncData.subjects : [];
          const defaultNames = { 0: "Physics", 1: "Chemistry", 2: "Maths" };
          const defaultKeys = { 0: "P", 1: "C", 2: "M" };
          const resolveSubKey = (subId) => {
            const id = Number(subId);
            const subj = ghSubjects.find(x => Number(x.id) === id);
            if (id >= 0 && id <= 2 && (!subj || subj.name === defaultNames[id])) {
              return defaultKeys[id];
            }
            return "gh_" + id;
          };
          for (const gs of syncData.sessions) {
            if (!gs || !gs.id) continue;
            const epochMin = Math.floor(Number(gs.startedAtMs || Date.now()) / 60000);
            const durMin = Math.max(1, Math.round(Number(gs.minutes || 0)));
            const subKey = resolveSubKey(gs.subject);
            if (syncedIds[gs.id]) {
              const existing = S.log.find(l => l[0] === epochMin && l[1] === durMin && l[2] !== subKey);
              if (existing) {
                existing[2] = subKey;
                updatedSessions++;
              }
              continue;
            }
            S.log.push([epochMin, durMin, subKey, ""]);
            syncedIds[gs.id] = 1;
            addedSessions++;
          }
          if (addedSessions > 0 || updatedSessions > 0) {
            S.log.sort((a, b) => a[0] - b[0]);
            markDirty();
          }
        }
        if (syncData.history && S && S.x) {
          S.x.ghHistory = syncData.history;
        }
        window.__GH_SYNC__ = {
          ...syncData,
          todayMinutes: Number(syncData.liveMinutes || 0),
        };
        if(Number.isFinite(syncData.dailyGoalH) && Number.isFinite(syncData.qTarget)){
          const goals = S.goals.day || (S.goals.day = {q:40,h:4,m:0});
          const localGoals = {h:Number(goals.h), q:Number(goals.q)};
          const baseline = S.x.ghGoalsSync;
          const localChanged = baseline &&
            (localGoals.h !== Number(baseline.h) || localGoals.q !== Number(baseline.q));
          const remoteChanged = localGoals.h !== syncData.dailyGoalH || localGoals.q !== syncData.qTarget;
          if(!baseline || localChanged){
            if(localGoals.h < 1 || localGoals.h > 24 || localGoals.q < 1 || localGoals.q > 1000){
              console.warn("[BTracker] Daily goals are outside Grindhouse's supported range; they were not synced.");
            } else {
              const goalResponse = await fetch("/api/gh/me", {
                method:"PATCH",
                headers:{"content-type":"application/json"},
                body:JSON.stringify({dailyGoalH:localGoals.h, qTarget:localGoals.q})
              });
              if(goalResponse.ok){
                const goalData = await goalResponse.json();
                const profile = goalData.profile;
                S.x.ghGoalsSync = {h:profile.dailyGoalH, q:profile.qTarget};
                if(localGoals.h !== profile.dailyGoalH || localGoals.q !== profile.qTarget){
                  goals.h = profile.dailyGoalH;
                  goals.q = profile.qTarget;
                }
                markDirty();
              } else console.warn("[BTracker] Could not sync daily goals with Grindhouse:", goalResponse.status);
            }
          } else if(remoteChanged){
            goals.h = syncData.dailyGoalH;
            goals.q = syncData.qTarget;
            S.x.ghGoalsSync = {h:syncData.dailyGoalH, q:syncData.qTarget};
            markDirty();
          }
        }
        if ((addedSessions > 0 || updatedSessions > 0) && typeof render === "function") {
          render();
        } else if (typeof VIEW !== "undefined" && VIEW && VIEW.name === "stats" && typeof viewStats === "function") {
          viewStats();
        } else if (typeof VIEW !== "undefined" && VIEW && VIEW.name === "goals" && typeof viewGoals === "function") {
          viewGoals();
        } else if (onSyncView && typeof viewOverview === "function") {
          viewOverview();
        }
      } else console.warn("[BTracker] Could not refresh Grindhouse overview:", r.status);
    } catch(e) { console.warn("[BTracker] Grindhouse sync failed:", e); }
  },
  conflict(){
    if(!veil.hidden) return;
    onEsc = ()=>{ CLOUD.arm(); };
    openModal(`<h3>A newer copy is in your account</h3>
      <p>Your progress was saved from another device or tab after this screen loaded. Nothing has been overwritten yet — choose which copy to keep.</p>
      <div class="acts" style="flex-direction:column;align-items:stretch">
        <button class="btn primary" id="cvTake">Use the saved copy (replaces what is on this screen)</button>
        <button class="btn danger" id="cvKeep">Keep this screen and overwrite the saved copy</button>
        <button class="btn" id="cvLater">Decide later (saving stays paused)</button></div>`);
    modal.querySelector("#cvTake").onclick = async ()=>{
      const cur = await CLOUD.load();
      if(!cur || !cur.code){ toast("Could not reach the saved copy — try again"); return; }
      let p; try{ p = readCode(cur.code); }catch(e){ toast("The saved copy could not be read"); return; }
      snapshot("use saved copy");
      adoptCode(p); buildTree();
      CLOUD.version = cur.version | 0; CLOUD.blocked = false; CLOUD.pending = false; CLOUD.paint();
      closeModal(); location.hash = "#/"; render(); toastUndo("Loaded the saved copy");
    };
    modal.querySelector("#cvKeep").onclick = ()=>{
      CLOUD.version = CLOUD.serverVersion; CLOUD.blocked = false; CLOUD.pending = true;
      closeModal(); CLOUD.flushNow(); toast("Overwriting the saved copy with this screen");
    };
    modal.querySelector("#cvLater").onclick = ()=>{ closeModal(); CLOUD.arm(); };
  }
};
document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState === "hidden") CLOUD.flushNow(); });
window.addEventListener("pagehide", ()=>CLOUD.flushNow());
window.addEventListener("online", ()=>CLOUD.flushNow());
/* tell the page around us where to draw the Clerk profile button */
function postSlot(){
  const el = document.getElementById("userSlot");
  if(!el || window.parent === window) return;
  const r = el.getBoundingClientRect();
  window.parent.postMessage({type:"slot", x:Math.round(r.left), y:Math.round(r.top)}, window.location.origin);
}
