import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { withAsar, readPacked, sha256 } from './asar.mjs';
export const iconAsset='apps/server/dist/client/assets/issuePresentation-B5GmOMfm.js';
export function patchIcons(original,deepseekArchive,doubaoIcon) {
assert.equal(sha256(original),'a86989edb1b98fe75d767545aa2fbdfcf3513e5804a9b046bccb9d4a91457c21');
const svg = withAsar(deepseekArchive, a => readPacked(a, 'dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist/favicon.svg'));
assert.equal(sha256(svg), '9e983b4f649c25c6ca0623a50be1a6e705fd8f49f756638b980fa13b40575ab6');
const paths = [...svg.toString().matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)];
assert.equal(paths.length, 1);
const anchor = 'f=s,p=a,m=c?(0,Z.jsx)(sX,';
const render = 'f=s,p=a,m=c&&e.displayName==="DeepSeek Harness"?(0,Z.jsx)("svg",{viewBox:"0 0 50 50",className:B("size-5 shrink-0",o),"aria-hidden":true,children:(0,Z.jsx)("path",{fill:"#4D6BFE",d:' + JSON.stringify(paths[0][1]) + '})}):c?(0,Z.jsx)(sX,';

const whale=replaceOnce(original.toString(),anchor,render);
const icon = readFileSync(doubaoIcon);
assert.equal(sha256(icon), '522764850bbdf268e5f735d7b50833cdbef4f17aba373d61d70c5f7e947d1012');
const frames = Array.from({length:icon.readUInt16LE(4)},(_,j)=>6+j*16);
const i = frames.find(i=>icon[i]===64 && icon[i+1]===64);
assert.notEqual(i,undefined);
const off = icon.readUInt32LE(i+12);
const png = icon.subarray(off, off+icon.readUInt32LE(i+8));
assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
const image = 'data:image/png;base64,'+png.toString('base64');
const doubao = '\u8c46\u5305 CLI';
const component = 'var hX=(0,Q.memo)(function(e){';
function replaceOnce(js,a,b) {
  assert.equal(js.split(a).length,2);
  return js.replace(a,()=>b);
}
function checkComponent(js) {
  const make = (type,props)=>({type,props});
  const expr = js.slice(js.indexOf(component),js.indexOf(';function gX(', js.indexOf(component)));
  const render = runInNewContext(expr+';hX',{
    Q:{memo:x=>x},$:{c:n=>new Array(n).fill(Symbol('unset'))},Z:{jsx:make,jsxs:make},
    lX:{},Zr:new Map(),We:()=>null,B:(...x)=>x.filter(Boolean).join(' '),mX:()=>null,sX:'acp-fallback',d:x=>x,
  });
  for(const [displayName,driverKind,type,hasBadge] of [
    [doubao,'acpRegistry','img',false],['DeepSeek Harness','acpRegistry','svg',false],
    ['Other ACP','acpRegistry','acp-fallback',true],[doubao,'other','span',true],
  ]) {
    const [icon,badge]=render({displayName,driverKind,showBadge:true}).props.children;
    assert.equal(icon.type,type);
    assert.equal(Boolean(badge),hasBadge);
    if(type==='img') assert.equal(icon.props.src,image);
    if(type==='svg') assert.equal(icon.props.children.props.fill,'#4D6BFE');
  }
}
  const isDoubao='e.displayName==='+JSON.stringify(doubao);
  const entry='f=s,p=a,m=c&&e.displayName==="DeepSeek Harness"?';
  let js=replaceOnce(whale,component,component+'if(e.showBadge&&e.driverKind==="acpRegistry"&&('+isDoubao+'||e.displayName==="DeepSeek Harness"))e={...e,showBadge:false};');
  js=replaceOnce(js,entry,'f=s,p=a,m=c&&'+isDoubao+'?(0,Z.jsx)("img",{className:B("size-5 shrink-0",o),alt:"",src:'+JSON.stringify(image)+'}):c&&e.displayName==="DeepSeek Harness"?');
  checkComponent(js);
  return Buffer.from(js);
}
