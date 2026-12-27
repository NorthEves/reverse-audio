import test from 'node:test';
import assert from 'node:assert/strict';
import {verdict,slotChange,changeRound,summary} from '../game.js';
const open={to:'b',from:'a',guesses:[],answer:'Karotte',status:'open'};
test('Kleinschreibung, doppelte Leerzeichen und Umlaute',()=>{
  assert.equal(verdict('  FÜR    Dich ', 'fu\u0308r dich'), 'solved');
  assert.equal(verdict('  karotte', 'Karotte'), 'solved');
});
test('Tippfehler, Vertauscher, kurze Wörter',()=>{
  for (const word of ['krotte','karoTTEs','karotet','karootE','karottey','kaRotTeA']) assert.equal(verdict(word,'karotte'),'near',word);
  assert.equal(verdict('Kuh','Kau'),'miss');
  assert.equal(verdict('katze','Matte'),'miss');
  assert.deepEqual(changeRound(open,'guess','Karote','b'),{near:true});
});
test('Richtig geraten ohne Sprachnachricht, Ratehistorie',()=>{
  const after = {...open,...changeRound(open,'guess','Hase','b')};
  assert.deepEqual(changeRound(after,'guess','karotte','b'),{guesses:['Hase','karotte'],status:'solved'});
  assert.deepEqual(open.guesses,[]);
});
test('Nur Empfänger kann eine offene Runde abschließen',()=>{
  assert.throws(()=>changeRound(open,'revealed','','a'));
  assert.throws(()=>changeRound({...open,status:'revealed'},'guess','Karotte','b'));
  assert.equal(changeRound(open,'revealed','','b').status,'revealed');
});
test('Fünf offene Runden, Abschluss gibt Platz frei',()=>{
  let ids=[];
  for(const id of '12345') ids=slotChange(ids,id,true);
  assert.throws(()=>slotChange(ids,'6',true));
  assert.deepEqual(slotChange(slotChange(ids,'2',false),'6',true),['1','3','4','5','6']);
});
test('Abbruch und laufende Runde zählen nicht als Niederlage',()=>{
  const rounds=['cancelled','revealed','solved','open'].map(status=>({...open,status,guesses:['Wort']}));
  assert.deepEqual(summary(rounds,'b'),{solved:1,completed:2,guesses:2});
});
