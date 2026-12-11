"use strict";
// Small shared helpers for the admin, technician and client screens.
const UI=(()=>{
  const $=s=>document.querySelector(s);
  // company: AY Security (main) or /t/<slug>/ for other companies
  const TEN=(location.pathname.match(/^\/t\/([a-z0-9-]+)\//)||[])[1]||"";
  const BASE=TEN?"/t/"+TEN:"";
  let BRAND={name:"AY Security",phone:"929-392-8260",logo:"/logo.jpg"};
  if(TEN){fetch("/api/brand",{headers:{"x-tenant":TEN}}).then(r=>r.json()).then(b=>{if(b&&b.name){BRAND={...b,logo:b.logo||"/icons/app-192.png"};applyBrand()}}).catch(()=>{});
    new MutationObserver(()=>applyBrand()).observe(document.documentElement,{childList:true,subtree:true})}
  let ab=false;function applyBrand(){if(!TEN||ab)return;ab=true;
    document.querySelectorAll(".top b,.login h2").forEach(e=>{if(/AY SECURITY|AY Security/i.test(e.textContent))e.textContent=e.textContent.replace(/AY SECURITY/g,BRAND.name.toUpperCase()).replace(/AY Security/g,BRAND.name)});
    document.querySelectorAll('img[src="/logo.jpg"]').forEach(i=>i.src=BRAND.logo);
    document.querySelectorAll('a[href="/"]').forEach(a=>a.hidden=true);
    if(/AY Security/.test(document.title))document.title=document.title.replace("AY Security",BRAND.name);
    setTimeout(()=>ab=false,0)}
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>n==null||n===""||isNaN(n)?"—":"$"+Number(n).toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:2});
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
  return{$,esc,money,when,day,toast,session,openDlg,resizeImage,total,waLink,scanner,TEN,BASE,get BRAND(){return BRAND}};
})();
