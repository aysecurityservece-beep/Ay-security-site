// quote form: typed text becomes a line, unnamed lines are not sent, customer document is an English letter
const {chromium}=require('playwright');const B="http://localhost:8790";const R=[];const ok=(n,c)=>R.push(`${c?"✅":"❌"} ${n}`);
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844}});const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());await p.goto(B+"/admin/");
const r=await p.evaluate(async()=>{const J=(u,m,d,t)=>fetch('/api'+u,{method:m,headers:{'content-type':'application/json',...(t?{authorization:'Bearer '+t}:{})},body:d?JSON.stringify(d):undefined}).then(r=>r.json());
let a=await J('/login','POST',{setup:true,password:'Test12345'});if(!a.token)a=await J('/login','POST',{password:'Test12345'});const T=a.token;localStorage.setItem('ay-admin',T);
const c=await J('/clients','POST',{name:'Form Test'},T);const pr=(await J('/products','GET',null,T)).find(x=>x.id==='pv69');
const q=await J('/quotes','POST',{client:c.id,status:'draft',items:[{pid:'pv69',name:pr.brand+' '+pr.name+' – '+pr.desc.split(/[,·]/)[0].trim().slice(0,40),qty:1,price:250},{name:'',qty:1,price:200}],labor:600},T);
return {id:q.id,url:(await J('/doc-link','POST',{kind:'quote',id:q.id},T)).url}});
await p.reload();await p.waitForTimeout(1000);await p.evaluate(id=>{go("quotes");editQuote(id)},r.id);await p.waitForTimeout(300);
let popups=0;p.on('popup',()=>popups++);
await p.click('#qpdf');await p.waitForTimeout(300);ok("PDF blocked while a line has no name",popups===0&&await p.locator('#qi .miss').count()===1);
await p.fill('#qs','Cable run');await p.press('#qs','Enter');ok("typed text fills the empty line and keeps its price",await p.inputValue('#qi [data-f=name][data-i="1"]')==='Cable run'&&await p.inputValue('#qi [data-f=price][data-i="1"]')==='200');
await p.fill('#qs','Special bracket');await p.click('[data-typed]');ok("add-as-line button adds a new line",await p.inputValue('#qi [data-f=name][data-i="2"]')==='Special bracket');
await p.click('#qadd');ok("free line gets the cursor",await p.evaluate(()=>document.activeElement.dataset.f==="name"&&document.activeElement.dataset.i==="3"));await p.click('[data-x="3"]');
await p.fill('#qs','8100A5N-2L(MM)-V3');await p.click('#qsg [data-p=pv69]');ok("catalog item is added in English",/DVR/.test(await p.inputValue('#qi [data-f=name][data-i="3"]'))&&!/[\u0590-\u05FF]/.test(await p.inputValue('#qi [data-f=name][data-i="3"]')));await p.click('[data-x="3"]');
await p.screenshot({path:'/tmp/form.png'});await p.click('#sv');await p.waitForTimeout(500);
await p.goto(B+r.url);await p.waitForTimeout(700);const t=await p.innerText('.page');ok("letter greets the client",t.includes("Dear Form Test,"));ok("customer document has no Hebrew",!/[\u0590-\u05FF]/.test(t));ok("saved lines are in the document",t.includes("Cable run")&&t.includes("Special bracket"));await p.screenshot({path:'/tmp/letter.png',fullPage:true});
console.log(R.join("\n"));console.log(errs.join("\n")||"no page errors");await b.close();process.exit(R.some(x=>x.startsWith("❌"))||errs.length?1:0)})();
