import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBoard, normalizeBoard, selectionData } from './board-model.js';

test('圈选结果保留文字、公式和笔迹的原始数据', () => {
  const board = emptyBoard();
  board.notes.push({id:'formula',kind:'math',x:20,y:20,width:160,height:100,content:'y=\\sin x'});
  board.notes.push({id:'outside',kind:'text',x:500,y:500,width:160,height:100,content:'外部'});
  board.strokes.push({id:'ink',color:'#314eae',width:4,points:[{x:10,y:10},{x:80,y:70}]});
  const selected = selectionData(board,{x:0,y:0,width:200,height:200});
  assert.equal(selected.notes.length,1);
  assert.equal(selected.notes[0].content,'y=\\sin x');
  assert.equal(selected.strokes.length,1);
  assert.deepEqual(selected.strokes[0].points,board.strokes[0].points);
});

test('导入白板会拒绝重复 ID 和异常笔迹', () => {
  const board = emptyBoard();
  board.notes.push({id:'same',kind:'text',x:0,y:0,width:160,height:100,content:'a'});
  board.strokes.push({id:'same',color:'#314eae',width:4,points:[{x:0,y:0}]});
  assert.throws(()=>normalizeBoard(board),/重复/);
  board.strokes[0].id='other'; board.strokes[0].points=[{x:Infinity,y:0}];
  assert.throws(()=>normalizeBoard(board),/笔迹/);
});
