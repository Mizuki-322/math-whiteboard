import { MathfieldElement } from './vendor/mathlive/mathlive.min.js';
import { BOARD_VERSION, STORAGE_KEY, emptyBoard, normalizeBoard, selectionData } from './board-model.js';
import { initMathKeyboard, refreshMathKeyboard } from './math-keyboard.js';

MathfieldElement.fontsDirectory = './vendor/mathlive/fonts';
MathfieldElement.soundsDirectory = null;
MathfieldElement.plonkSound = null;

const $ = id => document.getElementById(id);
const viewport = $('viewport'), world = $('world'), inkLayer = $('inkLayer'), noteLayer = $('noteLayer');
const selectionBox = $('selectionBox');
let board;
try { board = normalizeBoard(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); }
catch { board = emptyBoard(); }
let tool = 'select', zoom = 1, pan = { x: 75, y: 72 }, selectedNote = null, selectedRect = null;
let gesture = null, draftStroke = null, spacePressed = false, toastTimer;
const history = [], future = [], noteObservers = [];
const pen = { color: '#314eae', width: 4 };

function id() { return globalThis.crypto?.randomUUID?.() || `item-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
  $('saveStatus').textContent = '已保存在此浏览器';
}
function checkpoint() {
  history.push(JSON.stringify(board)); if (history.length > 80) history.shift();
  future.length = 0; updateHistoryButtons();
}
function updateHistoryButtons() { $('undo').disabled = !history.length; $('redo').disabled = !future.length; }
function changed({ notes = true, strokes = true } = {}) { save(); if (notes) renderNotes(); if (strokes) renderStrokes(); if (selectedRect) updateSelection(); updateHistoryButtons(); }
function announce(message) { const toast = $('toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 3200); }
function pointAt(event) { const r = viewport.getBoundingClientRect(); return { x: (event.clientX-r.left-pan.x)/zoom, y: (event.clientY-r.top-pan.y)/zoom }; }
function screenAt(point) { return { x: point.x*zoom+pan.x, y: point.y*zoom+pan.y }; }
function setView() {
  world.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  viewport.style.backgroundPosition = `${pan.x}px ${pan.y}px`;
  viewport.style.backgroundSize = `${24*zoom}px ${24*zoom}px`;
  $('zoomValue').textContent = `${Math.round(zoom*100)}%`;
  if (selectedRect) drawSelectionBox();
}
function setTool(next) {
  tool = next; viewport.dataset.tool = tool;
  document.querySelectorAll('[data-tool]').forEach(button => button.classList.toggle('active',button.dataset.tool === tool));
  if (next !== 'capture' && selectedRect) updateSelection();
}
function pathFor(points) {
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} l 0.01 0`;
  return points.map((p,i) => `${i?'L':'M'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
}
function renderStrokes() {
  inkLayer.replaceChildren();
  for (const stroke of [...board.strokes, ...(draftStroke ? [draftStroke] : [])]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',pathFor(stroke.points)); path.setAttribute('stroke',stroke.color);
    path.setAttribute('stroke-width',stroke.width); path.dataset.id = stroke.id;
    inkLayer.append(path);
  }
}
function setSelectedNote(noteId) {
  selectedNote = noteId;
  noteLayer.querySelectorAll('.note').forEach(el => el.classList.toggle('selected',el.dataset.id === noteId));
}
function makeNote(kind, x, y, content = '') {
  const note = { id:id(), kind, x, y, width:260, height:150, content };
  checkpoint(); board.notes.push(note); changed({strokes:false}); setSelectedNote(note.id);
  const el = [...noteLayer.children].find(child => child.dataset.id === note.id);
  el?.querySelector('textarea,math-field')?.focus();
  return note;
}
function renderNotes() {
  noteObservers.splice(0).forEach(observer => observer.disconnect());
  noteLayer.replaceChildren();
  for (const note of board.notes) {
    const el = document.createElement('article'); el.className = `note${selectedNote === note.id ? ' selected' : ''}`;
    el.dataset.id = note.id; el.style.left = `${note.x}px`; el.style.top = `${note.y}px`;
    el.style.width = `${note.width}px`; el.style.height = `${note.height}px`;
    const head = document.createElement('div'); head.className = 'note-head';
    const label = document.createElement('strong'); label.textContent = note.kind === 'math' ? '数学公式' : '文字';
    const actions = document.createElement('div');
    const toggle = document.createElement('button'); toggle.type = 'button'; toggle.textContent = note.kind === 'math' ? '添加文字' : '添加公式'; toggle.title = '在空框内切换类型，或在旁边添加新框';
    toggle.addEventListener('click',event => {
      event.stopPropagation();
      const nextKind = note.kind === 'math' ? 'text' : 'math';
      if (note.content.trim()) makeNote(nextKind,note.x+28,note.y+note.height+20);
      else { checkpoint(); note.kind=nextKind; changed({strokes:false}); setSelectedNote(note.id); noteLayer.querySelector('.note.selected textarea, .note.selected math-field')?.focus(); }
      refreshMathKeyboard();
    });
    const remove = document.createElement('button'); remove.type='button'; remove.textContent='×'; remove.setAttribute('aria-label','删除文字框');
    remove.addEventListener('click', event => { event.stopPropagation(); checkpoint(); board.notes = board.notes.filter(n => n.id !== note.id); selectedNote = null; changed({strokes:false}); });
    actions.append(toggle,remove); head.append(label,actions); el.append(head);
    let editor;
    if (note.kind === 'math') {
      editor = document.createElement('math-field'); editor.dataset.mathInput = ''; editor.dataset.keyboardVars = 'x y t a b n'; editor.dataset.keyboardLabel = '白板公式';
      editor.mathVirtualKeyboardPolicy = 'manual'; editor.smartFence = true; editor.value = note.content;
      editor.addEventListener('input',() => { note.content = editor.value; save(); if (selectedRect) updateSelection(); });
    } else {
      editor = document.createElement('textarea'); editor.placeholder = '输入文字…'; editor.value = note.content;
      editor.addEventListener('input',() => { note.content = editor.value; save(); if (selectedRect) updateSelection(); });
    }
    editor.addEventListener('focus',() => { if (note.content) checkpoint(); setSelectedNote(note.id); });
    el.append(editor);
    el.addEventListener('pointerdown',event => { event.stopPropagation(); setSelectedNote(note.id); });
    head.addEventListener('pointerdown',event => {
      if (event.target.closest('button') || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation(); checkpoint(); setSelectedNote(note.id);
      const start = pointAt(event), origin = {x:note.x,y:note.y};
      head.setPointerCapture(event.pointerId);
      const move = e => { const p=pointAt(e); note.x=origin.x+p.x-start.x; note.y=origin.y+p.y-start.y; el.style.left=`${note.x}px`; el.style.top=`${note.y}px`; };
      const end = () => { head.removeEventListener('pointermove',move); head.removeEventListener('pointerup',end); head.removeEventListener('pointercancel',end); save(); if (selectedRect) updateSelection(); };
      head.addEventListener('pointermove',move); head.addEventListener('pointerup',end); head.addEventListener('pointercancel',end);
    });
    const observer = new ResizeObserver(() => {
      const width = Math.round(el.offsetWidth), height = Math.round(el.offsetHeight);
      if (width !== note.width || height !== note.height) { note.width = width; note.height = height; save(); if (selectedRect) updateSelection(); }
    });
    observer.observe(el); noteObservers.push(observer);
    noteLayer.append(el);
  }
}
function eraseNear(p) {
  const radius = 13/zoom;
  const before = board.strokes.length;
  const survivors = board.strokes.filter(stroke => !stroke.points.some(q => Math.hypot(q.x-p.x,q.y-p.y) < radius+stroke.width/2));
  if (survivors.length !== before) { checkpoint(); board.strokes=survivors; changed({notes:false}); }
}
function rectFrom(a,b) { return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)}; }
function drawSelectionBox() {
  const r = selectedRect; if (!r) { selectionBox.hidden=true; return; }
  const p = screenAt(r); selectionBox.hidden=false; selectionBox.style.left=`${p.x}px`; selectionBox.style.top=`${p.y}px`;
  selectionBox.style.width=`${r.width*zoom}px`; selectionBox.style.height=`${r.height*zoom}px`;
}
function drawCapture(data) {
  const canvas = $('capturePreview'), r=data.region;
  const factor = Math.min(2, 1600/Math.max(r.width,r.height));
  canvas.width = Math.max(1,Math.round(r.width*factor)); canvas.height = Math.max(1,Math.round(r.height*factor));
  const ctx = canvas.getContext('2d'); ctx.setTransform(factor,0,0,factor,-r.x*factor,-r.y*factor);
  ctx.fillStyle='#fff';ctx.fillRect(r.x,r.y,r.width,r.height);
  ctx.strokeStyle='#edf1f8';ctx.lineWidth=1;
  for(let x=Math.floor(r.x/24)*24;x<r.x+r.width;x+=24){ctx.beginPath();ctx.moveTo(x,r.y);ctx.lineTo(x,r.y+r.height);ctx.stroke();}
  for(let y=Math.floor(r.y/24)*24;y<r.y+r.height;y+=24){ctx.beginPath();ctx.moveTo(r.x,y);ctx.lineTo(r.x+r.width,y);ctx.stroke();}
  ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.width,r.height);ctx.clip();
  for(const s of data.strokes){ctx.strokeStyle=s.color;ctx.lineWidth=s.width;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();s.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));if(s.points.length===1)ctx.lineTo(s.points[0].x+.01,s.points[0].y);ctx.stroke();}
  for(const n of data.notes){ctx.fillStyle='#fff';ctx.strokeStyle='#d4dff2';ctx.lineWidth=1;ctx.fillRect(n.x,n.y,n.width,n.height);ctx.strokeRect(n.x,n.y,n.width,n.height);ctx.fillStyle='#28406c';ctx.font='16px "Segoe UI",sans-serif';
    const lines=(n.kind==='math'?`公式 LaTeX: ${n.content}`:n.content).split('\n');let y=n.y+28;
    for(const line of lines){let current='';for(const word of line){if(ctx.measureText(current+word).width>n.width-24){ctx.fillText(current,n.x+12,y);y+=23;current='';if(y>n.y+n.height-10)break;}current+=word;}if(y>n.y+n.height-10)break;ctx.fillText(current,n.x+12,y);y+=23;if(y>n.y+n.height-10)break;}
  }
  ctx.restore();
}
function updateSelection() {
  drawSelectionBox(); $('emptySelection').hidden=!!selectedRect; $('selectionPanel').hidden=!selectedRect;
  if (!selectedRect) return;
  const data = selectionData(board,selectedRect); drawCapture(data);
  $('selectionSummary').textContent = `${data.notes.length} 个文字/公式框 · ${data.strokes.length} 条笔迹`;
}
function zoomAround(factor,clientX,clientY) {
  const r=viewport.getBoundingClientRect(),sx=clientX-r.left,sy=clientY-r.top;
  const wx=(sx-pan.x)/zoom,wy=(sy-pan.y)/zoom;
  zoom=Math.max(.2,Math.min(4,zoom*factor)); pan={x:sx-wx*zoom,y:sy-wy*zoom};setView();
}
viewport.addEventListener('pointerdown',event => {
  if(event.button!==0 || event.target.closest('.zoom-controls'))return;
  if(event.target.closest('.note') && !spacePressed)return;
  const p=pointAt(event); selectedNote=null;setSelectedNote(null);
  if(spacePressed || tool==='pan')gesture={kind:'pan',clientX:event.clientX,clientY:event.clientY,panX:pan.x,panY:pan.y};
  else if(tool==='pen'){draftStroke={id:id(),color:pen.color,width:pen.width,points:[p]};gesture={kind:'pen'};renderStrokes();}
  else if(tool==='capture'){gesture={kind:'capture',start:p};selectedRect={x:p.x,y:p.y,width:1,height:1};drawSelectionBox();}
  else if(tool==='text'){makeNote('text',p.x,p.y);setTool('select');return;}
  else if(tool==='eraser'){eraseNear(p);gesture={kind:'eraser'};}
  else return;
  viewport.setPointerCapture(event.pointerId);viewport.classList.add('is-dragging');event.preventDefault();
});
viewport.addEventListener('pointermove',event => {
  if(!gesture)return;const p=pointAt(event);
  if(gesture.kind==='pan'){pan={x:gesture.panX+event.clientX-gesture.clientX,y:gesture.panY+event.clientY-gesture.clientY};setView();}
  if(gesture.kind==='pen' && draftStroke){const last=draftStroke.points.at(-1);if(Math.hypot(p.x-last.x,p.y-last.y)>1/zoom){draftStroke.points.push(p);renderStrokes();}}
  if(gesture.kind==='capture'){selectedRect=rectFrom(gesture.start,p);drawSelectionBox();}
  if(gesture.kind==='eraser')eraseNear(p);
});
function endGesture(){if(!gesture)return;
  if(gesture.kind==='pen' && draftStroke){checkpoint();board.strokes.push(draftStroke);draftStroke=null;changed({notes:false});}
  if(gesture.kind==='capture'){if(selectedRect.width<8/zoom || selectedRect.height<8/zoom)selectedRect=null;updateSelection();}
  gesture=null;viewport.classList.remove('is-dragging');
}
viewport.addEventListener('pointerup',endGesture);viewport.addEventListener('pointercancel',endGesture);
viewport.addEventListener('wheel',event => {if(event.target.closest('.note'))return;event.preventDefault();zoomAround(event.deltaY<0?1.1:1/1.1,event.clientX,event.clientY);},{passive:false});
document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click',()=>setTool(button.dataset.tool)));
$('penColor').addEventListener('input',event => pen.color=event.target.value);
$('penWidth').addEventListener('input',event => {pen.width=Number(event.target.value);$('penWidthValue').textContent=pen.width;});
$('zoomIn').addEventListener('click',()=>{const r=viewport.getBoundingClientRect();zoomAround(1.2,r.left+r.width/2,r.top+r.height/2);});
$('zoomOut').addEventListener('click',()=>{const r=viewport.getBoundingClientRect();zoomAround(1/1.2,r.left+r.width/2,r.top+r.height/2);});
$('resetView').addEventListener('click',()=>{zoom=1;pan={x:75,y:72};setView();});
$('clearSelection').addEventListener('click',()=>{selectedRect=null;updateSelection();});
function restore(snapshot,other){other.push(JSON.stringify(board));board=normalizeBoard(JSON.parse(snapshot));selectedNote=null;changed();}
$('undo').addEventListener('click',()=>{if(history.length)restore(history.pop(),future);});
$('redo').addEventListener('click',()=>{if(future.length)restore(future.pop(),history);});
document.addEventListener('keydown',event=>{
  const editing=event.target.matches?.('textarea,math-field,input') || event.target.closest?.('math-field');
  if(event.code==='Space' && !editing){spacePressed=true;viewport.classList.add('space-pan');event.preventDefault();}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&!editing){event.preventDefault();(event.shiftKey?$('redo'):$('undo')).click();}
  if(editing||event.ctrlKey||event.metaKey||event.altKey)return;
  const shortcuts={v:'select',p:'pen',e:'eraser',t:'text',c:'capture',h:'pan'};
  if(shortcuts[event.key.toLowerCase()])setTool(shortcuts[event.key.toLowerCase()]);
  if(event.key==='Escape'){selectedRect=null;updateSelection();setTool('select');}
});
document.addEventListener('keyup',event=>{if(event.code==='Space'){spacePressed=false;viewport.classList.remove('space-pan');}});
window.addEventListener('blur',()=>{spacePressed=false;viewport.classList.remove('space-pan');});
async function copyText(text){await navigator.clipboard.writeText(text);announce('已复制到剪贴板');}
function downloadBlob(blob,filename){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('copyImage').addEventListener('click',async()=>{try{if(!selectedRect)return;const blob=await new Promise(resolve=>$('capturePreview').toBlob(resolve,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);announce('选区图片已复制，可以粘贴到聊天');}catch{announce('复制图片失败，请使用下载 PNG');}});
$('copyContext').addEventListener('click',async()=>{try{await copyText(JSON.stringify(selectionData(board,selectedRect),null,2));}catch{announce('复制失败，请检查浏览器权限');}});
$('downloadImage').addEventListener('click',()=>{if(!selectedRect)return;$('capturePreview').toBlob(blob=>downloadBlob(blob,'白板选区.png'),'image/png');});
$('copyBoard').addEventListener('click',async()=>{try{await copyText(JSON.stringify(board,null,2));}catch{announce('复制失败，请检查浏览器权限');}});
$('exportBoard').addEventListener('click',()=>downloadBlob(new Blob([JSON.stringify(board,null,2)],{type:'application/json'}),'白板.json'));
$('importBoard').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;try{const next=normalizeBoard(JSON.parse(await file.text()));checkpoint();board=next;selectedNote=null;selectedRect=null;changed();announce('白板已导入');}catch(error){announce(error.message||'导入失败');}event.target.value='';});

function addAgentNote(kind,input){
  if(!input || !Number.isFinite(input.x) || !Number.isFinite(input.y) || typeof input.content!=='string' || input.content.length>20000)throw new Error('需要有效的 x、y 和内容。');
  if ((input.width!==undefined && (!Number.isFinite(input.width) || input.width<100 || input.width>3000)) || (input.height!==undefined && (!Number.isFinite(input.height) || input.height<70 || input.height>3000))) throw new Error('文字框尺寸无效。');
  const note={id:id(),kind,x:input.x,y:input.y,width:input.width??260,height:input.height??150,content:input.content};
  normalizeBoard({version:BOARD_VERSION,notes:[note],strokes:[]});
  checkpoint();board.notes.push(note);changed({strokes:false});return {id:note.id};
}
function addAgentStroke(input){
  const stroke={id:id(),color:input?.color||'#314eae',width:input?.width||4,points:input?.points};
  const clean=normalizeBoard({version:BOARD_VERSION,notes:[],strokes:[stroke]}).strokes[0];
  checkpoint();board.strokes.push(clean);changed({notes:false});return {id:clean.id};
}
function registerAgentTools(){
  const registry=document.modelContext;if(typeof registry?.registerTool!=='function')return;
  const tools=[
    {name:'read_whiteboard',description:'Read the current whiteboard as structured notes, LaTeX formulas and vector strokes.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:()=>structuredClone(board)},
    {name:'read_whiteboard_selection',description:'Read the user-circled region and all notes, formulas and strokes intersecting it.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:()=>selectedRect?selectionData(board,selectedRect):{error:'用户尚未圈选区域'}},
    ...[['add_whiteboard_text','text'],['add_whiteboard_formula','math']].map(([name,kind])=>({name,description:kind==='math'?'Place a LaTeX formula box on the whiteboard.':'Place a text box on the whiteboard.',inputSchema:{type:'object',properties:{x:{type:'number'},y:{type:'number'},content:{type:'string'},width:{type:'number'},height:{type:'number'}},required:['x','y','content'],additionalProperties:false},execute:input=>addAgentNote(kind,input)})),
    {name:'add_whiteboard_stroke',description:'Add one vector stroke to annotate the whiteboard.',inputSchema:{type:'object',properties:{color:{type:'string'},width:{type:'number'},points:{type:'array',items:{type:'object',properties:{x:{type:'number'},y:{type:'number'}},required:['x','y'],additionalProperties:false}}},required:['points'],additionalProperties:false},execute:addAgentStroke}
  ];
  for(const tool of tools)try{Promise.resolve(registry.registerTool(tool)).catch(()=>{});}catch{}
}

setTool('select');setView();renderStrokes();renderNotes();updateSelection();updateHistoryButtons();initMathKeyboard();registerAgentTools();
