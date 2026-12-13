const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c,x="")=>R.push(`${c?"✅":"❌"} ${n}${x?" — "+x:""}`);
(async()=>{const b=await chromium.launch();const errs=[];
const mk=async(w=390)=>{const p=await b.newPage({viewport:{width:w,height:844}});p.on('pageerror',e=>errs.push(p.url()+" "+e.message));await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());return p};
const api=async(p,path,method="GET",data,tok)=>p.evaluate(async([path,method,data,tok])=>{const r=await fetch("/api"+path,{method,headers:{"content-type":"application/json",...(tok?{authorization:"Bearer "+tok}:{})},body:data?JSON.stringify(data):undefined});return {s:r.status,j:await r.json().catch(()=>null)}},[path,method,data,tok]);
// 1 website: lead form
const site=await mk();await site.goto(B+"/");await site.waitForTimeout(800);
let r=await api(site,"/leads","POST",{name:"Moshe Klein",phone:"718-555-0101",area:"Boro Park",message:"4 cameras for my house"});ok("פנייה מהאתר נשמרת",r.s===200);
r=await api(site,"/products");ok("קטלוג מוצרים באתר",r.j.length===476,r.j.length+" מוצרים");
// 2 admin first password
const ad=await mk();await ad.goto(B+"/admin/");await ad.waitForTimeout(500);
r=await api(ad,"/login","POST",{setup:true,password:"Test12345"});const AT=r.j.token;ok("יצירת סיסמה למשרד",!!AT);
await ad.evaluate(t=>localStorage.setItem("ay-admin",t),AT);await ad.reload();await ad.waitForTimeout(1200);
ok("המשרד נפתח",await ad.locator("text=שלום").count()>0);
r=await api(ad,"/products","GET",null,AT);ok("אותו קטלוג במשרד",r.j.length===476);
// 3 lead -> client
const leads=(await api(ad,"/leads","GET",null,AT)).j;ok("הפנייה מופיעה במשרד",leads.length===1&&leads[0].name==="Moshe Klein");
const cl=(await api(ad,"/clients","POST",{name:"Moshe Klein",phone:"7185550101",address:"1300 50th St, Brooklyn, NY",maintEvery:"6",maintNext:"2026-12-20",pin:"1234"},AT)).j;ok("לקוח נוצר",!!cl.id);
// 4 techs
const tech=(await api(ad,"/techs","POST",{name:"Yossi",phone:"3475550111",pin:"1111"},AT)).j;
const keeper=(await api(ad,"/techs","POST",{name:"Store Avi",phone:"3475550222",pin:"2222",warehouse:true},AT)).j;ok("טכנאי ומחסנאי נוצרו",tech.hasPin&&keeper.hasPin&&keeper.warehouse);
// 5 stock from catalog + scan in
const prods=(await api(ad,"/products","GET",null,AT)).j;const cam=prods.find(p=>p.cat==="cam");
const it=(await api(ad,"/inventory","POST",{name:cam.brand+" "+cam.name,pid:cam.id,barcode:"111222333",qty:0,min:2,cost:90},AT)).j;
r=await api(ad,"/scan","POST",{barcode:"111222333",delta:10,reason:"כניסה"},AT);ok("סריקת ברקוד: כניסה למלאי",r.j.qty===10,"במלאי "+r.j.qty);
// 6 quote -> invoice
const q=(await api(ad,"/quotes","POST",{client:cl.id,status:"sent",items:[{name:cam.name,qty:4,price:150}],labor:400},AT)).j;
r=await api(ad,"/invoices/from-quote","POST",{quote:q.id},AT);const inv=r.j;ok("הצעת מחיר → חשבונית",inv.number>=1001,"#"+inv.number);
r=await api(site,`/pay/${inv.id}?k=${inv.payKey}`);ok("דף תשלום ללקוח",r.j.total===1000,"$"+r.j.total);
// 7 job with briefing + kit
const job=(await api(ad,"/tickets","POST",{client:cl.id,title:"התקנת מצלמות",status:"open",tech:tech.id,visit:new Date().toISOString().slice(0,10)+"T10:00",brief:"קוד לבניין 4455",checklist:["להעביר כבלים","להתקין מצלמות","להגדיר אפליקציה"],kit:[{inv:it.id,name:it.name,qty:4}],kitStatus:"preparing"},AT)).j;ok("עבודה עם תדריך וציוד",job.kit.length===1);
// 8 storekeeper app
const kp=await mk();await kp.goto(B+"/tech/");r=await api(kp,"/login/tech","POST",{phone:"347-555-0222",pin:"2222"});const KT=r.j.token;ok("מחסנאי נכנס לאפליקציה",!!KT);
let me=(await api(kp,"/me","GET",null,KT)).j;ok("המחסנאי רואה ציוד להכנה",me.kits.length===1);
r=await api(kp,"/kit/"+job.id,"PATCH",{picked:[true],kitStatus:"ready"},KT);ok("המחסנאי סימן מוכן",r.j.kitStatus==="ready");
r=await api(kp,"/kit/"+job.id,"PATCH",{picked:[true],kitStatus:"taken"},KT);ok("נמסר לטכנאי",r.j.kitStatus==="taken");
let invs=(await api(ad,"/inventory","GET",null,AT)).j;const i2=invs.find(x=>x.id===it.id);ok("המלאי עבר מהמחסן לרכב של הטכנאי",i2.qty===6&&i2.vans[tech.id]===4,`מחסן ${i2.qty}, רכב ${i2.vans[tech.id]}`);
// 9 technician app with UI
const tp=await mk();await tp.goto(B+"/tech/");await tp.waitForTimeout(500);
await tp.fill("#ph","347-555-0111");await tp.fill("#pin","1111");await tp.click("button[type=submit]");await tp.waitForTimeout(1200);
ok("טכנאי נכנס דרך מסך הכניסה",await tp.locator(".hero").count()>0);ok("כרטיס העבודה הבאה עם כפתור גדול",(await tp.locator(".hero [data-act]").innerText()).includes("יצאתי לדרך"));await tp.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/t-home.png"});await tp.locator(".hero [data-open]").click();await tp.waitForTimeout(300);
ok("רואה תדריך ושלבים",await tp.locator("text=קוד לבניין 4455").count()>0&&await tp.locator("text=להתקין מצלמות").count()>0);
await tp.context().grantPermissions([]);
const TT=await tp.evaluate(()=>localStorage.getItem("ay-tech"));
for(const ev of["travel","arrived","start"]){r=await api(tp,"/jobs/"+job.id,"PATCH",{event:ev,lat:40.635,lng:-73.99},TT)}
ok("שעון: יצא, הגיע, התחיל",!!(r.j.travelAt&&r.j.arrivedAt&&r.j.startedAt),r.j.status);
await tp.reload();await tp.waitForTimeout(1000);ok("הכפתור הגדול מתחלף לסיימתי",(await tp.locator(".hero [data-act]").innerText()).includes("סיימתי"));await tp.locator(".hero [data-open]").click();await tp.waitForTimeout(300);await tp.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/t-job.png",fullPage:true});ok("כפתור 'סיימתי' מופיע",await tp.locator("[data-fin]").count()===1);
await tp.locator('[data-ck="0"]').check();await tp.waitForTimeout(500);
r=await api(tp,"/scan","POST",{barcode:"111222333",delta:-4,ticket:job.id,client:cl.id,reason:"יציאה להתקנה"},TT);
invs=(await api(ad,"/inventory","GET",null,AT)).j;const i3=invs.find(x=>x.id===it.id);ok("שימוש בציוד יורד מהרכב קודם",i3.vans[tech.id]===0&&i3.qty===6,`מחסן ${i3.qty}, רכב ${i3.vans[tech.id]}`);
await tp.locator("[data-fin]").click();await tp.waitForTimeout(300);await tp.fill("#wk","הותקנו 4 מצלמות והוגדרה אפליקציה");tp.on("dialog",d=>d.accept());await tp.locator("#sig").scrollIntoViewIfNeeded();const box=await tp.locator("#sig").boundingBox();await tp.mouse.move(box.x+20,box.y+40);await tp.mouse.down();await tp.mouse.move(box.x+120,box.y+90,{steps:8});await tp.mouse.move(box.x+220,box.y+50,{steps:8});await tp.mouse.up();await tp.click("#sv");await tp.waitForTimeout(1500);
const tk=(await api(ad,"/tickets","GET",null,AT)).j.find(x=>x.id===job.id);ok("סיום עבודה מהאפליקציה",tk.status==="done"&&!!tk.finishedAt&&tk.work.includes("4"),`${tk.log.length} רישומי זמן`);
ok("סימון שלב נשמר",tk.checksDone&&tk.checksDone[0]===true);ok("חתימת לקוח נשמרה",!!tk.signature,tk.signedBy);
await ad.evaluate(()=>loadAll());await ad.waitForTimeout(800);await ad.evaluate(()=>globalSearch());await ad.fill("#gq","Klein");await ad.waitForTimeout(200);ok("חיפוש בכל המערכת מוצא לקוח ועבודה",(await ad.locator("#gr [data-gi]").count())>=2,(await ad.locator("#gr [data-gi]").count())+" תוצאות");await ad.evaluate(()=>document.querySelector("dialog[open]").close());
// quote + invoice from the field
await tp.reload();await tp.waitForTimeout(800);await tp.locator("[data-open]").first().click();await tp.waitForTimeout(300);
await tp.locator('[data-doc="quote"]').click();await tp.waitForTimeout(500);await tp.locator('[data-fee="call"]').click();await tp.fill("#fq","DI-");await tp.waitForTimeout(200);
const sug=await tp.locator("#fsg [data-p]").count();if(sug){await tp.locator("#fsg [data-p]").first().click();await tp.locator('#fi input[data-f="price"]').nth(1).fill("240")}
await tp.fill("#fn","2 new cameras in the parking");await tp.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/t-quote.png"});await tp.click("#fsend");await tp.waitForTimeout(800);
await tp.locator('[data-doc="invoice"]').click();await tp.waitForTimeout(400);await tp.locator('[data-fee="call"]').click();
const kitPrice=tp.locator('#fi input[data-f="price"]');const n=await kitPrice.count();for(let i=0;i<n;i++){if(!(await kitPrice.nth(i).inputValue()))await kitPrice.nth(i).fill("150")}
await tp.click("#fsend");await tp.waitForTimeout(800);
const qs=(await api(ad,"/quotes","GET",null,AT)).j,ivs=(await api(ad,"/invoices","GET",null,AT)).j;
ok("טכנאי שלח הצעת מחיר מהשטח",qs.some(q=>q.by===tech.id&&q.status==="sent"),qs.filter(q=>q.by).length+" הצעות");
ok("טכנאי הוציא חשבונית מהשטח",ivs.some(i=>i.by===tech.id&&i.number),ivs.filter(i=>i.by).map(i=>"#"+i.number).join(","));
// equipment on site
r=await api(tp,"/devices","POST",{client:cl.id,kind:"מצלמה",location:"כניסה ראשית",model:"DI-380IPEN-28",ip:"192.168.1.64"},TT);ok("טכנאי רושם מצלמה עם מיקום",r.s===201,r.j.location);
r=await api(tp,"/devices?client="+cl.id,"GET",null,TT);ok("טכנאי רואה את הציוד באתר",r.j.length===1);
r=await api(tp,"/devices?client=someone-else","GET",null,TT);ok("טכנאי לא רואה ציוד של לקוח שלא שלו",r.s===403);
await tp.reload();await tp.waitForTimeout(800);await tp.locator("[data-open]").first().click();await tp.waitForTimeout(300);await tp.locator("[data-dv]").first().click();await tp.waitForTimeout(800);ok("מסך 'ציוד באתר' באפליקציה",await tp.locator("text=כניסה ראשית").count()>0);await tp.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/tech-dev.png"});
await ad.evaluate(()=>loadAll());await ad.waitForTimeout(800);await ad.evaluate(id=>{S.cid=id;go("client")},cl.id);await ad.waitForTimeout(300);ok("המשרד רואה את הציוד בתיק הלקוח",await ad.locator("text=כניסה ראשית").count()>0);await ad.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/admin-dev.png",fullPage:true});
await ad.evaluate(id=>sendMsg(id),cl.id);await ad.waitForTimeout(200);
const wa=await ad.locator("#mw").getAttribute("href"),sms=await ad.locator("#ms").getAttribute("href");
ok("הודעה מוכנה: וואטסאפ ו-SMS",wa.startsWith("https://wa.me/17185550101")&&sms.startsWith("sms:7185550101"));
await ad.selectOption("#mt","הטכנאי בדרך");ok("תבנית 'הטכנאי בדרך'",(await ad.inputValue("#mb")).includes("on the way"));await ad.screenshot({path:"/tmp/claude-0/s/259846878220/scratchpad/msg.png"});await ad.evaluate(()=>document.querySelector("dialog[open]").close());
// 10 admin views render
for(const v of["home","leads","clients","tickets","schedule","warehouse","fleet","timesheet","inventory","finance","orders","quotes","invoices","products","monitor","techs","settings"]){await ad.evaluate(v=>{S.tab=v;},v);await ad.evaluate(()=>loadAll&&loadAll());await ad.waitForTimeout(250);await ad.evaluate(v=>{S.tab=v;render()},v);await ad.waitForTimeout(150)}
await ad.evaluate(()=>{S.tab="timesheet";S.tsFrom="2026-01-01";render()});await ad.waitForTimeout(200);ok("דוח שעות מראה את העבודה",await ad.locator("text=Yossi").count()>0);
await ad.evaluate(()=>{S.tab="home";render()});await ad.waitForTimeout(200);ok("תחזוקה מתוכננת בדף הראשי",await ad.locator("text=ביקורי תחזוקה").count()>0);
// 11 client portal
const cp=await mk();await cp.goto(B+"/portal/");r=await api(cp,"/login/client","POST",{phone:"7185550101",pin:"1234"});const CT=r.j.token;
me=(await api(cp,"/me","GET",null,CT)).j;ok("הלקוח רואה חשבוניות ועבודה באזור האישי",me.invoices.length===2&&me.tickets.length===1,me.invoices.length+" חשבוניות");ok("הלקוח רואה את ההצעה מהשטח",me.quotes.some(q=>q.status==="sent"));ok("הלקוח רואה את הציוד שלו",(me.devices||[]).length===1);
// 12 expense + finance
await api(ad,"/expenses","POST",{date:new Date().toISOString().slice(0,10),amount:120,cat:"דלק ונסיעות",vendor:"Shell"},AT);
ok("הוצאה נשמרת",(await api(ad,"/expenses","GET",null,AT)).j.length===1);
console.log(R.join("\n"));console.log(errs.length?"JS errors:\n"+errs.join("\n"):"no page errors");await b.close()})().catch(e=>{console.log(R.join("\n"));console.log("CRASH",e.message);process.exit(1)});
