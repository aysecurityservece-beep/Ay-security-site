const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c,x="")=>R.push(`${c?"✅":"❌"} ${n}${x?" — "+x:""}`);
(async()=>{const b=await chromium.launch();const errs=[];
const mk=async()=>{const p=await b.newPage({viewport:{width:390,height:844}});p.on('pageerror',e=>errs.push(e.message));await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());return p};
// 1 portal Enter key
let p=await mk();await p.goto(B+"/portal/");await p.click('[data-lang="yi"]');await p.fill("#ph","7185550101");await p.fill("#pin","1234");await p.press("#pin","Enter");await p.waitForTimeout(1200);
ok("כניסת לקוח עם Enter עובדת",await p.locator(".tile").count()===6);
await p.click('[data-go="system"]');await p.waitForTimeout(200);ok("סוג הציוד מתורגם ליידיש",await p.locator("text=קאמערע").count()>0);
await p.click("#bk");await p.click('[data-go="requests"]');await p.waitForTimeout(200);ok("הערות פנימיות לא מוצגות ללקוח",await p.locator("text=הותקנו 4 מצלמות").count()===0);
// 6 admin login without repeat-password
p=await mk();await p.goto(B+"/admin/");await p.waitForTimeout(500);ok("כניסה למשרד בלי שדה 'שוב את הסיסמה'",!(await p.locator("#pw2l").isVisible().catch(()=>false)));
// 3 tenant branding
p=await mk();await p.goto(B+"/t/shield-pro-nj/portal/");await p.waitForTimeout(1500);
const txt=await p.locator("body").innerText();ok("אצל חברה אחרת: אין טלפון של AY",!txt.includes("929-392-8260"));ok("אצל חברה אחרת: אין השם AY Security",!/AY Security/i.test(txt));
ok("אצל חברה אחרת: אין לוגו של AY",await p.locator('img[src="/logo.jpg"],img[src="/icons/app-192.png"]').count()===0);await p.screenshot({path:"t-portal.png"});
p=await mk();await p.goto(B+"/t/shield-pro-nj/tech/");await p.waitForTimeout(1500);ok("אפליקציית טכנאים של החברה בלי לוגו AY",await p.locator('img[src="/logo.jpg"],img[src="/icons/app-192.png"]').count()===0);
p=await mk();await p.goto(B+"/t/shield-pro-nj/admin/");const t=await p.evaluate(async()=>(await (await fetch("/api/login",{method:"POST",headers:{"content-type":"application/json","x-tenant":"shield-pro-nj"},body:JSON.stringify({password:"Shield2026"})})).json()).token);
await p.evaluate(t=>localStorage.setItem("ay-admin:shield-pro-nj",t),t);await p.reload();await p.waitForTimeout(1500);await p.evaluate(()=>go("more"));await p.waitForTimeout(400);
ok("במשרד של החברה: אין 'AY Security' בתפריט",!/AY Security/.test(await p.locator("body").innerText()));await p.screenshot({path:"t-more.png"});
const ic=await p.evaluate(async()=>{const m=await (await fetch("/api/manifest?app=tech&tenant=shield-pro-nj")).json();return m.icons[0].src});ok("אייקון האפליקציה של החברה",ic.includes("/api/icon"),ic);
// pro page
p=await mk();await p.evaluate(()=>{try{localStorage.setItem("ay-pro-lang","yi")}catch(e){}});await p.goto(B+"/pro/");await p.evaluate(()=>localStorage.setItem("ay-pro-lang","yi"));await p.reload();await p.waitForTimeout(500);
ok("דף ההרשמה לא קורס בשפה לא מוכרת",await p.locator("#faq .f").count()===4);ok("יש מחיר ושאלות נפוצות",await p.locator("#pricing").count()===1);
await p.click('[data-l="he"]');await p.waitForTimeout(200);await p.screenshot({path:"pro-he.png",fullPage:true});
console.log(R.join("\n"));console.log(errs.join("\n")||"no page errors");await b.close()})();
