import fs from "node:fs";const real=globalThis.fetch;
globalThis.fetch=async(u,o)=>{if(String(u).includes("api.resend.com")){fs.appendFileSync("/tmp/mail.log",o.body+"\n");return new Response('{"id":"x"}',{status:200})}return real(u,o)};
