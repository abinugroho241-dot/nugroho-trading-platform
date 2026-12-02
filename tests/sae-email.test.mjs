import test from "node:test";
import assert from "node:assert/strict";
import {emailConfig,signalMessage,deliverEmail} from "../lib/alerts/email.ts";
const notice={kind:"BUY",minute:29845252,entry:4181.068,tp:4188.568,sl:4176.068,lot:.01};
test("SAE refuses missing or invalid credentials",()=>{assert.equal(emailConfig({}),null);assert.equal(emailConfig({RESEND_API_KEY:"re_fake",NTP_ALERT_EMAIL:"invalid"}),null)});
test("SAE formats stable signal identifier and labels simulated order",()=>{const m=signalMessage(notice);assert.equal(m.key,signalMessage(notice).key);assert.match(m.text,/4188\.568/);assert.match(m.text,/bukan order otomatis/);assert.throws(()=>signalMessage({...notice,sl:notice.tp}))});
test("SAE calls provider for fixed recipient and deduplicates retry by key",async()=>{const c=emailConfig({RESEND_API_KEY:"re_fake",NTP_ALERT_EMAIL:"owner@example.com"});const m=signalMessage(notice);let n=0;const fake=async(url,opts)=>{n++;assert.equal(url,"https://api.resend.com/emails");assert.equal(opts.headers["Idempotency-Key"],m.key);assert.deepEqual(JSON.parse(opts.body).to,["owner@example.com"]);return Response.json({id:"mock-accepted"})};assert.deepEqual(await deliverEmail(c,m,fake),{accepted:true,id:"mock-accepted"});assert.equal(n,1);await assert.rejects(deliverEmail(c,m,async()=>new Response("",{status:403})),/EMAIL_PROVIDER_HTTP_403/)});
