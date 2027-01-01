const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c,x="")=>R.push(`${c?"✅":"❌"} ${n}${x?" — "+x:""}`);
// run on a fresh server: node tests/server.mjs, then node tests/paste.js
(async()=>{const b=await chromium.launch();const errs=[];
const p=await b.newPage({viewport:{width:390,height:844}});p.on('pageerror',e=>errs.push(e.message));await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());await p.goto(B+"/admin/");
const api=(path,method="GET",data,tok)=>p.evaluate(async([path,method,data,tok])=>{const r=await fetch("/api"+path,{method,headers:{"content-type":"application/json",...(tok?{authorization:"Bearer "+tok}:{})},body:data?JSON.stringify(data):undefined});return r.json()},[path,method,data,tok]);
let a=await api("/login","POST",{setup:true,password:"Test12345"});if(!a.token)a=await api("/login","POST",{password:"Test12345"});const T=a.token;
await p.evaluate(t=>localStorage.setItem("ay-admin",t),T);await p.reload();await p.waitForTimeout(1000);
const open=async()=>{await p.evaluate(()=>go("quotes"));await p.click("#qpaste")};
const one="AY-QUOTE\nClient: Test Customer\nPhone: 718-555-0188\nAddress: 100 Test Street, Brooklyn, NY\nType: בית פרטי\nItem: Video intercom | 2 | 220\nItem: Sales tax 8.875% | 1 | 39.05\nNote: Optional: new lock, add $150";
await open();ok("שמירה חסומה כשריק",await p.isDisabled("#sv"));
await p.fill("#pt",one+"\nItem: broken line | x");ok("שורה שבורה נחסמת",await p.isDisabled("#sv")&&(await p.textContent("#perr")).includes("broken"));
await p.fill("#pt",one);ok("תצוגה מקדימה עם סכום",(await p.textContent("#pv")).includes("479.05"));await p.screenshot({path:process.env.SHOT||"/tmp/paste.png"});
await p.dblclick("#sv");await p.waitForTimeout(700);
let c=await api("/clients","GET",null,T),q=await api("/quotes","GET",null,T);ok("לקוח אחד והצעה אחת",c.length===1&&q.length===1&&q[0].client===c[0].id&&q[0].status==="draft"&&q[0].notes.includes("lock")&&c[0].kind==="בית פרטי");
await open();await p.fill("#pt","Client: Other Name\nPhone: +1 (718) 555-0188\nItem: A | 1 | 1,600\n---\nItem: B | 2 | 10.5");ok("לקוח קיים מזוהה לפי טלפון",(await p.textContent("#pv")).includes("לקוח קיים"));
await p.click("#sv");await p.waitForTimeout(700);c=await api("/clients","GET",null,T);q=await api("/quotes","GET",null,T);ok("שתי הצעות, בלי לקוח כפול",c.length===1&&q.length===3);
// one failed save, then retry: nothing is written twice
await open();await p.fill("#pt","Client: Retry\nPhone: 718-555-0199\nItem: A | 1 | 5");let n=0;await p.route("**/api/quotes",r=>r.request().method()==="POST"&&!n++?r.fulfill({status:500,contentType:"application/json",body:'{"error":"x"}'}):r.continue());
await p.click("#sv");await p.waitForTimeout(400);await p.click("#sv");await p.waitForTimeout(700);c=await api("/clients","GET",null,T);q=await api("/quotes","GET",null,T);ok("ניסיון חוזר בלי כפילות",c.length===2&&q.length===4);
// the letterhead is the same on every document: phone, WhatsApp, email; sales tax sits in the totals
const co0=await api("/company","GET",null,T);ok("טלפון, וואטסאפ ומייל כברירת מחדל",!!co0.phone&&co0.whatsapp==="347-782-4972"&&co0.email==="info@aysecurityny.com");
const tq=q.find(x=>x.items.some(i=>/^Sales tax/.test(i.name))),tl=await api("/doc-link","POST",{kind:"quote",id:tq.id},T),t=await b.newPage({viewport:{width:820,height:1060}});t.on('pageerror',e=>errs.push(e.message));await t.route(/^https?:\/\/(?!localhost)/,r=>r.abort());await t.goto(B+tl.url);await t.waitForTimeout(600);
ok("פרטי קשר על ההצעה",await t.locator(".contact a").count()===3);ok("מס בשורת הסיכום",!(await t.textContent(".items")).includes("Sales tax")&&(await t.textContent(".tot")).includes("$39.05")&&(await t.textContent(".grand")).includes("479.05"));
if(process.env.PDF)await t.pdf({path:process.env.PDF,format:"Letter",printBackground:false});await t.screenshot({path:process.env.SHOT3||"/tmp/doc-wide.png",fullPage:true});
// Google review button on the customer document
const dl=await api("/doc-link","POST",{kind:"quote",id:q[0].id},T);const d=await b.newPage({viewport:{width:390,height:844}});d.on('pageerror',e=>errs.push(e.message));await d.route(/^https?:\/\/(?!localhost)/,r=>r.abort());
await d.goto(B+dl.url);await d.waitForTimeout(600);ok("בלי קישור גוגל אין כפתור",await d.locator(".rev").count()===0);
const co=await api("/company","GET",null,T);await api("/company","POST",{...co,review:"https://g.page/r/test/review"},T);await d.reload();await d.waitForTimeout(600);
ok("כפתור ביקורת בגוגל",await d.getAttribute(".rev a","href")==="https://g.page/r/test/review");await d.screenshot({path:process.env.SHOT2||"/tmp/rev.png",fullPage:true});
ok("אין גלילה לצד",await d.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
console.log(R.join("\n"));console.log(errs.join("\n")||"no page errors");await b.close();if(errs.length||R.some(x=>x[0]==="❌"))process.exit(1)})();
