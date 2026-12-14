import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
function compile(name) { return ts.transpileModule(readFileSync(new URL(`../../src/lib/${name}.ts`, import.meta.url),"utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText; }
const stateContext = {exports:{},URL};
vm.runInNewContext(compile("mobileState"),stateContext);
const stateLib=stateContext.exports;
function load(exchange) {
 const context={exports:{},URL, require(name) {
  if(name==='next/navigation') return {redirect: url => {throw {redirect:url};}};
  if(name==='@/lib/mobileOauth') return {exchangeProviderCode:exchange};
  if(name==='@/lib/mobileState') return stateLib;
  if(name==='@/lib/mobileToken') return {signMobileToken:()=>"test-token"};
  throw Error(name);
 }};
 vm.runInNewContext(compile("mobileCallback"),context); return context.exports;
}
for(const provider of ['google','kakao','naver']) {
 const state=JSON.stringify({source:'shoeplan-app',appRedirect:'shoeplanexpo://auth-callback',provider});
 test(`${provider}: mobile success returns signed token to app`, async()=> {
  await assert.rejects(load(async()=>({oauth_id:'test'})).redirectMobileOauthCallbackIfNeeded(provider,{code:'test',state}), e=>new URL(e.redirect).searchParams.get('mobileToken')==='test-token');
 });
 for(const params of [{error:'access_denied'},{}, {code:'test'}]) {
  test(`${provider}: mobile ${JSON.stringify(params)} returns safe failure`,async()=> {
   await assert.rejects(load(async()=>{throw Error('private detail');}).redirectMobileOauthCallbackIfNeeded(provider,{...params,state}), e=> {
    const url=new URL(e.redirect);
    return url.searchParams.has('error_description') && !url.searchParams.has('mobileToken') && !e.redirect.includes('private');
   });
  });
 }
}
test('malformed mobile redirects cannot crash validation or escape the app callback',()=> {
 for(const appRedirect of [42,{},'https://example.com','shoeplanexpo://auth-callback.evil','shoeplanexpo://auth-callback@evil','shoeplanexpo://auth-callback/other']) {
  assert.equal(stateLib.isMobileOauthState({source:'shoeplan-app',provider:'google',appRedirect},'google'),false);
 }
});

for (const provider of ["google","naver","kakao"]) {
 test(provider+" mobile v2 returns only code and matching state",async()=>{
 const state=JSON.stringify({source:"shoeplan-app",appRedirect:"shoeplanexpo://auth-callback",provider,version:2,nonce:"n"});
 const cb=load(()=>assert.fail("Exchange requires the initiating app's verifier"));
 await assert.rejects(cb.redirectMobileOauthCallbackIfNeeded(provider,{state,code:"a+b/="}),e=>{
 const url=new URL(e.redirect);
 assert.equal(url.protocol+"//"+url.host,"shoeplanexpo://auth-callback");
 assert.deepEqual(Object.fromEntries(url.searchParams),{state,code:"a+b/="});
 return true;
 });
 await assert.rejects(cb.redirectMobileOauthCallbackIfNeeded(provider,{state,error:"denied",code:"secret"}),e=>Boolean(e.redirect&&!e.redirect.includes("secret")));
 });
}
