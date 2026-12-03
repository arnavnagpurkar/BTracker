// Turns original/tracker.html into the version served by the app:
//   cloud-only storage, Clerk profile-button slot, new look.
// Fails loudly if an expected line is missing, so a mismatch can never ship silently.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = path.join(root, process.argv[2] || "original/tracker.html");
const snip = (n) => fs.readFileSync(path.join(root, "scripts/snippets", n), "utf8");

if (!fs.existsSync(input)) {
  console.error(`\n✖ Could not find ${path.relative(root, input)}.\n  Save your original HTML file there, then run again.\n`);
  process.exit(1);
}

let html = fs.readFileSync(input, "utf8").replace(/\r\n/g, "\n");
if (html.includes("CLOUD.touch()")) {
  console.error("✖ That file already contains the patch. Use your un-patched original.");
  process.exit(1);
}

// split/join instead of String.replace so "$" in snippets is never treated as a pattern
function edit(label, find, replace, expected = 1) {
  const n = html.split(find).length - 1;
  if (n !== expected) {
    console.error(`\n✖ Patch step "${label}": expected ${expected} match(es), found ${n}.\n  Looking for: ${find.slice(0, 90)}\n`);
    process.exit(1);
  }
  html = html.split(find).join(replace);
}

// Like edit(), but changes only the first match; for markup that also appears later in the file.
function editFirst(label, find, replace) {
  const i = html.indexOf(find);
  if (i < 0) {
    console.error(`\n✖ Patch step "${label}": expected a match, found none.\n  Looking for: ${find.slice(0, 90)}\n`);
    process.exit(1);
  }
  html = html.slice(0, i) + replace + html.slice(i + find.length);
}

// 1. cloud helper, defined before anything calls markDirty()
edit("cloud helper", "let saveTimer=null, lastAuto=null;", snip("cloud.js") + "\nlet saveTimer=null, lastAuto=null;");

// 2. every change schedules a cloud save; the browser-storage autosave is switched off
edit("markDirty hook", "S.dirty = true;", "S.dirty = true; CLOUD.touch();");
edit("no local autosave timer", "saveTimer = setTimeout(autoSave, 700);", "saveTimer = null;");
edit("no local autosave", "function autoSave(){", "function autoSave(){ return; /* cloud-only */");

// 3. start(): wait for the account's saved copy before drawing anything
edit("async start", "(function start(){", "(async function start(){");
edit("boot", "if(backup){ try{ adoptCode(readCode(backup)); }catch(e){} }", "await CLOUD.boot();");

// 3b. the one-time "what's new" notice remembers it was seen in the account, not in this browser
edit("notice check", 'if(LS.get("qlog.update2Seen")) return;', "if(S.x.seenUpdate2) return;");
edit("notice flag", 'LS.set("qlog.update2Seen", "1");', "S.x.seenUpdate2 = 1; markDirty();");

// 4. warn only if there is something not yet in the cloud
//    (S.dirty is never cleared in the cloud build, so it can't decide this)
edit("leave check", 'if(S.dirty) return "unsaved";', 'if(CLOUD.pending || CLOUD.busy) return "unsaved";');
edit("leave text",
  `unsaved: storageWorks() ? "Your latest changes haven't been saved as a code or file yet. They're kept in this browser for now, but save a copy before you close the app."\n                   : "This browser isn't letting the app store anything, so your changes exist only on this page. Save them as a code or file before you close it."`,
  `unsaved: "Your latest changes haven't reached your account yet. Keep this page open for a moment, or press Sync now."`);

// 5. top bar: Grindhouse button, "Sync" button plus an empty slot where the Clerk profile picture is drawn
edit("sync button + profile slot",
  '<button class="tool" id="openSave"><span class="dot" id="dirtyDot"></span>Save</button>',
  '<a href="/grindhouse" target="_top" class="gh-topbar-link" id="openGrindhouse" title="Enter Grindhouse — Social JEE Study Tracker"><span class="gh-flame">🔥</span><span class="gh-label">Grindhouse</span></a>\n    <button class="tool" id="openSave"><span class="dot" id="dirtyDot"></span>Sync</button>\n    <div id="userSlot" aria-hidden="true"></div>');
edit("report slot position",
  'function sizeTopbar(){ document.documentElement.style.setProperty("--topbar-h", document.querySelector(".topbar").offsetHeight+"px"); }',
  'function sizeTopbar(){ document.documentElement.style.setProperty("--topbar-h", document.querySelector(".topbar").offsetHeight+"px"); if(typeof postSlot==="function") postSlot(); }');
edit("home text",
  "Everything is kept in this page and backed up in this browser as you work. Press <strong>Save</strong> to take a code or a text file with you.",
  "Everything is saved to your account as you work — sign in on any device and pick up where you left off.");

// 5b. sync overview numbers (time today, questions, streak) with Grindhouse
edit("ovDayTotals sync with Grindhouse",
  'function ovDayTotals(k){\n  const min = S.log.filter(l=>dayKey(new Date(l[0]*60000))===k).reduce((a,l)=>a+l[1],0);\n  const q = Object.values(S.stat[k]||{}).reduce((a,b)=>a+b,0);\n  return {min, q};\n}',
  'function ovDayTotals(k){\n  let min = S.log.filter(l=>dayKey(new Date(l[0]*60000))===k).reduce((a,l)=>a+l[1],0);\n  let q = Object.values(S.stat[k]||{}).reduce((a,b)=>a+b,0);\n  if(window.__GH_SYNC__){\n    const gh = window.__GH_SYNC__;\n    if(k === todayKey() || k === gh.currentStudyDay){\n      min += (gh.todayMinutes || 0);\n      q += (gh.todayQuestions || 0);\n    } else if(gh.history && gh.history[k]){\n      min += (gh.history[k].min || 0);\n      q += (gh.history[k].q || 0);\n    }\n  }\n  return {min, q};\n}');
edit("avoid double-counting Grindhouse questions",
  'q += (gh.todayQuestions || 0);',
  'q = Math.max(q, gh.todayQuestions || 0);');
edit("avoid double-counting historical questions",
  'q += (gh.history[k].q || 0);',
  'q = Math.max(q, gh.history[k].q || 0);');

edit("ovStreak sync with Grindhouse",
  'while(active(dayKey(d)) && guard++ < 3650){ n++; d.setDate(d.getDate()-1); }\n  return n;',
  'while(active(dayKey(d)) && guard++ < 3650){ n++; d.setDate(d.getDate()-1); }\n  if(window.__GH_SYNC__ && typeof window.__GH_SYNC__.streak === "number"){ n = Math.max(n, window.__GH_SYNC__.streak); }\n  return n;');

// 5c. remove study log from sidebar and redirect route to overview
edit("remove study log from sidebar",
  '["#/study","Study log","◷","study"],',
  '');

edit("redirect study route to overview",
  'if(r.s==="study"){ VIEW={name:"study"}; setAccent(null); paintTabs(); fab.hidden=true; return viewStudy(); }',
  'if(r.s==="study"){ location.replace("#/ov"); return; }');

// 6. new cloud-save dialog (declared last, so it replaces the old Save dialog)
edit("save dialog", "</script>\n</body>",
  snip("save-modal.js") +
  '\nwindow.addEventListener("load", postSlot);\ntry{ new ResizeObserver(postSlot).observe(document.querySelector(".topbar")); }catch(e){}\nif(document.fonts && document.fonts.ready) document.fonts.ready.then(postSlot);\n</script>\n</body>');

// 7. look and feel
edit("css", "@media (prefers-reduced-motion:reduce){*{transition:none!important}}",
  "@media (prefers-reduced-motion:reduce){*{transition:none!important}}" + snip("theme.css"));
// Only the page's own <head>: newer trackers embed a second full HTML document (the
// Asymptote viewer, inside a <script type="text/x-asymptote">) with its own charset tag.
editFirst("font", '<meta charset="utf-8">',
  '<meta charset="utf-8">\n<link rel="prefetch" href="/grindhouse">\n<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">');
  
fs.mkdirSync(path.join(root, "lib"), { recursive: true });
fs.mkdirSync(path.join(root, "patched"), { recursive: true });
fs.writeFileSync(path.join(root, "lib/tracker.generated.ts"), `// generated — do not edit\nconst html: string = ${JSON.stringify(html)};\nexport default html;\n`);
fs.writeFileSync(path.join(root, "patched/tracker.html"), html);
console.log(`✔ Patched ${path.relative(root, input)} → lib/tracker.generated.ts (${Math.round(html.length / 1024)} KB)`);
