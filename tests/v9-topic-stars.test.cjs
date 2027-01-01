const test=require('node:test'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{join}=require('node:path');
const mod=()=>import(pathToFileURL(join(__dirname,'../v9-preview/topic-stars.js')).href);
const talk=(id,note,created_at='2026-10-01T00:00:00+00:00',recap='')=>({conversation_id:id,note,recap,created_at});
const detail=(conversations,person={},familyMembers=[])=>({person,conversations,familyMembers});
const heard=states=>states.filter(item=>item.heard).map(item=>item.star.id);

test('memos light their themes, and the newest matching memo is the source',async()=>{
  const {topicStarStates,topicStars}=await mod();
  const states=topicStarStates(detail([talk('new','駅前のラーメン屋がお気に入り。'),talk('old','娘さんとランチに行った')]));
  assert.deepEqual(heard(states),['food','family']);
  assert.equal(states[0].source.conversation_id,'new');
  assert.equal(states.find(item=>item.star.id==='family').source.conversation_id,'old');
  assert.equal(topicStars.length,9);
  for(const star of topicStars)assert.equal(star.questions.length,3);
});
test('recap, full-width letters and registered hobbies or family count too',async()=>{
  const {topicStarStates}=await mod();
  assert.deepEqual(heard(topicStarStates(detail([talk('a','','2026-10-01T00:00:00Z','ＹｏｕＴｕｂｅをよく見る')]))),['game']);
  assert.deepEqual(heard(topicStarStates(detail([],{profile_tags:['サッカー','コーヒー','釣り','その他']}))),['food','sports','hobby']);
  assert.deepEqual(heard(topicStarStates(detail([],{children_present:true}))),['family']);
  assert.deepEqual(heard(topicStarStates(detail([],{},[{relationship:'child'}]))),['family']);
});
test('suggestions are three open themes and never family',async()=>{
  const {topicStarStates,suggestedStars}=await mod();
  assert.deepEqual(suggestedStars(topicStarStates(detail([]))),['food','travel','hobby']);
  const most=detail([talk('a','ご飯 旅行 趣味 映画 地元 スポーツ 部活')]);
  assert.deepEqual(suggestedStars(topicStarStates(most)),['work']);
});
test('a correction survives, a later memo lights the star again, and redundant corrections are dropped',async()=>{
  const {topicStarStates,correctedTopicStars}=await mod();
  const base=detail([talk('a','仕事が忙しい')]);
  const off=correctedTopicStars(base,'work',false,new Date('2026-12-01T00:00:00Z'));
  assert.deepEqual(off,{work:'2026-12-01T00:00:00.000Z'});
  const corrected={...base,person:{topic_stars:off}};
  assert.deepEqual(heard(topicStarStates(corrected)),[]);
  assert.deepEqual(heard(topicStarStates({...corrected,conversations:[talk('b','異動になった','2026-12-02T00:00:00Z'),...base.conversations]})),['work']);
  assert.equal(correctedTopicStars(corrected,'work',true),null);
  const on=correctedTopicStars(base,'sports',true);
  assert.deepEqual(on,{sports:true});
  assert.deepEqual(heard(topicStarStates({...base,person:{topic_stars:on}})),['work','sports']);
  assert.equal(correctedTopicStars({...base,person:{topic_stars:on}},'sports',false),null);
});
test('a registered hobby can also be set back to not yet',async()=>{
  const {topicStarStates,correctedTopicStars}=await mod();
  const base=detail([],{profile_tags:['ゴルフ']});
  const topic_stars=correctedTopicStars(base,'sports',false);
  assert.deepEqual(heard(topicStarStates({...base,person:{...base.person,topic_stars}})),[]);
});
test('the excerpt is the matching line of a long memo, shortened around the word',async()=>{
  const {topicExcerpt,topicStars}=await mod();
  const star=topicStars.find(item=>item.id==='travel');
  assert.equal(topicExcerpt(talk('a','仕事の話\r\n・9月に旅行へ行く / チョコ'),star),'9月に旅行へ行く');
  const long=topicExcerpt(talk('a','あ'.repeat(100)+'旅行'+'い'.repeat(100)),star);
  assert.ok(long.includes('旅行') && long.length<=81);
});
