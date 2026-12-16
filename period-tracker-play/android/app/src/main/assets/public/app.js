"use strict";
/* Period Tracker — local-first Play build.
   All data lives in this device's localStorage. No account, no server,
   no analytics, no ads. This file makes no network requests. */

const STORAGE_KEY = "period-tracker-play-v1";
const FLOW_OPTIONS = ["none", "spotting", "light", "medium", "heavy"];
const SYMPTOM_OPTIONS = ["Cramps","Back pain","Headache","Bloating","Breast tenderness","Fatigue","Acne","Nausea","Mood swings","Trouble sleeping","Cravings","Spotting"];
const MOOD_OPTIONS = ["Calm","Happy","Sensitive","Irritable","Anxious","Low","Energetic","Tired"];

function defaultState() {
  return {
    profiles: [
      { id: 1, name: "Me", color: "rose", typicalCycleLength: 28, typicalPeriodLength: 5 },
      { id: 2, name: "Daughter", color: "teal", typicalCycleLength: 28, typicalPeriodLength: 5 },
    ],
    logs: [], // {profileId, date, flow, symptoms[], mood, painLevel, medication, note}
  };
}

function loadState(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.profiles) || !Array.isArray(parsed.logs)) return defaultState();
    return parsed;
  } catch (e) { return defaultState(); }
}
function saveState(storage, state) { storage.setItem(STORAGE_KEY, JSON.stringify(state)); }

/* date helpers (local time, YYYY-MM-DD keys) — same as original */
function toKey(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function parseKey(k){const p=k.split("-").map(Number);return new Date(p[0],p[1]-1,p[2]);}
function addDays(k,n){const d=parseKey(k);d.setDate(d.getDate()+n);return toKey(d);}
function diffDays(a,b){return Math.round((parseKey(b)-parseKey(a))/86400000);}
function todayKey(){return toKey(new Date());}
function prettyDate(k){return parseKey(k).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric",year:"numeric"});}

/* cycle math — ported from the original app */
function isPeriodDay(log){return log.flow==="light"||log.flow==="medium"||log.flow==="heavy";}
function computeCycle(profile, logs){
  const periodDays=logs.filter(isPeriodDay).map(l=>l.date).sort();
  const daySet=new Set(periodDays);
  const periodStarts=periodDays.filter(d=>!daySet.has(addDays(d,-1)));
  const cycleLengths=[],periodLengths=[];
  for(let i=1;i<periodStarts.length;i++){const len=diffDays(periodStarts[i-1],periodStarts[i]);if(len>=15&&len<=60)cycleLengths.push(len);}
  for(const s of periodStarts){let len=0,d=s;while(daySet.has(d)){len++;d=addDays(d,1);}if(len)periodLengths.push(len);}
  const avg=(xs,f)=>xs.length?Math.round(xs.reduce((a,b)=>a+b,0)/xs.length):f;
  const avgCycle=avg(cycleLengths,profile.typicalCycleLength);
  const avgPeriod=avg(periodLengths,profile.typicalPeriodLength);
  const lastStart=periodStarts.length?periodStarts[periodStarts.length-1]:null;
  const predictedStarts=[],predictedPeriodDays=new Set();
  if(lastStart){for(let k=1;k<=8;k++){const st=addDays(lastStart,avgCycle*k);predictedStarts.push(st);for(let i=0;i<avgPeriod;i++)predictedPeriodDays.add(addDays(st,i));}}
  const nextStart=predictedStarts[0]||null;
  const ovulationDay=nextStart?addDays(nextStart,-14):null;
  const fertileDays=new Set();
  if(ovulationDay)for(let i=-5;i<=1;i++)fertileDays.add(addDays(ovulationDay,i));
  return {periodStarts,cycleLengths,periodLengths,avgCycle,avgPeriod,lastStart,predictedStarts,predictedPeriodDays,fertileDays,ovulationDay,nextStart};
}

function upsertLog(state, log){
  const i=state.logs.findIndex(l=>l.profileId===log.profileId&&l.date===log.date);
  if(i>=0)state.logs[i]=log;else state.logs.push(log);
  return state;
}
function deleteLog(state, profileId, date){
  state.logs=state.logs.filter(l=>!(l.profileId===profileId&&l.date===date));
  return state;
}

/* ---------- browser UI (skipped under Node tests) ---------- */
if (typeof document !== "undefined") {
  const storage = window.localStorage;
  let state = loadState(storage);
  let selectedId = state.profiles[0].id;
  let tab = "calendar";
  let view = new Date(); view.setDate(1);
  let editingDate = null;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const profile = () => state.profiles.find(p=>p.id===selectedId) || state.profiles[0];
  const logsFor = (id) => state.logs.filter(l=>l.profileId===id);
  const persist = () => saveState(storage, state);

  function render(){
    const p=profile(), cycle=computeCycle(p,logsFor(p.id));
    // profile switcher
    $("#profiles").innerHTML = state.profiles.map(pr=>{
      const c=computeCycle(pr,logsFor(pr.id));
      const sub=c.nextStart?("Next period "+prettyDate(c.nextStart)):c.lastStart?("Last period "+prettyDate(c.lastStart)):"No periods logged yet";
      return `<button class="profile-card ${pr.id===selectedId?"active":""} ${pr.color}" data-profile="${pr.id}" aria-pressed="${pr.id===selectedId}">
        <span class="dot"></span><strong>${esc(pr.name)}</strong><small>${esc(sub)}</small></button>`;
    }).join("");
    document.querySelectorAll("[data-profile]").forEach(b=>b.onclick=()=>{selectedId=Number(b.dataset.profile);render();});
    document.querySelectorAll("[data-tab]").forEach(b=>{b.classList.toggle("active",b.dataset.tab===tab);b.onclick=()=>{tab=b.dataset.tab;render();};});
    const main=$("#main");
    if(tab==="calendar") main.innerHTML=statusHtml(p,cycle)+calendarHtml(p,cycle);
    else if(tab==="patterns") main.innerHTML=patternsHtml(p,cycle);
    else main.innerHTML=settingsHtml();
    wire(p,cycle);
  }

  function statusHtml(p,cycle){
    const today=todayKey(); let big="",head="",sub="";
    if(!cycle.lastStart){head="No periods logged yet";sub=`Log the first day of a period and predictions will appear here, based on a typical ${p.typicalCycleLength}-day cycle until your own pattern builds up.`;}
    else{
      const until=diffDays(today,cycle.nextStart), elapsed=diffDays(cycle.lastStart,today);
      if(until>1){big=String(until);head="days until next period";sub=`Expected ${prettyDate(cycle.nextStart)} · cycle day ${elapsed+1} of about ${cycle.avgCycle}`;}
      else if(until===1){big="1";head="day until next period";sub=`Expected tomorrow, ${prettyDate(cycle.nextStart)}`;}
      else if(until===0){big="Today";head="period expected";sub="If it has started, tap below to log it.";}
      else{big=(-until)+((-until)===1?" day":" days")+" late";head="period is";sub=`It was expected ${prettyDate(cycle.nextStart)}. Cycles vary — log it when it starts.`;}
    }
    return `<section class="card status ${p.color}"><div class="big">${esc(big||"—")}</div>
      <div><h2>${esc(p.name)}'s cycle</h2><p class="dim">${esc(head)}${head?" · ":""}${esc(sub)}</p>
      ${cycle.lastStart?`<p>Last period: ${prettyDate(cycle.lastStart)}<br>Average cycle: ${cycle.avgCycle} days · period: ${cycle.avgPeriod} day${cycle.avgPeriod===1?"":"s"}</p>`:""}
      <button id="log-today" class="primary">Log today</button></div></section>`;
  }

  function calendarHtml(p,cycle){
    const y=view.getFullYear(),m=view.getMonth(),today=todayKey();
    const offset=new Date(y,m,1).getDay(),dim=new Date(y,m+1,0).getDate();
    const myLogs=new Map(logsFor(p.id).map(l=>[l.date,l]));
    const other=state.profiles.find(pr=>pr.id!==p.id);
    const otherCycle=other?computeCycle(other,logsFor(other.id)):null;
    const otherLogs=other?new Map(logsFor(other.id).map(l=>[l.date,l])):new Map();
    let cells="";
    for(let i=0;i<offset;i++)cells+="<span></span>";
    for(let d=1;d<=dim;d++){
      const key=toKey(new Date(y,m,d)),log=myLogs.get(key);
      const logged=log&&isPeriodDay(log),pred=!logged&&cycle.predictedPeriodDays.has(key);
      const spot=log&&log.flow==="spotting",ovu=cycle.ovulationDay===key,fert=cycle.fertileDays.has(key)&&!logged;
      const note=log&&(log.note||log.symptoms.length||log.mood||log.painLevel>0||log.medication);
      const oLog=otherLogs.get(key);
      const oMark=other&&((oLog&&isPeriodDay(oLog))||(otherCycle&&otherCycle.predictedPeriodDays.has(key)));
      const cls=["day",logged?"logged":"",pred?"predicted":"",spot?"spotting":"",ovu?"ovulation":fert?"fertile":"",key===today?"today":""].join(" ");
      cells+=`<button class="${cls}" data-day="${key}" aria-label="${prettyDate(key)}${logged?", period day":""}${pred?", predicted period":""}">${d}<span class="marks">${note?'<i class="note-dot"></i>':""}${oMark?`<i class="other-dot ${other.color}"></i>`:""}</span></button>`;
    }
    const title=view.toLocaleDateString(undefined,{month:"long",year:"numeric"});
    return `<section class="card"><div class="cal-head"><button id="prev">← Prev</button><h2>${title}</h2><button id="next">Next →</button></div>
      <div class="week">${["Su","Mo","Tu","We","Th","Fr","Sa"].map(d=>`<span>${d}</span>`).join("")}</div>
      <div class="grid ${p.color}">${cells}</div>
      <p class="legend dim">Filled = period · dashed = predicted period · green = fertile window / ovulation estimate${other?` · dot = ${esc(other.name)}'s period days`:""}. Tap any day to log or edit it.</p></section>`;
  }

  function patternsHtml(p,cycle){
    const logs=logsFor(p.id);
    if(!cycle.periodStarts.length)return `<section class="card"><h2>${esc(p.name)} — history &amp; patterns</h2><p class="dim">Nothing logged yet. Once you mark period days on the calendar, this page will show cycle history, averages, most common symptoms, and your notes.</p></section>`;
    const counts={};logs.forEach(l=>l.symptoms.forEach(s=>counts[s]=(counts[s]||0)+1));
    const top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5);
    const rows=cycle.periodStarts.map((s,i)=>({s,pl:cycle.periodLengths[i],cl:cycle.periodStarts[i+1]?diffDays(s,cycle.periodStarts[i+1]):null})).reverse();
    const notes=logs.filter(l=>l.note).sort((a,b)=>a.date<b.date?1:-1).slice(0,8);
    return `<section><h2>${esc(p.name)} — history &amp; patterns</h2>
      <div class="stats">
        <div class="card"><small>Average cycle</small><strong>${cycle.avgCycle} days</strong></div>
        <div class="card"><small>Average period</small><strong>${cycle.avgPeriod} day${cycle.avgPeriod===1?"":"s"}</strong></div>
        <div class="card"><small>Periods recorded</small><strong>${cycle.periodStarts.length}</strong></div>
        <div class="card"><small>Days logged</small><strong>${logs.length}</strong></div>
      </div>
      ${top.length?`<div class="card"><h3>Most logged symptoms</h3>${top.map(([s,n])=>`<p class="row"><span>${esc(s)}</span><span>${n}×</span></p>`).join("")}</div>`:""}
      <div class="card"><h3>Past cycles</h3>${rows.map(r=>`<p class="row"><span>${prettyDate(r.s)}</span><span class="dim">${r.pl?r.pl+"-day period":""}${r.cl?" · "+r.cl+"-day cycle":" · most recent"}</span></p>`).join("")}</div>
      ${notes.length?`<div class="card"><h3>Recent notes</h3>${notes.map(l=>`<p><strong>${prettyDate(l.date)}</strong><br><span class="dim">${esc(l.note)}</span></p>`).join("")}</div>`:""}
    </section>`;
  }

  function settingsHtml(){
    return `<section><h2>Profiles &amp; settings</h2>
      ${state.profiles.map(p=>`<div class="card" data-settings="${p.id}">
        <h3><span class="dot ${p.color}"></span> Profile</h3>
        <label>Name<input data-f="name" value="${esc(p.name)}" maxlength="40"></label>
        <div class="two">
          <label>Usual cycle length (days)<input data-f="cycle" type="number" min="15" max="60" value="${p.typicalCycleLength}"></label>
          <label>Usual period length (days)<input data-f="period" type="number" min="1" max="14" value="${p.typicalPeriodLength}"></label>
        </div>
        <p class="dim small">Starting points for predictions — once a couple of cycles are logged, averages from the actual logs take over.</p>
        <button class="primary" data-save-profile="${p.id}">Save profile</button>
        <span class="dim" data-saved="${p.id}"></span></div>`).join("")}
      <div class="card">
        <h3>Your data</h3>
        <p class="dim">Everything is stored only on this phone. There is no account and nothing is sent anywhere. Deleting the app deletes the data.</p>
        <button id="reset-all" class="danger">Delete all data and start over</button>
      </div>
      <div class="card">
        <h3>About &amp; privacy</h3>
        <p class="dim">Predictions are estimates based on the cycles logged here — useful for planning, not medical advice and not a guarantee. This app does not diagnose, treat, or prevent any condition, and fertile-window estimates must not be relied on for contraception or conception decisions. If you have very irregular cycles, severe pain, or bleeding that soaks through protection quickly, please check in with a doctor.</p>
        <p><a href="https://skhahk.github.io/period-tracker-privacy-policy/" target="_blank" rel="noopener">Privacy policy</a></p>
      </div></section>`;
  }

  function openEditor(date){
    editingDate=date;
    const p=profile(),existing=logsFor(p.id).find(l=>l.date===date);
    const d={flow:existing?existing.flow:"none",symptoms:existing?[...existing.symptoms]:[],mood:existing?existing.mood:"",painLevel:existing?existing.painLevel:0,medication:existing?existing.medication:"",note:existing?existing.note:""};
    const chip=(label,sel,attr)=>`<button type="button" class="chip ${sel?"sel":""}" ${attr} aria-pressed="${sel}">${esc(label)}</button>`;
    $("#editor").innerHTML=`<div class="backdrop" id="backdrop"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="Log for ${prettyDate(date)}">
      <div class="sheet-head"><div><small class="${p.color}-text">${esc(p.name)}</small><h2>${prettyDate(date)}</h2></div>
      <button id="close-editor" aria-label="Close">✕</button></div>
      <div class="sheet-body">
        <h3>Flow</h3><div class="chips" id="flow">${FLOW_OPTIONS.map(f=>chip(f[0].toUpperCase()+f.slice(1),d.flow===f,`data-flow="${f}"`)).join("")}</div>
        <p class="dim small">Light, medium or heavy marks a period day. Spotting is tracked separately and doesn't start a new cycle.</p>
        <h3>Symptoms</h3><div class="chips" id="symptoms">${SYMPTOM_OPTIONS.map(s=>chip(s,d.symptoms.includes(s),`data-symptom="${esc(s)}"`)).join("")}</div>
        <h3>Mood</h3><div class="chips" id="mood">${MOOD_OPTIONS.map(m=>chip(m,d.mood===m,`data-mood="${esc(m)}"`)).join("")}</div>
        <label>Pain level: <span id="pain-val">${d.painLevel}</span>/10<input id="pain" type="range" min="0" max="10" step="1" value="${d.painLevel}"></label>
        <label>Medication taken<input id="medication" type="text" value="${esc(d.medication)}" placeholder="e.g. ibuprofen, 1 tablet"></label>
        <label>Notes<textarea id="note" rows="3" placeholder="Anything worth remembering about today…">${esc(d.note)}</textarea></label>
      </div>
      <div class="sheet-foot"><button id="save-day" class="primary">Save day</button>
      ${existing?'<button id="clear-day">Clear entry</button>':""}</div></div>`;
    $("#editor").hidden=false;
    const close=()=>{$("#editor").hidden=true;$("#editor").innerHTML="";editingDate=null;};
    $("#backdrop").onclick=close;$("#close-editor").onclick=close;
    document.querySelectorAll("[data-flow]").forEach(b=>b.onclick=()=>{d.flow=b.dataset.flow;document.querySelectorAll("[data-flow]").forEach(x=>x.classList.toggle("sel",x===b));});
    document.querySelectorAll("[data-symptom]").forEach(b=>b.onclick=()=>{const s=b.dataset.symptom;d.symptoms=d.symptoms.includes(s)?d.symptoms.filter(x=>x!==s):[...d.symptoms,s];b.classList.toggle("sel");});
    document.querySelectorAll("[data-mood]").forEach(b=>b.onclick=()=>{d.mood=d.mood===b.dataset.mood?"":b.dataset.mood;document.querySelectorAll("[data-mood]").forEach(x=>x.classList.toggle("sel",x.dataset.mood===d.mood));});
    $("#pain").oninput=(e)=>{$("#pain-val").textContent=e.target.value;d.painLevel=Number(e.target.value);};
    $("#save-day").onclick=()=>{
      d.medication=$("#medication").value.trim();d.note=$("#note").value.trim();
      upsertLog(state,{profileId:p.id,date,flow:d.flow,symptoms:d.symptoms,mood:d.mood,painLevel:d.painLevel,medication:d.medication,note:d.note});
      persist();close();render();
    };
    const clear=$("#clear-day");if(clear)clear.onclick=()=>{deleteLog(state,p.id,date);persist();close();render();};
  }

  function wire(p,cycle){
    const lt=$("#log-today");if(lt)lt.onclick=()=>openEditor(todayKey());
    const prev=$("#prev"),next=$("#next");
    if(prev)prev.onclick=()=>{view.setMonth(view.getMonth()-1);render();};
    if(next)next.onclick=()=>{view.setMonth(view.getMonth()+1);render();};
    document.querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>openEditor(b.dataset.day));
    document.querySelectorAll("[data-save-profile]").forEach(b=>b.onclick=()=>{
      const box=document.querySelector(`[data-settings="${b.dataset.saveProfile}"]`);
      const pr=state.profiles.find(x=>x.id===Number(b.dataset.saveProfile));
      const name=box.querySelector('[data-f="name"]').value.trim();
      if(name)pr.name=name;
      pr.typicalCycleLength=Math.min(60,Math.max(15,Number(box.querySelector('[data-f="cycle"]').value)||28));
      pr.typicalPeriodLength=Math.min(14,Math.max(1,Number(box.querySelector('[data-f="period"]').value)||5));
      persist();render();
      const s=document.querySelector(`[data-saved="${pr.id}"]`);if(s)s.textContent=" Saved ✓";
    });
    const reset=$("#reset-all");
    if(reset)reset.onclick=()=>{
      if(window.confirm("Delete ALL profiles and logged data on this phone? This cannot be undone.")){
        state=defaultState();selectedId=state.profiles[0].id;persist();render();
      }
    };
  }
  render();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { STORAGE_KEY, defaultState, loadState, saveState, computeCycle, upsertLog, deleteLog, addDays, diffDays, isPeriodDay };
}
