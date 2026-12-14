import "./mockfetch.mjs";
import fs from "node:fs";
const core=await import("../netlify/lib/core.mjs");
const M=await import("../netlify/lib/morning.mjs");
const N=await import("../netlify/lib/notify.mjs");
const {TENANT,tset}=core;let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log((c?"✅ ":"❌ ")+n)};
// Mon Dec 14 2026 12:00 UTC = 07:00 New York
const T=Date.parse("2026-12-14T12:00:00Z"),D=864e5,iso=(ms)=>new Date(ms).toISOString();
await TENANT.run({t:""},async()=>{
 await tset("clients",[{id:"c1",name:"Cohen",phone:"7185551234"},{id:"c2",name:"Levi"}]);
 await tset("techs",[{id:"t1",name:"Moshe"}]);
 await tset("leads",[{id:"l1",name:"New guy",phone:"111",status:"new",need:"cameras",created:iso(T-3600e3)},{id:"l2",name:"Old",status:"done"}]);
 await tset("tickets",[{id:"k1",client:"c1",title:"Install 4 cams",visit:"2026-12-14T10:00",tech:"t1",status:"open"},{id:"k2",client:"c2",title:"Next week",visit:"2026-12-20T09:00",status:"open"},{id:"k3",client:"c2",title:"Leak",urgent:true,status:"open"},{id:"k4",client:"c1",title:"done today",visit:"2026-12-14T08:00",status:"done"}]);
 await tset("quotes",[{id:"q1",number:101,client:"c1",status:"sent",created:iso(T-5*D),items:[{qty:2,price:100}],labor:150},{id:"q2",number:102,client:"c2",status:"sent",created:iso(T-1*D),items:[]},{id:"q3",number:103,client:"c2",status:"approved",created:iso(T-2*D),labor:500}]);
 await tset("invoices",[{id:"i1",number:1,client:"c1",status:"unpaid",due:"2026-12-01",labor:300},{id:"i2",number:2,client:"c2",status:"paid",paidAt:"2026-12-13T20:00:00Z",labor:250},{id:"i3",number:3,client:"c2",status:"unpaid",due:"2026-12-30",labor:100}]);
 await tset("cameras",[{id:"cm1",client:"c1",name:"NVR front",status:"down"},{id:"cm2",client:"c2",status:"up"}]);
 const r=await M.buildReport(T);
 t("date is NY date",r.date==="2026-12-14");
 t("1 new lead",r.newLeads.length===1&&r.newLeads[0].name==="New guy");
 t("1 job today with tech",r.jobsToday.length===1&&r.jobsToday[0].tech==="Moshe"&&r.jobsToday[0].time==="10:00");
 t("urgent + camera down",r.urgent.length===1&&r.camsDown.length===1);
 t("only 5-day-old quote waiting",r.waitingQuotes.length===1&&r.waitingQuotes[0].number===101&&r.waitingQuotes[0].total===350&&r.waitingQuotes[0].days===5);
 t("approved quote to bill",r.approvedToBill.length===1);
 t("overdue invoice",r.overdue.length===1&&r.overdue[0].number===1);
 t("unpaid total",r.unpaidTotal===400&&r.unpaidCount===2);
 t("paid yesterday (NY)",r.paidYesterdayTotal===250);
 const h=M.reportHtml(r,"https://x/admin/");t("html has sections",h.includes("Install 4 cams")&&h.includes("Camera offline")&&h.includes("#101"));
 // tick: email not set up
 t("no email setup → skipped",(await M.morningTick("https://x","",T)).skipped==="email not set up");
 await N.setMail({key:"re_test",to:"office@test.com"});
 try{fs.unlinkSync("/tmp/mail.log")}catch{}
 t("6am → not time",(await M.morningTick("https://x","",T-3600e3)).skipped==="not time");
 t("7am → sent",(await M.morningTick("https://x","",T)).sent===true);
 t("second time same day → skipped",(await M.morningTick("https://x","",T+60e3)).skipped==="already sent");
 const mail=fs.readFileSync("/tmp/mail.log","utf8");t("one email with report",mail.trim().split("\n").length===1&&mail.includes("Morning report 2026-12-14"));
 t("Saturday 7am → skipped",(await M.morningTick("https://x","",Date.parse("2026-12-19T12:00:00Z"))).skipped==="not time");
 await M.setMorning({enabled:false});
 t("turned off → skipped",(await M.morningTick("https://x","",Date.parse("2026-12-15T12:00:00Z"))).skipped==="off");
 // summer time: 7am EDT = 11:00 UTC
 await M.setMorning({enabled:true});
 t("summer: 11 UTC is 7am",(await M.morningTick("https://x","",Date.parse("2027-06-14T11:00:00Z"))).sent===true);
});
console.log(`\n${ok} passed, ${bad} failed`);process.exit(bad?1:0);
