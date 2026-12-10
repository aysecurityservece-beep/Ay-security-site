"use strict";
// Small shared helpers for the admin, technician and client screens.
const UI=(()=>{
  const $=s=>document.querySelector(s);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>n==null||n===""||isNaN(n)?"—":"$"+Number(n).toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:2});
  const when=d=>d?new Date(d).toLocaleString("he-IL",{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"}):"";
  const day=d=>d?new Date(d).toLocaleDateString("he-IL"):"";
  function toast(t){const e=document.createElement("div");e.className="toast";e.textContent=t;document.body.appendChild(e);setTimeout(()=>e.remove(),2400)}
  function session(key){
    let token="";try{token=localStorage.getItem(key)||""}catch(e){}
    const s={get token(){return token},set(t){token=t;try{t?localStorage.setItem(key,t):localStorage.removeItem(key)}catch(e){}},onLogout:null};
    s.api=async(path,opt={})=>{
      const isBlob=opt.body instanceof Blob;
      const r=await fetch("/api"+path,{...opt,headers:{...(opt.body&&!isBlob?{"content-type":"application/json"}:{}),...(opt.headers||{}),...(token?{authorization:"Bearer "+token}:{})}});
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
  const waLink=(phone,text)=>"https://wa.me/"+String(phone||"").replace(/\D/g,"").replace(/^(\d{10})$/,"1$1")+"?text="+encodeURIComponent(text);
  // Barcode scanning: native BarcodeDetector (Android Chrome); otherwise the user types or uses a scanner gun.
  async function scanner(videoEl,onCode){
    if(!("BarcodeDetector" in window))return null;
    const det=new BarcodeDetector();const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});
    videoEl.srcObject=stream;await videoEl.play();let stop=false,last="";
    (async function loop(){while(!stop){try{const r=await det.detect(videoEl);if(r[0]&&r[0].rawValue!==last){last=r[0].rawValue;onCode(last)}}catch(e){}await new Promise(r=>setTimeout(r,250))}})();
    return()=>{stop=true;stream.getTracks().forEach(t=>t.stop())};
  }
  return{$,esc,money,when,day,toast,session,openDlg,resizeImage,total,waLink,scanner};
})();
