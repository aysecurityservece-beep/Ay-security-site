const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c,x="")=>R.push(`${c?"✅":"❌"} ${n}${x?" — "+x:""}`);
(async()=>{const b=await chromium.launch();const errs=[];
const mk=async(w=390)=>{const p=await b.newPage({viewport:{width:w,height:844}});p.on('pageerror',e=>errs.push(p.url()+" "+e.message));p.on('dialog',d=>d.accept());await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());return p};
const api=async(p,path,method="GET",data,tok)=>p.evaluate(async([path,method,data,tok])=>{const r=await fetch("/api"+path,{method,headers:{"content-type":"application/json",...(tok?{authorization:"Bearer "+tok}:{})},body:data?JSON.stringify(data):undefined});return {s:r.status,j:await r.json().catch(()=>null)}},[path,method,data,tok]);
const ad=await mk(1200);await ad.goto(B+"/admin/");await ad.waitForTimeout(500);
let r=await api(ad,"/login","POST",{setup:true,password:"Test12345"});const AT=r.j.token;
await api(ad,"/company","POST",{review:"https://g.page/r/AYTEST/review"},AT);
const tech=(await api(ad,"/techs","POST",{name:"Yossi",phone:"3475550111",pin:"1111",payType:"job",payRate:"80"},AT)).j;
const tech2=(await api(ad,"/techs","POST",{name:"Dudi",phone:"3475550333",pin:"3333",payType:"hour",payRate:"30"},AT)).j;
const cl=(await api(ad,"/clients","POST",{name:"Moshe Klein",phone:"7185550101",address:"1300 50th St, Brooklyn, NY"},AT)).j;
const cl2=(await api(ad,"/clients","POST",{name:"Chaim Weiss",phone:"7185550202",address:"5 Main St, Monsey"},AT)).j;
// old finished job for history
const old=(await api(ad,"/tickets","POST",{client:cl.id,title:"התקנת מקליט",status:"done",tech:tech.id,work:"הותקן מקליט 8 ערוצים",photos:["/img/logo.jpg"],finishedAt:new Date().toISOString()},AT)).j;
await api(ad,"/devices","POST",{client:cl.id,kind:"מקליט NVR/DVR",location:"ארון חשמל",model:"NVR5-8",ip:"192.168.1.20",user:"admin",pass:"Ay12345!"},AT);
const today=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const tom=new Date(Date.now()+864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const job=(await api(ad,"/tickets","POST",{client:cl.id,title:"מצלמה בכניסה",status:"open",tech:tech.id,visit:today+"T10:00"},AT)).j;
const jobT=(await api(ad,"/tickets","POST",{client:cl2.id,title:"התקנת אינטרקום",status:"open",tech:tech2.id,visit:tom+"T09:00"},AT)).j;
// office home: tomorrow reminder
await ad.evaluate(t=>localStorage.setItem("ay-admin",t),AT);await ad.reload();await ad.waitForTimeout(1200);
ok("כרטיס 'ביקורים מחר – תזכורת' בבית",await ad.locator("text=ביקורים מחר").count()>0);
const [pop]=await Promise.all([ad.waitForEvent("popup").catch(()=>null),ad.locator(`[data-rmd="${jobT.id}"]`).click()]);
ok("תזכורת פותחת וואטסאפ ללקוח",!!pop&&decodeURIComponent(pop.url()).includes("Reminder"),pop&&pop.url().slice(0,60));
await ad.waitForTimeout(600);let tk=(await api(ad,"/tickets","GET",null,AT)).j;ok("נרשם שהתזכורת נשלחה",!!tk.find(x=>x.id===jobT.id).reminded);
ok("אחרי שליחה מסומן ✓ נשלח",await ad.locator("text=✓ נשלח").count()>0);
// tech app
const tp=await mk();await tp.goto(B+"/tech/");await tp.waitForTimeout(500);
await tp.fill("#ph","347-555-0111");await tp.fill("#pin","1111");await tp.click("button[type=submit]");await tp.waitForTimeout(1500);
const TT=await tp.evaluate(()=>localStorage.getItem("ay-tech"));
r=await api(tp,"/me","GET",null,TT);const mj=r.j.jobs.find(x=>x.id===job.id);
ok("הטכנאי מקבל היסטוריה של הלקוח",mj.history.length===1&&mj.history[0].work.includes("8 ערוצים"));ok("קישור ביקורת מגיע לאפליקציה",r.j.co.review.includes("AYTEST"));
await tp.locator(`[data-j="${job.id}"] [data-hs]`).first().click().catch(async()=>{await tp.locator(".hero [data-open]").click();await tp.waitForTimeout(300);await tp.locator(`[data-j="${job.id}"] [data-hs]`).first().click()});
await tp.waitForTimeout(800);
ok("היסטוריה: ציוד עם IP וסיסמה",await tp.locator("dialog >> text=Ay12345!").count()>0&&await tp.locator("dialog >> text=192.168.1.20").count()>0);
ok("היסטוריה: עבודה קודמת",await tp.locator("dialog >> text=הותקן מקליט 8 ערוצים").count()>0);
await tp.screenshot({path:"/tmp/shots/history.png"});
await tp.evaluate(()=>document.querySelector("dialog").close());
for(const ev of["travel","arrived","start"])await api(tp,"/jobs/"+job.id,"PATCH",{event:ev},TT);
// make start 2 hours ago is not possible via api; finish via UI
await tp.reload();await tp.waitForTimeout(1500);
const fin=tp.locator(`[data-j="${job.id}"] [data-fin], .hero [data-act="fin"]`).first();await fin.click();await tp.waitForTimeout(500);
ok("סיום: יש 'לפני' ו'אחרי'",await tp.locator("#pfb").count()===1&&await tp.locator("#pf").count()===1);
ok("סיום: בדיקה לפני סגירה (6)",await tp.locator("[data-cc]").count()===6);
await tp.setInputFiles("#pfb","/tmp/shots/p.jpg");await tp.waitForTimeout(1200);await tp.setInputFiles("#pf","/tmp/shots/p.jpg");await tp.waitForTimeout(1200);
for(let i=0;i<5;i++)await tp.locator(`[data-cc="${i}"]`).check();
await tp.fill("#wk","הוחלפה מצלמה בכניסה");
await tp.screenshot({path:"/tmp/shots/finish.png",fullPage:true});
await tp.click("#sv");await tp.waitForTimeout(2500);
ok("אחרי סיום נפתחת בקשת ביקורת",await tp.locator("dialog >> text=בקשת ביקורת בגוגל").count()>0);
ok("ההודעה כוללת את הקישור לגוגל",(await tp.locator("#rvm").inputValue()).includes("g.page/r/AYTEST"));
await tp.screenshot({path:"/tmp/shots/review.png"});
const [wp]=await Promise.all([tp.waitForEvent("popup").catch(()=>null),tp.click("#rvs")]);await tp.waitForTimeout(800);
ok("שליחה פותחת וואטסאפ",!!wp);
tk=(await api(ad,"/tickets","GET",null,AT)).j;const dj=tk.find(x=>x.id===job.id);
ok("נשמרו תמונות לפני ואחרי",dj.photosBefore.length===1&&dj.photos.length===1);
ok("נשמרה הבדיקה לפני סגירה",dj.closeChecks.filter(Boolean).length===5,JSON.stringify(dj.closeChecks));
ok("נרשם שנשלחה בקשת ביקורת",!!dj.reviewAsked);ok("העבודה סגורה",dj.status==="done");
// device login fields from tech
r=await api(tp,"/devices","POST",{client:cl.id,kind:"מצלמה",location:"כניסה",user:"admin",pass:"cam999"},TT);ok("טכנאי שומר משתמש וסיסמה לציוד",r.j.pass==="cam999");
// portal must NOT see passwords
// pay: second tech job with override
await api(ad,"/tickets/"+jobT.id,"PATCH",{status:"done",finishedAt:new Date().toISOString(),startedAt:new Date(Date.now()-2*36e5).toISOString()},AT);
await ad.reload();await ad.waitForTimeout(1000);await ad.evaluate(()=>go("techs"));await ad.waitForTimeout(500);
await ad.click("#payrep");await ad.waitForTimeout(500);const txt=await ad.locator("dialog").innerText();
ok("דוח תשלום: יוסי $80 לעבודה",txt.includes("Yossi")&&txt.includes("$80"),"");ok("דוח תשלום: דודי לפי שעה 2×30=$60",txt.includes("Dudi")&&txt.includes("$60"));
ok("סה\"כ לשבוע $220 (כולל העבודה הישנה של יוסי)",txt.includes("$220"));
await ad.screenshot({path:"/tmp/shots/pay.png"});
await ad.click("#pw");await ad.waitForTimeout(300);ok("שבוע קודם ריק",(await ad.locator("dialog").innerText()).includes("לא נסגרו"));
// override pay on job
await api(ad,"/tickets/"+job.id,"PATCH",{techPay:"120"},AT);await ad.reload();await ad.waitForTimeout(1000);await ad.evaluate(()=>go("techs"));await ad.waitForTimeout(400);await ad.click("#payrep");await ad.waitForTimeout(300);
ok("תשלום מיוחד לעבודה גובר ($120)",(await ad.locator("dialog").innerText()).includes("$120"));
// office ticket view shows closing info
await ad.evaluate(()=>document.querySelector("dialog").close());await ad.evaluate(()=>go("tickets"));await ad.waitForTimeout(400);
ok("ברשימת העבודות: ⭐ ביקורת נשלחה",await ad.locator("text=ביקורת נשלחה").count()>0);
await ad.locator(`[data-t="${job.id}"] [data-te]`).click();await ad.waitForTimeout(400);
const dt=await ad.locator("dialog").innerText();ok("בעבודה במשרד: לפני + בדיקה 5/6",dt.includes("לפני העבודה")&&dt.includes("5/6"));
// settings field
await ad.evaluate(()=>{document.querySelector("dialog")?.close();go("settings")});await ad.waitForTimeout(800);ok("הגדרות: קישור ביקורת נטען",(await ad.locator("#coR").inputValue()).includes("AYTEST"));
console.log(R.join("\n"));console.log(errs.length?"PAGE ERRORS:\n"+errs.join("\n"):"no page errors");await b.close()})().catch(e=>{console.log(R.join("\n"));console.log("CRASH",e.message);process.exit(1)});
