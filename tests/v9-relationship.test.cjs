const test=require('node:test'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{join}=require('node:path');
const mod=()=>import(pathToFileURL(join(__dirname,'../v9-preview/relationship.js')).href);
const office={organization:'市役所'};
test('an unset person with a workplace counts as work; without one, only as everyone',async()=>{
  const {relationshipKinds,matchesRelationshipFilter,relationshipLine}=await mod();
  assert.deepEqual(relationshipKinds({},office),['work']);
  assert.deepEqual(relationshipKinds({},null),[]);
  assert.equal(matchesRelationshipFilter({},office,'work'),true);
  assert.equal(matchesRelationshipFilter({},office,'private'),false);
  for(const id of ['work','private','other'])assert.equal(matchesRelationshipFilter({},null,id),false);
  assert.equal(matchesRelationshipFilter({},null,'all'),true);
  assert.equal(relationshipLine({},office,'市役所'),'市役所');
  assert.equal(relationshipLine({},null,'所属未登録'),'所属未登録');
});
test('a friend shows the connection, and a colleague who is a friend shows both and is in both lists',async()=>{
  const {relationshipLine,matchesRelationshipFilter,relationshipSearchText}=await mod();
  const friend={relationship_kinds:['friend'],connection_note:' 大学の友人 '};
  assert.equal(relationshipLine(friend,null,'所属未登録'),'大学の友人');
  assert.equal(relationshipLine({relationship_kinds:['family','friend']},null,'所属未登録'),'家族・友人');
  assert.equal(relationshipLine(friend,office,'市役所'),'大学の友人');
  const both={relationship_kinds:['work','friend'],connection_note:'釣り仲間'};
  assert.equal(relationshipLine(both,office,'市役所'),'市役所 · 釣り仲間');
  assert.equal(relationshipLine(both,null,'所属未登録'),'釣り仲間');
  assert.equal(matchesRelationshipFilter(both,office,'work'),true);
  assert.equal(matchesRelationshipFilter(both,office,'private'),true);
  assert.match(relationshipSearchText(friend),/大学の友人 友人/);
  assert.equal(relationshipSearchText({relationship_kinds:['work'],connection_note:'x'}),'');
});
test('saved values are ordered, known kinds only, and empty choices return to unset',async()=>{
  const {relationshipValues}=await mod();
  assert.deepEqual(relationshipValues(['friend','work','bogus'],' '),{relationship_kinds:['work','friend'],connection_note:null});
  assert.deepEqual(relationshipValues([],'x'),{relationship_kinds:null,connection_note:'x'});
  assert.equal(relationshipValues(['other'],'あ'.repeat(120)).connection_note.length,100);
});
