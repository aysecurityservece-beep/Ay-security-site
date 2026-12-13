const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c,x="")=>R.push(`${c?"✅":"❌"} ${n}${x?" — "+x:""}`);
(async()=>{const b=await chromium.launch();const errs=[];
const mk=async(w=390)=>{const p=await b.newPage({viewport:{width:w,height:844}});p.on('pageerror',e=>errs.push(p.url()+" "+e.message));p.on('dialog',d=>d.accept());await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());return p};
const api=async(p,path,method="GET",data,tok)=>p.evaluate(async([path,method,data,tok])=>{const r=await fetch("/api"+path,{method,headers:{"content-type":"application/json",...(tok?{authorization:"Bearer "+tok}:{})},body:data?JSON.stringify(data):undefined});return {s:r.status,j:await r.json().catch(()=>null)}},[path,method,data,tok]);
const pop=async(p,fn)=>{const [w]=await Promise.all([p.waitForEvent("popup",{timeout:4000}).catch(()=>null),fn()]);if(!w)return "";const u=w.url();await w.close().catch(()=>{});return u};
const ad=await mk(1200);await ad.goto(B+"/admin/");await ad.waitForTimeout(500);
let r=await api(ad,"/login","POST",{setup:true,password:"Test12345"});const AT=r.j.token;
const D=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
const c1=(await api(ad,"/clients","POST",{name:"Warranty Guy",phone:"7185550301",installed:D(-350)},AT)).j;
const c2=(await api(ad,"/clients","POST",{name:"Plan Guy",phone:"7185550302",plan:"plus",subscription:"50",planStart:D(-340),planEnd:D(20)},AT)).j;
const c3=(await api(ad,"/clients","POST",{name:"New Guy",phone:"7185550303"},AT)).j;
await api(ad,"/inventory","POST",{name:"Provision 4MP Dome",qty:1,min:5},AT);
await api(ad,"/orders","POST",{supplier:"ENS Security",phone:"6315550000",status:"received",items:[]},AT);
await ad.evaluate(t=>localStorage.setItem("ay-admin",t),AT);await ad.reload();await ad.waitForTimeout(1500);
const h=await ad.locator("#main").innerText();
ok("בית: חוזי שירות + הכנסה חודשית",h.includes("חוזי שירות: 1")&&h.includes("$50"));
ok("בית: חוזה שנגמר בקרוב עם חידוש",await ad.locator(`[data-renew="${c2.id}"]`).count()===1);
ok("בית: אחריות נגמרת",await ad.locator(`[data-war="${c1.id}"]`).count()===1);
ok("בית: מלאי נמוך – הזמנה מהספק",await ad.locator("#hlow").count()===1);
await ad.screenshot({path:"/tmp/shots/home2.png",fullPage:true});
await ad.locator(`[data-war="${c1.id}"]`).click();await ad.waitForTimeout(800);
let cl=(await api(ad,"/clients","GET",null,AT)).j;ok("אחריות: נרשם שנשלחה הודעה",!!cl.find(x=>x.id===c1.id).warrantyNotified);
ok("אחריות: הכרטיס נעלם אחרי שליחה",await ad.locator(`[data-war="${c1.id}"]`).count()===0);
// order from low stock
await ad.click("#hlow");await ad.waitForTimeout(500);
ok("הזמנה: הפריט עם הכמות החסרה (9)",(await ad.locator("dialog").innerText()).includes("Provision 4MP Dome"));
ok("הזמנה: טלפון הספק מולא לבד",(await ad.locator("#op").inputValue())==="6315550000");
await ad.click("#osend");await ad.waitForTimeout(1200);
const ords=(await api(ad,"/orders","GET",null,AT)).j;ok("הזמנה חדשה נשמרה ונשלחה",ords.some(o=>o.status==="sent"&&o.items.length===1&&+o.items[0].qty===9),JSON.stringify(ords.map(o=>o.items)));
// contract on client editor
await ad.evaluate(id=>{go("clients")},null);await ad.waitForTimeout(400);
await ad.evaluate(id=>editClient(id),c3.id).catch(()=>{});await ad.waitForTimeout(400);
if(!await ad.locator("#cpl").count()){ok("עריכת לקוח נפתחה",false)}else{
await ad.selectOption("#cpl","premium");
ok("בחירת תוכנית ממלאת מחיר וביקור",(await ad.inputValue("#cs"))==="80"&&(await ad.inputValue("#cme"))==="1"&&!!(await ad.inputValue("#cpe")));
await ad.screenshot({path:"/tmp/shots/plan.png"});
const u=await pop(ad,()=>ad.click("#offer"));
await ad.click("#sv");await ad.waitForTimeout(800);
cl=(await api(ad,"/clients","GET",null,AT)).j;const n=cl.find(x=>x.id===c3.id);ok("חוזה נשמר ללקוח",n.plan==="premium"&&n.planEnd&&n.maintEvery==="1",JSON.stringify({p:n.plan,e:n.planEnd,m:n.maintEvery}));}
// warranty auto start on install finish
const tech=(await api(ad,"/techs","POST",{name:"Yossi",phone:"3475550111",pin:"1111"},AT)).j;
const job=(await api(ad,"/tickets","POST",{client:c3.id,title:"התקנת מצלמות",status:"open",tech:tech.id},AT)).j;
const tp=await mk();await tp.goto(B+"/tech/");r=await api(tp,"/login/tech","POST",{phone:"3475550111",pin:"1111"});const TT=r.j.token;
await api(tp,"/jobs/"+job.id,"PATCH",{event:"start"},TT);await api(tp,"/jobs/"+job.id,"PATCH",{event:"finish"},TT);
cl=(await api(ad,"/clients","GET",null,AT)).j;ok("סיום התקנה מתחיל אחריות (תאריך התקנה)",cl.find(x=>x.id===c3.id).installed===new Date().toISOString().slice(0,10));
console.log(R.join("\n"));console.log(errs.length?"PAGE ERRORS:\n"+errs.join("\n"):"no page errors");await b.close()})().catch(e=>{console.log(R.join("\n"));console.log("CRASH",e.message);process.exit(1)});
