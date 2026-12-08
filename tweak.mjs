import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPacked, sha256, sha256File, verifyAsar, withAsar, writeAsar } from './src/asar.mjs';
import { assertDesktopClosed, desktopPaths, inspectDesktop } from './src/desktop.mjs';
import { ASSET, inspectRoute } from './src/patch-thread-route.mjs';
import { iconAsset, patchIcons } from './src/icons.mjs';
import { patchPicker } from './src/picker.mjs';

export const STOCK = 'c4f39ab47fbef6984e504ccddbdeb40d85e00d9b3464bb0d9265e172df6b2836';
const verify = a => verifyAsar(a,{allowSignedSidecars:true}).files;
const exclusive = constants.COPYFILE_EXCL;

export function build(input,unpacked,dir,icons) {
  assert.equal(sha256File(input),STOCK,'Unsupported archive: expected the original Windows x64 T3 Code 0.1.14 build.');
  const side={unpackedRoot:unpacked};
  const edits=new Map();
  const before=withAsar(input,a=>{
    const route=inspectRoute(a);
    edits.set(ASSET,Buffer.from(patchPicker(route.bytes.toString())));
    if(icons) edits.set(iconAsset,patchIcons(readPacked(a,iconAsset),...icons));
    return verify(a);
  },side);
  let prev=input, i=0;
  for(const [asset,bytes] of edits){
    const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:bytes});
    assert.equal(syntax.status,0,syntax.stderr?.toString());
    const next=join(dir,'step-'+(++i)+'.asar');
    withAsar(prev,a=>writeAsar(a,next,{path:asset,bytes}),side);
    prev=next;
  }
  withAsar(prev,a=>{
    const after=verify(a);
    assert.deepEqual([...after.keys()],[...before.keys()]);
    for(const [k,v] of before) assert.equal(after.get(k).sha256,edits.has(k)?sha256(edits.get(k)):v.sha256,k);
  },side);
  return prev;
}

function main([action,...args]) {
  if(!['check','apply','restore'].includes(action)) throw Error('Usage: node tweak.mjs check|apply|restore [--icons <DeepSeek app.asar> <Doubao icon.ico>]');
  const icons=args.length?args.slice(1):null;
  if(icons && (action==='restore'||args[0]!=='--icons'||icons.length!==2)) throw Error('Invalid arguments.');
  if(process.platform!=='win32') throw Error('Requires Windows.');
  const input=join(process.env.LOCALAPPDATA,'Programs','t3code','resources','server.asar');
  const desktop=desktopPaths(input);
  if(!desktop) throw Error('T3 Code desktop installation not found.');
  const evidence=inspectDesktop(desktop);
  if(evidence.version!=='0.1.14'||!evidence.reviewedLaunchCode||!evidence.integrityFuseKnownDisabled||
    evidence.appHeaderSHA256!==evidence.embeddedAppHeaderSHA256) throw Error('Unrecognized desktop installation.');
  const backups=join(homedir(),'.t3','backups','t3-desktop-tweaks');
  const backup=join(backups,'original.asar'), manifest=join(backups,'manifest.json');
  const current=sha256File(input);
  const saved=existsSync(manifest)?JSON.parse(readFileSync(manifest,'utf8')):null;
  if(action==='restore' && current===STOCK) { console.log('Already stock.'); return; }
  if(action==='apply' && saved?.patched===current && current!==STOCK) {
    if(saved.icons!==Boolean(icons))throw Error('Restore first to change selected features.');
    console.log('Already applied.'); return;
  }
  if(action!=='restore' && current!==STOCK)throw Error('Not the reviewed stock build; no files changed.');
  if(action==='restore' && (!saved || saved.patched!==current || sha256File(backup)!==STOCK))throw Error('Backup does not match current installation.');
  if(action!=='restore')withAsar(input,a=>assert.equal(a.headerHash,evidence.embeddedServerHeaderSHA256));
  if(action!=='check')assertDesktopClosed(desktop);
  const staging=mkdtempSync(join(action==='check'?tmpdir():dirname(input),'t3-tweaks-'));
  try{
    let candidate;
    if(action==='restore'){candidate=join(staging,basename(input));copyFileSync(backup,candidate,exclusive);}
    else candidate=build(input,input+'.unpacked',staging,icons);
    const wanted=sha256File(candidate);
    if(action==='restore')assert.equal(wanted,STOCK);
    if(action==='check'){console.log('Dry run passed. SHA-256: '+wanted);return;}
    if(action==='apply'){
      mkdirSync(backups,{recursive:true});
      if(!existsSync(backup))copyFileSync(input,backup,exclusive);
      assert.equal(sha256File(backup),STOCK);
      const pending=join(backups,'manifest-'+process.pid+'.tmp');
      writeFileSync(pending,JSON.stringify({patched:wanted,icons:Boolean(icons)}),{flag:'wx'});
      renameSync(pending,manifest);
    }
    assertDesktopClosed(desktop);
    assert.equal(sha256File(input),current,'Installation changed during staging.');
    renameSync(candidate,input);
    assert.equal(sha256File(input),wanted);
    console.log(action==='restore'?'Restored stock archive.':'Applied and verified. Start T3 Code normally.');
  }finally{rmSync(staging,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}
}
