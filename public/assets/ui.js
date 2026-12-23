"use strict";
// Small shared helpers for the admin, technician and client screens.
const UI=(()=>{
  const $=s=>document.querySelector(s);
  // company: AY Security (main) or /t/<slug>/ for other companies
  const TEN=(location.pathname.match(/^\/t\/([a-z0-9-]+)\//)||[])[1]||"";
  const BASE=TEN?"/t/"+TEN:"";
  let BRAND={name:"AY Security",phone:"929-392-8260",logo:"/logo.jpg"};
  if(TEN){const ml=document.querySelector('link[rel="manifest"]');if(ml){const app=/\/admin\//.test(location.pathname)?"admin":"tech";ml.href="/api/manifest?app="+app+"&tenant="+TEN}}
  if(TEN){fetch("/api/brand",{headers:{"x-tenant":TEN}}).then(r=>r.json()).then(b=>{if(b&&b.name){BRAND={...b,ownLogo:b.logo||"",logo:b.logo||initialsLogo(b.name),tenant:TEN};applyBrand()}}).catch(()=>{});
    new MutationObserver(()=>applyBrand()).observe(document.documentElement,{childList:true,subtree:true})}
  // a company without its own logo gets a neutral badge with its initials (never the AY logo)
  const initialsLogo=n=>{const t=String(n||"").split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toUpperCase()||"•";
    return "data:image/svg+xml,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0f2552"/><rect x="2" y="2" width="60" height="60" rx="11" fill="none" stroke="#d4b06a" stroke-width="2"/><text x="32" y="41" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#e0c27e" text-anchor="middle">${t.replace(/[<&>"]/g,"")}</text></svg>`)};
  let ab=false;function applyBrand(){if(!TEN||ab||!BRAND.tenant&&BRAND.name==="AY Security")return;ab=true;
    const logo=BRAND.ownLogo||initialsLogo(BRAND.name),phone=BRAND.phone||"",digits=phone.replace(/\D/g,"").replace(/^(\d{10})$/,"1$1");
    const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
    while((n=w.nextNode())){const v=n.nodeValue;if(!/AY Security|AY SECURITY|929-392-8260|AY ניהול/.test(v))continue;
      n.nodeValue=v.replace(/AY Security Service LLC|AY Security/g,BRAND.name).replace(/AY SECURITY/g,BRAND.name.toUpperCase()).replace(/AY ניהול/g,BRAND.name).replace(/929-392-8260/g,phone)}
    document.querySelectorAll('img[src="/logo.jpg"],img[src="/icons/app-192.png"]').forEach(i=>i.src=logo);
    document.querySelectorAll('a[href^="tel:+19293928260"]').forEach(a=>{if(phone)a.href="tel:+"+digits;else a.hidden=true});
    document.querySelectorAll('a[href^="https://wa.me/13477824972"]').forEach(a=>{if(phone)a.href="https://wa.me/"+digits;else a.hidden=true});
    document.querySelectorAll('a[href="/"]').forEach(a=>a.hidden=true);
    if(/AY Security|AY ניהול/.test(document.title))document.title=document.title.replace(/AY Security|AY ניהול/,BRAND.name);
    setTimeout(()=>ab=false,0)}
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>n==null||n===""||isNaN(n)?"—":"\u2066"+(+n<0?"-":"")+"$"+Math.abs(Number(n)).toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:2})+"\u2069";
  const when=d=>d?new Date(d).toLocaleString("he-IL",{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"}):"";
  const day=d=>d?new Date(d).toLocaleDateString("he-IL"):"";
  function toast(t){const e=document.createElement("div");e.className="toast";e.textContent=t;document.body.appendChild(e);setTimeout(()=>e.remove(),2400)}
  function session(key){
    if(TEN)key+=":"+TEN;
    let token="";try{token=localStorage.getItem(key)||""}catch(e){}
    const s={get token(){return token},set(t){token=t;try{t?localStorage.setItem(key,t):localStorage.removeItem(key)}catch(e){}},onLogout:null};
    s.api=async(path,opt={})=>{
      const isBlob=opt.body instanceof Blob;
      const r=await fetch("/api"+path,{...opt,headers:{...(TEN?{"x-tenant":TEN}:{}),...(opt.body&&!isBlob?{"content-type":"application/json"}:{}),...(opt.headers||{}),...(token?{authorization:"Bearer "+token}:{})}});
      if(r.status===401&&token){s.set("");s.onLogout&&s.onLogout();throw new Error("login")}
      const j=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(j.error||"שגיאה");
      return j};
    s.send=(path,method,data)=>s.api(path,{method,body:JSON.stringify(data)});
    return s;
  }
  function openDlg(html){let d=$("#dlg");if(!d){d=document.createElement("dialog");d.id="dlg";document.body.appendChild(d)}
    d.innerHTML=`<div class="dlg">${html}</div>`;if(!d.open)d.showModal();d.onclick=e=>{if(e.target===d)d.close()};return d}
  function resizeImage(file,max=1400){return new Promise((res,rej)=>{const img=new Image();img.onload=()=>{const k=Math.min(1,max/Math.max(img.width,img.height));const c=document.createElement("canvas");c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);c.toBlob(b=>b?res(b):rej(new Error("image")),"image/jpeg",.85);URL.revokeObjectURL(img.src)};img.onerror=()=>rej(new Error("לא הצלחתי לקרוא את התמונה"));img.src=URL.createObjectURL(file)})}
  const total=d=>(d.items||[]).reduce((s,i)=>s+(+i.qty||0)*(+i.price||0),0)+(+d.labor||0);
  const brandText=t=>!TEN?t:String(t).replaceAll(location.origin+"/tech/",location.origin+BASE+"/tech/").replaceAll(location.origin+"/portal/",location.origin+BASE+"/portal/").replaceAll(location.origin+"/pay/",location.origin+BASE+"/pay/").replace(/AY Security Service LLC|AY Security/g,BRAND.name).replaceAll("929-392-8260",BRAND.phone||"");
  const waLink=(phone,text)=>"https://wa.me/"+String(phone||"").replace(/\D/g,"").replace(/^(\d{10})$/,"1$1")+"?text="+encodeURIComponent(brandText(text));
  // Barcode scanning: native BarcodeDetector (Android Chrome); otherwise the user types or uses a scanner gun.
  async function scanner(videoEl,onCode){
    if(!("BarcodeDetector" in window))return null;
    const det=new BarcodeDetector();const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});
    videoEl.srcObject=stream;await videoEl.play();let stop=false,last="";
    (async function loop(){while(!stop){try{const r=await det.detect(videoEl);if(r[0]&&r[0].rawValue!==last){last=r[0].rawValue;onCode(last)}}catch(e){}await new Promise(r=>setTimeout(r,250))}})();
    return()=>{stop=true;stream.getTracks().forEach(t=>t.stop())};
  }
    // equipment installed at a client: where each camera/device is, model, IP, photo, notes
  const DEV_KINDS=["מצלמה","מקליט NVR/DVR","פאנל אינטרקום","מסך אינטרקום","קודן / קורא כרטיסים","מנעול / לחצן יציאה","רכזת אזעקה","גלאי / מגנט","גלאי עשן / אש","ראוטר / Wi-Fi","מתג PoE","רמקול / מגבר","אחר"];
  const DEV_ICON=k=>({"מצלמה":"📷","מקליט NVR/DVR":"💾","פאנל אינטרקום":"🚪","מסך אינטרקום":"📺","קודן / קורא כרטיסים":"🔢","מנעול / לחצן יציאה":"🔒","רכזת אזעקה":"🚨","גלאי / מגנט":"📡","גלאי עשן / אש":"🔥","ראוטר / Wi-Fi":"📶","מתג PoE":"🔌","רמקול / מגבר":"🔊"}[k]||"🔧");
  const devRow=d=>`<div class="card" data-dev="${d.id}" style="cursor:pointer;display:flex;gap:10px;align-items:center">${d.photo?`<img class="thumb" src="${esc(d.photo)}" alt="">`:`<span class="thumb" style="font-size:24px">${DEV_ICON(d.kind)}</span>`}<div style="flex:1;min-width:0"><b>${DEV_ICON(d.kind)} ${esc(d.location||"ללא מיקום")}</b><div class="meta">${esc(d.kind||"")}${d.model?` · <span dir="ltr">${esc(d.model)}</span>`:""}${d.ip?` · <span dir="ltr">${esc(d.ip)}</span>`:""}</div>${d.user||d.pass?`<div class="meta">🔑 <span dir="ltr">${esc(d.user||"")}${d.pass?" / "+esc(d.pass):""}</span></div>`:""}${d.notes?`<div class="meta">${esc(d.notes)}</div>`:""}</div>${d.status==="bad"?'<span class="pill new">תקול</span>':""}</div>`;
  function devEditor(S,d,onSave){
    const dlg=openDlg(`<h3>${d.id?"עריכת ציוד":"ציוד חדש באתר"}</h3>
    <div class="row" style="align-items:center;gap:12px"><span id="dvp">${d.photo?`<img class="thumb" src="${esc(d.photo)}" alt="">`:'<span class="thumb">אין תמונה</span>'}</span><label class="btn sm">📷 צילום<input type="file" id="dvf" accept="image/*" capture="environment" hidden></label></div>
    <label>סוג<select id="dvk">${DEV_KINDS.map(k=>`<option ${d.kind===k?"selected":""}>${k}</option>`).join("")}</select></label>
    <label>איפה זה נמצא<input id="dvl" value="${esc(d.location)}" placeholder="למשל: כניסה ראשית, חניה, קומה 2 מסדרון"></label>
    <div class="grid2"><label>דגם<input id="dvm" dir="ltr" value="${esc(d.model)}"></label><label>כתובת IP<input id="dvi" dir="ltr" value="${esc(d.ip)}" placeholder="192.168.1.64"></label></div>
    <div class="grid2"><label>שם משתמש<input id="dvu" dir="ltr" autocomplete="off" value="${esc(d.user)}" placeholder="admin"></label><label>סיסמה<input id="dvw" dir="ltr" autocomplete="off" value="${esc(d.pass)}"></label></div>
    <label>הערות (זווית, חיבור, ערוץ במקליט...)<textarea id="dvn">${esc(d.notes)}</textarea></label>
    <label class="check"><input type="checkbox" id="dvb" ${d.status==="bad"?"checked":""}> תקול / צריך טיפול</label>
    <div class="info" id="dvr"></div><div class="row"><button class="btn gold" id="dvs">שמירה</button></div>`);
    let photo=d.photo||"";
    dlg.querySelector("#dvf").onchange=async e=>{const f=e.target.files[0];if(!f)return;dlg.querySelector("#dvr").textContent="מעלה…";try{const r=await S.api("/upload",{method:"POST",headers:{"content-type":"image/jpeg"},body:await resizeImage(f)});photo=r.url;dlg.querySelector("#dvp").innerHTML=`<img class="thumb" src="${esc(photo)}" alt="">`;dlg.querySelector("#dvr").textContent=""}catch(err){dlg.querySelector("#dvr").textContent=err.message}};
    dlg.querySelector("#dvs").onclick=async()=>{const v=id=>dlg.querySelector("#"+id).value;const val={client:d.client,kind:v("dvk"),location:v("dvl").trim(),model:v("dvm").trim(),ip:v("dvi").trim(),user:v("dvu").trim(),pass:v("dvw").trim(),notes:v("dvn"),photo,status:dlg.querySelector("#dvb").checked?"bad":"ok"};
      if(!val.location){dlg.querySelector("#dvr").textContent="כתוב איפה זה נמצא";return}
      try{const r=d.id?await S.send("/devices/"+d.id,"PATCH",val):await S.send("/devices","POST",val);dlg.close();toast("נשמר");onSave&&onSave(r)}catch(err){dlg.querySelector("#dvr").textContent=err.message}};
  }
  /* smart catalog search (model, brand, Hebrew/English words, Hebrew word forms) – used by office and technician apps */
  const SYN={"מצלמ":"camera","מקליט":"nvr dvr recorder","אינטרקום":"intercom panel","פנל":"panel","מסך":"monitor","כבל":"cable","ספק":"power supply","שנאי":"power supply transformer","סוויץ":"switch poe","מתג":"switch","ראוטר":"router","אזעק":"alarm","גלאי":"detector","מנעול":"lock","רמקול":"speaker","מגבר":"amplifier","קורא":"reader","כרטיס":"card","דיסק":"hdd disk"};
  const heStem=w=>w.replace(/(ות|ים|ת|ה)$/,"");
  function prodSearch(list,q,limit=15){const ws=String(q||"").toLowerCase().trim().split(/\s+/).filter(Boolean);if(!ws.length)return[];
    return (list||[]).map(p=>{const h=[p.brand,p.name,p.code,p.desc,p.desc_en,p.cat].join(" ").toLowerCase();let sc=0,miss=0;
      for(const w of ws){const st=heStem(w),syn=Object.entries(SYN).filter(([k])=>st.startsWith(k)||k.startsWith(st)).map(([,v])=>v).join(" ");
        if(h.includes(w))sc+=3;else if(st.length>1&&h.includes(st))sc+=2;else if(syn&&syn.split(" ").some(x=>h.includes(x)))sc+=1;else miss++}
      return miss>Math.floor(ws.length/2)||!sc?null:{p,sc:sc-miss*2+(p.img?0.5:0)}}).filter(Boolean).sort((a,b)=>b.sc-a.sc).slice(0,limit).map(x=>x.p)}
  const shortDesc=p=>(p.desc||p.desc_en||"").split(/[,·]/)[0].trim().slice(0,40);
  const QUICK=["מצלמה","מקליט NVR","מקליט DVR","סוויץ' PoE","ספק כוח","דיסק קשיח","כבל רשת","מסך","אינטרקום"];
  return{prodSearch,shortDesc,QUICK,brandText,DEV_KINDS,devRow,devEditor,$,esc,money,when,day,toast,session,openDlg,resizeImage,total,waLink,scanner,TEN,BASE,get BRAND(){return BRAND}};
})();
