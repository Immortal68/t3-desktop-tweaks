import { sha256, readPacked } from './asar.mjs';
import { createContextIndicator } from './indicator-runtime.mjs';

export const MARKER = 'T3_CONTEXT_INDICATOR_V1';
export const VERSION = '0.1.14';
export const ASSET = 'apps/server/dist/client/assets/ThreadRouteView-DndkhCBu.js';
export const ORIGINAL_SHA256 = '78457834a409a92c772d2e83bfe1ce76aaf1de62a4b468ee675f20ada29fcf01';
const assetPattern = /^apps\/server\/dist\/client\/assets\/ThreadRouteView-[\w-]+\.js$/;
const I = 't3ContextIndicatorV1';
const slot = `(0,$.jsx)(${I}.Slot,{})`;
const collapsedSlot = `(0,$.jsx)(${I}.Slot,{collapsed:!0})`;
const mobileSlot = `(0,$.jsx)(${I}.Slot,{mobileOnly:!0})`;
const bootstrap = `;/* ${MARKER} */ var ${I}=(${createContextIndicator.toString()})(Z,$.jsx,W,{Root:cr,Trigger:en,Content:Yt});\n`;

const pendingStart = '(np=bs?(0,$.jsx)(`div`,{"data-chat-composer-mobile-pending-actions":`true`,className:`absolute bottom-0 right-0 flex items-center justify-end gap-1`,children:(0,$.jsx)(UL,';
const edits = [
  ['runtime initialization', 'var Q=r(),$=e(t(),1);function FE(e)', `var Q=r(),$=e(t(),1)${bootstrap}function FE(e)`],
  ['ThreadRouteView cache capacity', 'function rY(e){let t=(0,Q.c)(885)', 'function rY(e){let t=(0,Q.c)(886)'],
  ['shared usage provider', 'let Iy;t[715]!==J.isSaving||t[716]!==jy.Host||t[717]!==Fy?(Iy=(0,$.jsx)(jy.Host,{inert:J.isSaving,"aria-busy":J.isSaving,children:Fy}),t[715]=J.isSaving,t[716]=jy.Host,t[717]=Fy,t[718]=Iy):Iy=t[718];',
    `let Iy;t[715]!==J.isSaving||t[716]!==jy.Host||t[717]!==Fy||t[885]!==Jc?(Iy=(0,$.jsx)(jy.Host,{inert:J.isSaving,"aria-busy":J.isSaving,children:(0,$.jsx)(${I}.Context.Provider,{value:Jc??null,children:Fy})}),t[715]=J.isSaving,t[716]=jy.Host,t[717]=Fy,t[885]=Jc,t[718]=Iy):Iy=t[718];`],
  ['expanded footer before primary actions', 'children:bu}),(0,$.jsxs)(JL,{compact:Aa', `children:bu}),qa?null:${slot},(0,$.jsxs)(JL,{compact:Aa`],
  ['collapsed mobile before primary action', '$_tree:`Ask anything...`})}),cu,(0,$.jsx)(HL,', `$_tree:\`Ask anything...\`})}),cu,${collapsedSlot},(0,$.jsx)(HL,`],
  ['Composer cache capacity', 'MH=(0,Z.memo)(function(e){let t=(0,Q.c)(1177)', 'MH=(0,Z.memo)(function(e){let t=(0,Q.c)(1178)'],
  ['mobile pending-actions cache dependency', '||t[1124]!==bs?(np=', '||t[1124]!==bs||t[1177]!==qc.state.phase?(np='],
  ['mobile pending-actions start', pendingStart, pendingStart.replace('(0,$.jsx)(`div`', '(0,$.jsxs)(`div`').replace('children:', `children:[qc.state.phase===\`idle\`?${mobileSlot}:null,`)],
  ['mobile pending-actions end', 'onPreviousPendingQuestion:Ke,onInterrupt:Rd})}):null,t[1117]=s', 'onPreviousPendingQuestion:Ke,onInterrupt:Rd})]}):null,t[1117]=s'],
  ['mobile pending-actions cache write', 't[1124]=bs,t[1125]=np):np=t[1125]', 't[1124]=bs,t[1177]=qc.state.phase,t[1125]=np):np=t[1125]'],
];

const usageAnchors = [
  ['native context computation', 'Jc=nm(ze??[],Re,Le)'],
  ['Thread Details receives same object', 'contextWindow:Jc},taskList:ey'],
  ['Thread Details visibility gate', 'context:n.context&&e.usage.contextWindow?(0,$.jsx)(jG,{usage:e.usage.contextWindow}):null'],
  ['native context renderer', 'function jG(e){let t=(0,Q.c)(31),{usage:n}=e'],
  ['Composer invocation', 'Ny=dd?(0,$.jsx)(MH,{canOperateThread:h'],
];

function unique(source, needle, label) {
  const at = source.indexOf(needle);
  if (at === -1 || source.indexOf(needle, at + needle.length) !== -1) {
    throw new Error(`Expected one ${label} anchor; unsupported or damaged ThreadRouteView bundle`);
  }
  return at;
}

export function patchThreadRoute(bytes) {
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  const existing = source.includes(MARKER);
  let original = source;
  if (existing) {
    unique(source, MARKER, 'patch marker');
    for (const [label, before, after] of [...edits].reverse()) {
      const at = unique(original, after, `patched ${label}`);
      original = original.slice(0, at) + before + original.slice(at + after.length);
    }
  }
  const originalHash = sha256(Buffer.from(original));
  if (originalHash !== ORIGINAL_SHA256) throw new Error(`Unsupported ThreadRouteView SHA-256: ${originalHash}`);
  const usage = usageAnchors.map(([name, anchor]) => ({ name, index: unique(original, anchor, name), anchor }));
  const anchors = edits.map(([name, before]) => ({ name, index: unique(original, before, name) }));
  let patched = original;
  for (const [label, before, after] of edits) {
    const at = unique(patched, before, label);
    patched = patched.slice(0, at) + after + patched.slice(at + before.length);
  }
  if (existing && patched !== source) throw new Error('Invalid patched bundle');
  return { state: existing ? 'patched' : 'original', bytes: existing ? bytes : Buffer.from(patched), usage, anchors };
}

export function inspectRoute(archive) {
  const candidates = [...archive.entries.keys()].filter((name) => assetPattern.test(name));
  if (candidates.length !== 1 || candidates[0] !== ASSET) throw new Error(`Expected only ${ASSET}; found ${candidates.join(', ') || '(none)'}`);
  const pkg = JSON.parse(readPacked(archive, 'package.json'));
  if (pkg.name !== 't3code-server' || pkg.version !== VERSION) throw new Error(`Expected t3code-server ${VERSION}, found ${pkg.name} ${pkg.version}`);
  const original = readPacked(archive, ASSET);
  const file = archive.entries.get(ASSET).entry;
  const assetHash = sha256(original);
  if (file.integrity?.algorithm !== 'SHA256' || file.integrity.hash !== assetHash) throw new Error('ThreadRouteView does not match ASAR integrity metadata');
  return { ...patchThreadRoute(original), assetHash, assetSize: file.size, offset: file.offset };
}
