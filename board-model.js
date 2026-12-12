export const BOARD_VERSION = 1;
export const STORAGE_KEY = 'math-whiteboard-project-v1';

export function emptyBoard() { return { version: BOARD_VERSION, notes: [], strokes: [] }; }

const finite = value => typeof value === 'number' && Number.isFinite(value);
const point = value => value && finite(value.x) && finite(value.y) && Math.abs(value.x) < 1e7 && Math.abs(value.y) < 1e7;

export function normalizeBoard(raw) {
  if (!raw || raw.version !== BOARD_VERSION || !Array.isArray(raw.notes) || !Array.isArray(raw.strokes)) throw new Error('白板 JSON 版本或格式不正确。');
  if (raw.notes.length + raw.strokes.length > 10000) throw new Error('白板内容过多。');
  const ids = new Set();
  const unique = id => { if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('白板对象 ID 无效或重复。'); ids.add(id); return id; };
  const notes = raw.notes.map(note => {
    if (!point(note) || !finite(note.width) || !finite(note.height) || note.width < 100 || note.width > 3000 || note.height < 70 || note.height > 3000 || !['text','math'].includes(note.kind)) throw new Error('文字框格式不正确。');
    if (typeof note.content !== 'string' || note.content.length > 20000) throw new Error('文字或公式过长。');
    return { id: unique(note.id), kind: note.kind, x: note.x, y: note.y, width: note.width, height: note.height, content: note.content };
  });
  const strokes = raw.strokes.map(stroke => {
    if (!Array.isArray(stroke.points) || !stroke.points.length || stroke.points.length > 20000 || !stroke.points.every(point) || !finite(stroke.width) || stroke.width < 1 || stroke.width > 50 || !/^#[0-9a-fA-F]{6}$/.test(stroke.color)) throw new Error('笔迹格式不正确。');
    return { id: unique(stroke.id), color: stroke.color, width: stroke.width, points: stroke.points.map(p => ({ x: p.x, y: p.y })) };
  });
  return { version: BOARD_VERSION, notes, strokes };
}

export function normalizeRect(rect) {
  if (!rect || ![rect.x,rect.y,rect.width,rect.height].every(finite) || rect.width < 1 || rect.height < 1) throw new Error('选区范围无效。');
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

const overlaps = (a,b) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
export function selectionData(board, rect) {
  const region = normalizeRect(rect);
  const notes = board.notes.filter(n => overlaps(n,region)).map(n => ({...n}));
  const strokes = board.strokes.filter(s => {
    const xs = s.points.map(p=>p.x), ys = s.points.map(p=>p.y);
    return overlaps({x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs)+0.001,height:Math.max(...ys)-Math.min(...ys)+0.001},region);
  }).map(s => ({...s, points:s.points.map(p=>({...p}))}));
  return { version: BOARD_VERSION, region, notes, strokes };
}
