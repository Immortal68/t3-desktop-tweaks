import assert from 'node:assert/strict';
const words={
  reasoning:'推理强度','reasoning effort':'推理强度',effort:'推理强度','thinking level':'思考强度',
  minimal:'极低',low:'低',medium:'中',high:'高','extra high':'特高',xhigh:'特高',max:'最高',ultra:'极限',
  'cyber access':'网络安全访问',standard:'标准',default:'默认',speed:'响应速度',fast:'快速',ultrafast:'极速',
  normal:'常规',enabled:'已启用',disabled:'已停用',none:'无',auto:'自动',
};
// Use the active T3 translator, not the Windows locale. The child subscribes even if its parent is memoized.
const helper='const __t3PickerWords='+JSON.stringify(words)+';function __t3PickerString(v,t){if(typeof v!=="string"||t({$_hash:"32cf7644d9c2ba41",$_tree:"Default",context:"marks the default option"})!=="默认")return v;const k=v.trim().toLowerCase();return Object.hasOwn(__t3PickerWords,k)?__t3PickerWords[k]:v}function __t3PickerText({value}){return __t3PickerString(value,_())}function __t3PickerShow(value){return (0,$.jsx)(__t3PickerText,{value})}';
function replaceOnce(s,from,to) {
  assert.equal(s.split(from).length,2,'Anchor not unique: '+from);
  return s.replace(from,()=>to);
}
function section(s,name,end,edits) {
  const a=s.indexOf('function '+name+'('),b=s.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,name);
  return s.slice(0,a)+edits.reduce((v,[x,y])=>replaceOnce(v,x,y),s.slice(a,b))+s.slice(b);
}
export function patchPicker(s) {
  s=section(s,'ZV','var QV=',[['children:f}', 'children:__t3PickerShow(f)}']]);
  s=section(s,'eH','function tH(', [['children:e.label}', 'children:__t3PickerShow(e.label)}']]);
  s=section(s,'nH','function rH(', [['children:e.label}', 'children:__t3PickerShow(e.label)}'],['children:t})]},e.id)', 'children:__t3PickerShow(t)})]},e.id)']]);
  s=section(s,'rH','var iH=',[['let e=o.label,r;', 'let e=__t3PickerString(o.label,n),r;'],['d=o.label,f=', 'd=__t3PickerString(o.label,n),f=']]);
  s=section(s,'aH','function oH(', [['children:e.label}', 'children:__t3PickerShow(e.label)}'],['children:e.value}', 'children:__t3PickerShow(e.value)}']]);
  s=section(s,'oH','function sH(', [['children:e.label}', 'children:__t3PickerShow(e.label)}'],['L=`${r.label}: ${F}`','L=`${__t3PickerString(r.label,n)}: ${__t3PickerString(F,n)}`'],['f=r.label,p=P','f=__t3PickerString(r.label,n),p=P']]);
  s=section(s,'lH','var uH=',[['children:s}', 'children:__t3PickerShow(s)}']]);
  s=section(s,'dH','function fH(', [['children:[o,e.label]', 'children:[o,__t3PickerShow(e.label)]']]);
  return replaceOnce(s,'function YV(e,t){',helper+'function YV(e,t){');
}
