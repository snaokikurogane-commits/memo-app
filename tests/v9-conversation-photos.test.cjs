const test=require('node:test'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{join}=require('node:path');
const jpeg=require('node:fs').readFileSync(join(__dirname,'fixtures/tiny-jpeg.txt'),'utf8').trim();
const path='c1/12345678-1234-1234-1234-123456789abc.jpg';
const load=()=>import(pathToFileURL(join(__dirname,'../v9-preview/conversation-photos.js')).href);
const blob=()=>new Blob([Buffer.from(jpeg,'base64')],{type:'image/jpeg'});
test('conversation photos validate scope, count, duplicate and canonical paths',async()=>{
  const {conversationPhotoPaths,validateConversationPhotoPaths,MAX_CONVERSATION_PHOTOS}=await load();
  assert.equal(MAX_CONVERSATION_PHOTOS,4);
  assert.deepEqual(conversationPhotoPaths({conversation_id:'c1',photo_paths:[path]}),[path]);
  assert.deepEqual(conversationPhotoPaths({conversation_id:'other',photo_paths:[path]}),[]);
  for(const value of [[path,path],['c1/../x.jpg'],[path.replace('abc','ABC')],{},[1],Array(5).fill(path)])assert.throws(()=>validateConversationPhotoPaths(value,'c1'),/写真/);
});
test('stable uploads recover a lost response or conflict only for identical bytes',async()=>{
  const {ConversationPhotoStore}=await load();let uploads=0,stored=null;
  const client={storage:{from(name){assert.equal(name,'conversation-photos');return {
    async upload(p,b,options){uploads++;assert.equal(options.upsert,false);if(!stored)stored=b;return {error:Error('response lost')};},
    async download(){return {data:stored,error:null};}
  };}}};
  const store=new ConversationPhotoStore(client);assert.equal(await store.ensure(path,blob()),path);assert.equal(await store.ensure(path,blob()),path);assert.equal(uploads,2);
  stored=new Blob([new Uint8Array([1])]);await assert.rejects(store.ensure(path,blob()),/一致/);
});
test('collection fails on invalid references or missing media and reports complete JPEG data',async()=>{
  const {collectConversationPhotoMedia}=await load();
  assert.deepEqual(await collectConversationPhotoMedia([{conversation_id:'c1',photo_paths:[path]}],async()=>blob()),[{path,mime:'image/jpeg',base64:jpeg}]);
  await assert.rejects(collectConversationPhotoMedia([{conversation_id:'c2',photo_paths:[path]}],async()=>blob()),/写真/);
  await assert.rejects(collectConversationPhotoMedia([{conversation_id:'c1',photo_paths:[path]}],async()=>{throw Error('offline');}),/写真/);
});
test('cleanup refuses referenced or unverifiable media and deletes only confirmed unused paths',async()=>{
  const {ConversationPhotoStore}=await load();let row={photo_paths:[path]},removed=0;
  const client={storage:{from:()=>({remove:async paths=>{assert.deepEqual(paths,[path]);removed++;return {error:null};}})},
    from:()=>({select(){return this;},eq(key,value){assert.equal(key,'conversation_id');assert.equal(value,'c1');return this;},maybeSingle(){return Promise.resolve({data:row,error:null});}})};
  const store=new ConversationPhotoStore(client);
  assert.equal(await store.removeIfUnused(path),false);assert.equal(removed,0);
  row=undefined;await assert.rejects(store.removeIfUnused(path),/確認/);assert.equal(removed,0);
  row=null;assert.equal(await store.removeIfUnused(path),true);assert.equal(removed,1);
});
test('upload failures without a confirmed identical object remain retryable errors',async()=>{
  const {ConversationPhotoStore}=await load();let uploads=0;
  const store=new ConversationPhotoStore({storage:{from:()=>({async upload(){uploads++;throw Error('offline');},async download(){return {data:null,error:Error('unavailable')};}})}});
  await assert.rejects(store.ensure(path,blob()),/offline/);assert.equal(uploads,1);
  await assert.rejects(store.ensure(path,new Blob(['broken'],{type:'image/jpeg'})),/写真/);assert.equal(uploads,1);
});
