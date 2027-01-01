// Local, fictional data only. Run with NODE_PATH pointing to a Playwright install.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {readFileSync}=require('node:fs');
const {resolve,sep,extname,join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=resolve(__dirname,'../..');
let browser;
const origin='http://localhost:8799';
async function serveFixture(route) {
  try {
    const path=new URL(route.request().url()).pathname;
    if(path==='/fixture-mode.json')return route.fulfill({json:{}});
    if(path==='/v9-preview/config.js')return route.fulfill({
      contentType:'text/javascript',
      body:'window.PEOPLE_NOTEBOOK_CONFIG={supabaseUrl:"https://demo.supabase.co",supabaseAnonKey:"fictional-anon-key-for-local-testing"};',
    });
    const file=resolve(root,'.'+decodeURIComponent(path)+(path.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+sep))return route.fulfill({status:403});
    let body=await readFile(file);
    if(path==='/v9-preview/app.js')body=Buffer.from(body.toString().replace('https://esm.sh/@supabase/supabase-js@2','/tests/fixtures/v9-supabase.js'));
    if(path==='/tests/fixtures/v9-supabase.js')body=Buffer.from(body.toString()
      .replace("canonical_name:'佐藤 健太'","canonical_name:'（佐藤 健太）'")
      .replace("profile_tags:['サッカー','同期','コーヒー']","profile_tags:['読書','登山','旅行','犬']")
      .replace("card_image:{mode:'auto'}","card_image:{mode:'illustration',illustrationId:'parenting'}")
      .replace('onAuthStateChange:()=>{}','onAuthStateChange:callback=>{window.expireFixtureSession=()=>callback("SIGNED_OUT",null);window.refreshFixtureSession=()=>callback("TOKEN_REFRESHED",{user:{id:"demo-user"}});}')
      .replace("card_image:null,icon_style:'none'","card_image:{mode:'photo',path:'demo-long/00000000-0000-4000-8000-000000000000.jpg',x:.2,y:.8,zoom:2},icon_style:'none'"));
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
    return route.fulfill({body,contentType:(types[extname(file)]||'application/octet-stream')+'; charset=utf-8'});
  } catch {return route.fulfill({status:404});}
}
before(async()=>{
  browser=await chromium.launch({headless:true,channel:process.env.PW_BROWSER_CHANNEL||'chrome'});
});
after(async()=>{await browser?.close();});
async function fixture(width=390,{showWelcome=false,version=9,mode=null,ready='#people-list .person-card'}={}){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
  await context.route(origin+'/**',serveFixture);
  if(mode)await context.route('**/fixture-mode.json',route=>route.fulfill({json:mode}));
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(()=>{
    const viewport=new EventTarget();Object.assign(viewport,{height:844,width:390,offsetTop:0,offsetLeft:0,scale:1});
    Object.defineProperty(window,'visualViewport',{configurable:true,value:viewport});
    window.simulateKeyboard=(height,offsetTop)=>{Object.assign(viewport,{height,offsetTop});viewport.dispatchEvent(new Event('resize'));};
  });
  await page.goto(origin+`/v${version}-preview/`);await page.locator(ready).first().waitFor();
  if(!showWelcome && await page.locator('#welcome-skip').isVisible()) await page.locator('#welcome-skip').click();
  return {page,context};
}
async function editor(page){await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();await page.locator('#person-edit').click();}
const samplePhoto={name:'sample.jpg',mimeType:'image/jpeg',buffer:Buffer.from(readFileSync(join(root,'tests/fixtures/tiny-jpeg.txt'),'utf8').trim(),'base64')};

test('V10 opens a short guide and provides topic pickup in the person detail',async()=>{
  const {page,context}=await fixture(390,{version:10,showWelcome:true});
  try {
    const guide=page.locator('#welcome-dialog');
    await guide.getByRole('button',{name:'人物を見る',exact:true}).waitFor();
    if(process.env.V10_PROOF_DIR)await page.screenshot({path:join(process.env.V10_PROOF_DIR,'v10-guide.png')});
    await guide.getByRole('button',{name:'人物を見る',exact:true}).click();
    await page.reload();
    await page.locator('#people-list .person-card').first().waitFor();
    assert.equal(await guide.isVisible(),false);
    if(process.env.V10_PROOF_DIR)await page.screenshot({path:join(process.env.V10_PROOF_DIR,'v10-people.png')});
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    assert.deepEqual(await page.locator('#detail-body > section h2').allTextContents().then(x=>x.slice(0,4)),
      ['前回の話','会話の星座','会う前のメモ','最近の会話履歴']);
    if(process.env.V10_PROOF_DIR)await page.screenshot({path:join(process.env.V10_PROOF_DIR,'v10-person.png')});
    await page.getByRole('button',{name:'話題を探す',exact:true}).click();
    const options=page.locator('#topic-list .topic-option');
    assert.equal(await options.count(),3);
    assert.match(await options.first().innerText(),/のタグから/);
    await options.first().getByRole('button',{name:'お気に入りに追加'}).click();
    await options.first().getByRole('button',{name:'お気に入りから外す'}).waitFor();
    await options.first().getByRole('button',{name:/を選択$/}).click();
    await page.getByRole('button',{name:'会う前のメモに追加',exact:true}).click();
    await page.locator('#topic-picker').waitFor({state:'hidden'});
    await page.locator('#detail-close').click();
    await page.getByRole('button',{name:'話題',exact:true}).click();
    await page.locator('#topic-search').fill('洗いたてのシーツ');
    await options.filter({hasText:'洗いたてのシーツで感じること'}).waitFor();
  } finally {await context.close();}
});

test('V10 filters and completes only the selected memos and makes the change reversible',async()=>{
  const {page,context}=await fixture(320,{version:10});
  try {
    await page.locator('#navigation').getByRole('button',{name:'その他',exact:true}).click();
    await page.getByRole('button',{name:'メモを整理',exact:true}).click();
    await page.locator('#follow-up-search').fill('佐藤 健太');
    const rows=page.locator('#follow-up-list .organize-row');
    assert.equal(await rows.count(),2);
    await rows.first().locator('input').check();
    await page.evaluate(()=>window.refreshFixtureSession());
    assert.equal(await rows.first().locator('input').isChecked(),true);
    await page.locator('#follow-up-search').fill('コーヒー豆');
    assert.equal(await rows.count(),1);
    assert.equal(await rows.first().locator('input').isChecked(),false);
    await rows.first().locator('input').check();
    await page.locator('#follow-up-complete').click();
    await page.locator('#follow-up-undo').waitFor();
    assert.match(await page.locator('#follow-up-result').innerText(),/1件/);
    assert.equal(await rows.count(),0);
    await page.locator('#follow-up-undo').click();
    await rows.first().waitFor();
    await page.locator('#follow-up-search').clear();
    assert.equal(await rows.count(),3);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  } finally {await context.close();}
});

test('V10 returns to its preview after the registered V9 OAuth callback',async()=>{
  const context=await browser.newContext();
  await context.route(origin+'/**',serveFixture);
  await context.addInitScript(()=>{
    if (location.pathname === '/v9-preview/' && location.hash.includes('access_token=')) {
      sessionStorage.setItem('people-notebook:oauth-return:v10',String(Date.now()));
    }
  });
  try {
    const page=await context.newPage();
    await page.goto(origin+'/v9-preview/#access_token=fixture');
    await page.waitForURL(origin+'/v10-preview/',{timeout:3000});
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('people-notebook:oauth-return:v10')),null);
  } finally {await context.close();}
});

test('V10 can search a large directory, shows an empty result, and fits long names',async()=>{
  const {page,context}=await fixture(320,{version:10,mode:{largeDirectory:true}});
  try {
    assert.equal(await page.locator('#people-count').innerText(),'510人');
    assert.equal(await page.locator('#people-list .person-card').count(),50);
    await page.locator('#search').fill('試験用の人物 505');
    assert.equal(await page.locator('#people-count').innerText(),'1人');
    await page.locator('#search').fill('検索対象なし');
    assert.match(await page.locator('#people-list').innerText(),/該当する人物がいません/);
    await page.locator('#search').fill('アレクサンドラ');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await page.locator('#people-list .person-card').click();
    assert.match(await page.locator('.compact-person-assignment').innerText(),/地域まちづくり協議会/);
    assert.equal(await page.evaluate(()=>document.querySelector('#detail-body').scrollWidth),320);
  } finally {await context.close();}
});

test('V10 starts with a direct add for new editors and hides writes for viewers',async()=>{
  const empty=await fixture(320,{version:10,mode:{emptyDirectory:true},ready:'#welcome-dialog',showWelcome:true});
  try {
    await empty.page.getByRole('button',{name:'最初の人物を追加'}).click();
    await empty.page.locator('#person-editor').waitFor();
  } finally {await empty.context.close();}
  const {page,context}=await fixture(390,{version:10,mode:{viewer:true}});
  try {
    assert.equal(await page.locator('#person-add').isVisible(),false);
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    assert.equal(await page.locator('#composer-open').isVisible(),false);
    await page.getByRole('button',{name:'話題を探す',exact:true}).click();
    assert.equal(await page.locator('#topic-add-selected').isVisible(),false);
    assert.ok(await page.locator('#topic-list .topic-copy-button').count());
    await page.locator('#topic-picker-close').click();
    await page.locator('#detail-close').click();
    await page.locator('#navigation').getByRole('button',{name:'その他',exact:true}).click();
    await page.getByRole('button',{name:'メモを整理',exact:true}).click();
    assert.equal(await page.locator('#follow-up-list input').count(),0);
    assert.equal(await page.locator('#follow-up-complete').isVisible(),false);
  } finally {await context.close();}
});

test('V10 retries after a directory error',async()=>{
  const {page,context}=await fixture(390,{version:10,mode:{failDirectory:true},ready:'#directory-retry'});
  try {
    assert.match(await page.locator('#directory-status').innerText(),/読み込めませんでした/);
    await page.route('**/fixture-mode.json',route=>route.fulfill({json:{}}));
    await page.locator('#directory-retry').click();
    await page.locator('#people-list .person-card').first().waitFor();
    assert.equal(await page.locator('#directory-status').isVisible(),false);
  } finally {await context.close();}
});

test('V10 writes the continuation of an existing follow-up into the history',async()=>{
  const {page,context}=await fixture(390,{version:10});
  try {
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    const memo=page.getByRole('button',{name:'サッカー観戦はどうでしたか？',exact:true});
    await memo.click();
    assert.match(await page.locator('#composer').innerText(),/サッカー観戦はどうでしたか/);
    await page.locator('#conversation-note').fill('雨で試合が延期になった。');
    await page.locator('#save-conversation').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    assert.equal(await memo.count(),0);
    const record=page.locator('.conversation').filter({hasText:'雨で試合が延期になった。'});
    await record.getByText('前の話を見る').click();
    assert.match(await record.innerText(),/サッカー観戦はどうでしたか/);
  } finally {await context.close();}
});

const headingTop=(page,text)=>page.locator('#detail-body h2').filter({hasText:text}).evaluate(node=>Math.round(node.closest('section').getBoundingClientRect().top));
for (const width of [320,390]) test(`V10 person detail opens memos from the row and keeps the history high at ${width}px`,async()=>{
  const {page,context}=await fixture(width,{version:10});
  try {
    const open=async name=>{await page.locator('#people-list .person-card').filter({hasText:name}).click();await page.locator('#detail-body h2').first().waitFor();};
    const fits=()=>page.evaluate(()=>document.querySelector('#person-detail').scrollWidth<=innerWidth && document.documentElement.scrollWidth<=innerWidth);
    await open('佐藤 健太');
    assert.equal(await page.getByRole('heading',{name:'佐藤 健太'}).count(),1);
    assert.equal(await page.locator('#detail-body .person-display-name[aria-hidden="true"]').innerText(),'（佐藤 健太）');
    assert.equal(await page.locator('#detail-body').getByText('（佐藤 健太）').count(),1);
    assert.equal(await page.locator('#detail-body').getByRole('button',{name:'聞いた',exact:true}).count(),0);
    assert.equal(await fits(),true);
    // The chevron and the date are part of the same target as the memo text.
    const row=page.locator('.follow-up-item').filter({hasText:'サッカー観戦はどうでしたか？'});
    await row.evaluate(node=>node.scrollIntoView({block:'center'}));
    const box=await row.locator('.follow-up-copy').boundingBox();
    await page.touchscreen.tap(box.x+box.width-8,box.y+box.height-6);
    await page.locator('#composer').waitFor();
    assert.match(await page.locator('#composer-quote').innerText(),/サッカー観戦はどうでしたか/);
    await page.locator('#complete-without-note').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    await row.waitFor({state:'detached'});
    assert.equal(await page.locator('.conversation').count(),2);
    // The large name scrolls away and the bar takes it over.
    await page.locator('#detail-body').evaluate(node=>node.scrollTo(0,0));
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#detail-title')).opacity==='0');
    await page.locator('#detail-body').evaluate(node=>node.scrollTo(0,node.scrollHeight));
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#detail-title')).opacity==='1');
    await page.locator('#detail-body').evaluate(node=>node.scrollTo(0,0));
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#detail-title')).opacity==='0');
    // Editing and deleting a conversation sit behind one menu.
    const talk=page.locator('.conversation').last();
    assert.equal(await talk.getByRole('button',{name:'削除',exact:true}).isVisible(),false);
    await talk.locator('.follow-up-more-trigger').click();
    await talk.getByRole('button',{name:'削除',exact:true}).click({trial:true});
    await page.keyboard.press('Escape');
    assert.equal(await talk.getByRole('button',{name:'削除',exact:true}).isVisible(),false);
    await page.locator('.follow-up-more-trigger').first().click();
    await page.getByRole('button',{name:'編集',exact:true}).last().waitFor();
    await page.locator('#detail-close').click();
    await open('森 悠介');
    {const top=await headingTop(page,'最近の会話履歴');assert.ok(top<=460,String(top));}
    assert.equal(await page.locator('.follow-up-section .empty').count(),0);
    await page.locator('.follow-up-section').getByRole('button',{name:'＋ 追加'}).click();
    await page.locator('.follow-up-section').getByRole('button',{name:'自分で入力'}).waitFor();
    await page.locator('#detail-close').click();
    await open('アレクサンドラ');
    const title=page.locator('#detail-title');
    assert.ok((await title.boundingBox()).height<32);
    assert.equal(await page.locator('.person-display-name').evaluate(node=>node.scrollWidth<=node.clientWidth && node.textContent),'アレクサンドラ・とても長い名前の人物');
    const [name,edit]=[await title.boundingBox(),await page.locator('#person-edit').boundingBox()];
    assert.ok(name.x+name.width<=edit.x);
    assert.equal(await fits(),true);
  } finally {await context.close();}
});

test('V10 keeps the done button without link columns, viewers get plain rows, and V9 is unchanged',async()=>{
  for(const [version,mode,done,rows] of [[10,{legacyLinks:true},2,0],[10,{viewer:true},0,0],[9,{},2,2]]){
    const {page,context}=await fixture(390,{version,mode});
    try {
      await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
      await page.locator('#detail-body .follow-up-item').first().waitFor();
      assert.equal(await page.locator('#detail-body .follow-up-item').getByRole('button',{name:'聞いた',exact:true}).count(),done);
      assert.equal(await page.locator('#detail-body .follow-up-item button.follow-up-body').count(),rows);
      assert.equal(await page.locator('.opens-memo').count(),0);
      assert.equal(await page.locator('.compact-person-copy h1').count(),version===9?1:0);
    } finally {await context.close();}
  }
});

for (const width of [390,1194]) test(`V10 entry screens use shadowed panels instead of frames at ${width}px`,async()=>{
  const {page,context}=await fixture(width,{version:10});
  try {
    const framed=selector=>page.locator(selector).evaluateAll(nodes=>nodes.flatMap(root=>[root,...root.querySelectorAll('*')])
      .filter(node=>node.checkVisibility() && !node.closest('svg') && !node.matches('input[type=checkbox],input[type=radio]'))
      .filter(node=>{const style=getComputedStyle(node);return parseFloat(style.borderLeftWidth)>0 && parseFloat(style.borderRightWidth)>0;})
      .map(node=>node.id || node.className));
    const shadow=selector=>page.locator(selector).evaluate(node=>getComputedStyle(node).boxShadow);
    // Panels, hobby pictures and tags are white with a small shadow; initials are flat neutral tiles.
    const tile=selector=>page.locator(selector).first().evaluate(node=>{const style=getComputedStyle(node);return [style.backgroundColor,style.color,style.boxShadow!=='none'];});
    const white=['rgb(255, 255, 255)','rgb(25, 40, 34)',true], flat=['rgb(232, 238, 234)','rgb(25, 40, 34)',false];
    assert.deepEqual(await tile('#people-list .person-avatar'),flat);
    // Tags in the list are plain words, whatever their position.
    assert.deepEqual(await page.locator('#people-list .identity-tag').evaluateAll(tags=>[...new Set(tags.map(tag=>getComputedStyle(tag).backgroundColor))]),['rgba(0, 0, 0, 0)']);
    // Every person is a separate panel; there is no rule between them and no panel around them.
    assert.deepEqual(await tile('#people-list .person-card'),white);
    assert.deepEqual(await framed('.people-directory'),[]);
    assert.equal(await shadow('.people-directory'),'none');
    const [first,second]=await page.locator('#people-list .person-card').evaluateAll(cards=>cards.slice(0,2).map(card=>card.getBoundingClientRect().toJSON()));
    assert.ok(second.top-first.bottom>=8);
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.locator('#composer-open').click();
    const [note,photo]=['#conversation-note-section','#conversation-photo-section'];
    await page.locator(note).locator('textarea').focus();
    assert.deepEqual(await framed('#composer'),[]);
    assert.notEqual(await shadow(photo),'none');
    // Without a frame, the active panel is told apart by a stronger shadow.
    assert.notEqual(await shadow(note),await shadow(photo));
    assert.equal(await page.locator('#composer .overlay-head').evaluate(node=>node.getBoundingClientRect().width===document.documentElement.clientWidth),true);
    await page.locator('#composer-close').click();
    await page.locator('#person-edit').click();
    await page.locator('#person-name').focus();
    assert.deepEqual(await framed('#person-editor'),[]);
    assert.notEqual(await shadow('#person-name'),await shadow('#person-kana'));
    // A resting field shows the same edge on all four sides, so its top does not melt into the panel.
    assert.match(await shadow('#person-kana'),/ 0px 0px 0px 1px inset$/);
    assert.deepEqual(await tile('.person-tag-chip'),white);
    await page.locator('#person-editor-close').click();
    await page.locator('.person-avatar-edit').click();
    await page.getByRole('button',{name:'趣味の絵',exact:true}).click();
    assert.deepEqual(await tile('.illustration-option:not(.selected)'),white);
    const loaded=()=>page.locator('.illustration-option img').first().evaluate(async image=>{await image.decode();return image.src.includes('/v10-preview/icons/');});
    assert.equal(await loaded(),true);
    await page.locator('.illustration-option').nth(1).click();
    assert.equal((await tile('.illustration-option.selected'))[0],'rgb(255, 255, 255)');
    assert.notEqual(await shadow('.illustration-option.selected'),await page.locator('.illustration-option:not(.selected)').first().evaluate(node=>getComputedStyle(node).boxShadow));
    // The icon has no ground of its own, so the initial must not show through it.
    assert.equal(await page.locator('#avatar-preview .person-avatar-letter').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  } finally {await context.close();}
});

for (const width of [320,1194]) test(`V10 switches between everyone and recent talks above the list at ${width}px`,async()=>{
  const {page,context}=await fixture(width,{version:10});
  try {
    const tabs=page.locator('#people-tabs'),tab=name=>tabs.getByRole('button',{name,exact:true});
    const nav=name=>page.locator('#navigation').getByRole('button',{name,exact:true});
    assert.deepEqual((await page.locator('#navigation button').allInnerTexts()).map(text=>text.trim()),['人物','話題','その他']);
    const top=async()=>(await tabs.boundingBox()).y;
    const before=await top();
    await tab('最近話した').click();
    assert.equal(await tab('最近話した').getAttribute('aria-pressed'),'true');
    assert.equal(await nav('人物').getAttribute('aria-current'),'page');
    assert.equal(await top(),before);
    // One search box at a time: names on one side, talks on the other.
    assert.deepEqual(await page.locator('input[type=search]:visible').evaluateAll(nodes=>nodes.map(node=>node.id)),['memo-search']);
    await page.locator('#recent-list .person-card').first().waitFor();
    await page.locator('#memo-search').fill('スタジアム');
    assert.equal(await page.locator('#recent-list').isVisible(),false);
    await page.locator('#memo-search-results .memo-result').click();
    await page.locator('#detail-body .conversation').first().waitFor();
    await page.locator('#detail-close').click();
    assert.equal(await tab('最近話した').getAttribute('aria-pressed'),'true');
    await tab('すべて').click();
    assert.deepEqual(await page.locator('input[type=search]:visible').evaluateAll(nodes=>nodes.map(node=>node.id)),['search']);
    await nav('話題').click();
    assert.equal(await tabs.isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  } finally {await context.close();}
});

for (const width of [320,390]) test(`V10 leads with the question, the talk and the notes at ${width}px`,async()=>{
  const {page,context}=await fixture(width,{version:10});
  try {
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.locator('.prep-recap').waitFor();
    const box=selector=>page.locator(selector).first().evaluate(node=>node.getBoundingClientRect().toJSON());
    // The date sits on the heading's line and stays on one line.
    const [title,date,action]=[await box('.prep-card h2'),await box('.prep-card .prep-date'),await box('.prep-card .topic-library-button')];
    assert.ok(date.top<title.bottom && date.bottom>title.top && date.height<30);
    assert.ok(date.left>=title.right && date.right<=action.left);
    // The question to open with is on the first screen of a current phone (20px spare for the home bar), and no labels overlap.
    if(width===390)assert.ok((await box('.star-question')).bottom+20<(await box('.detail-actions')).top);
    assert.deepEqual(await page.evaluate(()=>{
      const boxes=[...document.querySelectorAll('.star-label,.star-icon')].map(node=>[node.textContent,node.getBoundingClientRect()]);
      return boxes.flatMap(([a,x],i)=>boxes.slice(i+1).filter(([,y])=>x.left<y.right-1 && y.left<x.right-1 && x.top<y.bottom-1 && y.top<x.bottom-1).map(([b])=>a+b));
    }),[]);
    await page.locator('#person-edit').click();
    await page.locator('#person-name').focus();
    const ground=target=>target.evaluate(node=>getComputedStyle(node).backgroundColor);
    assert.notEqual(await ground(page.locator('#person-kana')),await ground(page.locator('#person-editor').getByRole('button',{name:'追加',exact:true}).first()));
    await page.locator('#person-editor-close').click();
    await page.locator('#detail-close').click();
    await page.locator('#navigation').getByRole('button',{name:'話題',exact:true}).click();
    const option='#topic-list .topic-option ';
    await page.locator(option).first().waitFor();
    const [card,question,copy,star]=[await box(option),await box(option+'.topic-question'),await box(option+'.topic-copy-button'),await box(option+'.topic-favorite')];
    assert.ok(question.width>card.width-32 && copy.top>=question.bottom && star.bottom<=question.top+12);
    assert.ok([copy,star].every(target=>target.height>=44));
    await page.locator(option+'.topic-details-button').first().click();
    assert.equal(await page.locator(option+'.topic-flow').first().isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  } finally {await context.close();}
});

test('V10 keeps its bottom bars clear of the iPhone home bar, except above the keyboard',async()=>{
  const {page,context}=await fixture(390,{version:10});
  try {
    const gap=(bar,item)=>page.evaluate(([bar,item])=>document.querySelector(bar).getBoundingClientRect().bottom-document.querySelector(item).getBoundingClientRect().bottom,[bar,item]);
    const inBrowser=await gap('.navigation','.navigation button');
    await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
    await page.reload();
    await page.locator('#people-list .person-card').first().waitFor();
    assert.equal(await gap('.navigation','.navigation button')-inBrowser,20);
    // The last person still scrolls clear of the taller bar.
    await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
    assert.equal(await page.evaluate(()=>document.querySelector('#people-list .person-card:last-child').getBoundingClientRect().bottom<=document.querySelector('.navigation').getBoundingClientRect().top),true);
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.locator('#composer-open').click();
    const save='.composer-actions .primary';
    assert.ok(await gap('.composer-actions',save)>=30);
    await page.locator('#conversation-note').focus();
    await page.evaluate(()=>window.simulateKeyboard(500,0));
    assert.ok(await gap('.composer-actions',save)<=12);
  } finally {await context.close();}
});

for (const version of [9,10]) test(`V${version} photo-only conversation survives upload failure and can be edited into a mixed memo`,async()=>{
  const {page,context}=await fixture(390,{version});
  try {
    let failUpload=true;
    await page.route('**/fixture-mode.json',route=>route.fulfill({json:{failConversationPhotoUpload:failUpload,legacyPhoto:true}}));
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.locator('#composer-open').click();
    await page.locator('#conversation-photo-files').setInputFiles(samplePhoto,{timeout:2000});
    await page.locator('#conversation-photo-drafts img').waitFor();
    const composerBounds = await page.locator('.composer-content').boundingBox();
    for (const selector of ['#conversation-note', '#conversation-photo-section']) {
      const inputBounds = await page.locator(selector).boundingBox();
      assert.ok(inputBounds.x + inputBounds.width < composerBounds.x + composerBounds.width,
        `${selector} must fit inside the composer: ${JSON.stringify(inputBounds)}`);
    }
    await page.locator('#composer-close').click();
    await page.locator('#composer-open').click();
    assert.equal(await page.locator('#conversation-photo-drafts img').count(),1);
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-photo-note-composer.png')});
    await page.locator('#save-conversation').click();
    await page.waitForFunction(()=>!document.querySelector('#save-conversation').disabled);
    assert.equal(await page.locator('#composer').isVisible(),true);
    assert.match(await page.locator('#toast').innerText(),/写真/);
    failUpload=false;
    await page.locator('#save-conversation').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    const memo=page.locator('.conversation').filter({has:page.locator('.conversation-photo-grid')}).first();
    const photo=memo.getByRole('button',{name:'写真 1 を開く',exact:true});
    await photo.click();
    await page.waitForFunction(()=>document.querySelector('#conversation-photo-full').naturalWidth>0);
    await page.locator('#conversation-photo-close').click();
    if(version===10)await memo.locator('.follow-up-more-trigger').click();
    await memo.getByRole('button',{name:'編集',exact:true}).click();
    await page.locator('#conversation-note').fill('写真を見ながら話したこと');
    await page.locator('#conversation-note').evaluate((input, bytes)=>{
      const clipboardData=new DataTransfer();
      clipboardData.items.add(new File([Uint8Array.from(bytes)],'pasted.jpg',{type:'image/jpeg'}));
      input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
    },Array.from(samplePhoto.buffer));
    await page.waitForFunction(()=>document.querySelectorAll('#conversation-photo-drafts img').length===2);
    await page.locator('#conversation-photo-drafts').getByRole('button',{name:'写真 1 を外す',exact:true}).click();
    await page.locator('#save-conversation').click();
    await page.locator('#composer').waitFor({state:'hidden'});
    assert.match(await memo.innerText(),/写真を見ながら話したこと/);
    assert.equal(await memo.locator('.conversation-photo-grid button').count(),1);
    await memo.scrollIntoViewIfNeeded();
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-photo-note-history.png')});
    await page.getByRole('button',{name:'メモを書き出す',exact:true}).click();
    const exported=await page.locator('#memo-export-preview').inputValue();
    assert.match(exported,/写真を見ながら話したこと/);
    assert.match(exported,/写真1枚/);
    assert.doesNotMatch(exported,/\.jpg|blob:/);
    await page.locator('#memo-export-close').click();
    await page.locator('#detail-close').click();
    if(version===10)await page.locator('#navigation').getByRole('button',{name:'その他',exact:true}).click();
    await page.locator('#backup-open').click();
    const password='a-fictional-test-password';
    await page.locator('#backup-password').fill(password);
    await page.locator('#backup-password-confirm').fill(password);
    const download=page.waitForEvent('download',{timeout:10000});
    await page.locator('#backup-download').click();
    const file=await (await download).path();
    const {decryptBackup}=await import(pathToFileURL(join(root,'v9-preview/backup-crypto.js')).href);
    const payload=await decryptBackup(JSON.parse(await readFile(file,'utf8')),password);
    assert.equal(payload.version,3);
    assert.equal(payload.conversation_media.length,1);
    const saved=payload.tables.conversations.find(row=>row.note==='写真を見ながら話したこと');
    assert.deepEqual(saved.photo_paths,[payload.conversation_media[0].path]);
  } finally {await context.close();}
});

test('the first-use guide is optional and the avatar edit frame is aligned at 320px',async()=>{
  const {page,context}=await fixture(320,{showWelcome:true});
  try {
    const guide=page.locator('#welcome-dialog');
    await guide.waitFor({timeout:2000});
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-welcome-guide.png')});
    await guide.locator('#welcome-next').click();
    await guide.locator('#welcome-nickname').fill('さくら');
    await guide.locator('input[name="welcome-purpose"]').first().check();
    await guide.locator('#welcome-next').click();
    assert.match(await guide.innerText(),/さくら/);
    await guide.locator('#welcome-finish').click();
    await guide.waitFor({state:'hidden'});
    await page.reload();
    await page.locator('#people-list .person-card').first().waitFor();
    assert.equal(await guide.isVisible(),false);
    await page.locator('#welcome-open').click();
    assert.equal(await guide.isVisible(),true);
    await guide.locator('#welcome-skip').click();
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    const edit=page.getByRole('button',{name:'アイコンを編集',exact:true});
    const frame=await edit.boundingBox(), avatar=await edit.locator('.person-avatar').boundingBox();
    for(const key of ['width','height','x','y']) assert.ok(Math.abs(frame[key]-avatar[key])<1,`avatar frame ${key} should match`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await edit.click();
    assert.equal(await page.locator('#avatar-editor').isVisible(),true);
  } finally {await context.close();}
});
test('person editor follows a panned keyboard viewport and hides the underlying detail',async()=>{
  const {page,context}=await fixture();try {
    await editor(page);await page.evaluate(()=>window.simulateKeyboard(380,120));
    await page.locator('#person-role').fill('求人係');
    const view=await page.evaluate(()=>{const editor=document.querySelector('#person-editor'),save=document.querySelector('#person-save'),detail=document.querySelector('#person-detail');return {top:editor.getBoundingClientRect().top,height:editor.getBoundingClientRect().height,bottom:save.getBoundingClientRect().bottom,background:getComputedStyle(detail).visibility,inert:detail.inert};});
    assert.equal(view.top,120);assert.equal(view.height,380);assert.ok(view.bottom<=500 && view.bottom>=452);assert.equal(view.background,'hidden');assert.equal(view.inert,true);
    await page.evaluate(()=>window.simulateKeyboard(844,0));
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-editor-keyboard-recovery.png')});
  } finally {await context.close();}
});
test('role Enter leaves the editor open; only explicit save finishes editing',async()=>{
  const {page,context}=await fixture();try {
    await editor(page);await page.locator('#person-role').fill('係長');await page.locator('#person-role').press('Enter');
    await page.waitForFunction(()=>!document.querySelector('#person-save').disabled);
    assert.equal(await page.locator('#person-editor').isVisible(),true);
    const composing=await page.locator('#person-role').evaluate(input=>{const e=new KeyboardEvent('keydown',{key:'Enter',isComposing:true,keyCode:229,bubbles:true,cancelable:true});input.dispatchEvent(e);return e.defaultPrevented;});
    assert.equal(composing,false);
    await page.locator('#person-save').click();await page.waitForFunction(()=>!document.querySelector('#person-save').disabled);
    assert.equal(await page.locator('#person-editor').isVisible(),false,await page.locator('body').innerText());
    await page.locator('#detail-body').getByText('係長').first().waitFor();
    assert.match(await page.locator('#detail-body').innerText(),/係長/);
    assert.equal(await page.locator('#person-detail').evaluate(e=>e.inert),false);
  } finally {await context.close();}
});

for(const saving of [false,true])test(`session expiry closes person editing${saving?' during a pending save':''}`,async()=>{
  const {page,context}=await fixture();let release;
  try {
    await editor(page);await page.locator('#person-role').fill('係長');
    if(saving){
      let notify;const requested=new Promise(done=>notify=done),blocked=new Promise(done=>release=done);let hold=true;
      await page.route('**/fixture-mode.json',async route=>{
        if(hold){hold=false;notify();await blocked;}
        await route.fulfill({json:{}});
      });
      await page.locator('#person-save').click();await requested;
      assert.equal(await page.locator('#person-save').isDisabled(),true);
    }
    await page.evaluate(()=>window.expireFixtureSession());
    await page.waitForFunction(()=>!document.querySelector('#auth-screen').hidden);
    const view=await page.evaluate(()=>({
      editorHidden:document.querySelector('#person-editor').hidden,
      detailHidden:document.querySelector('#person-detail').hidden,
      authVisibility:getComputedStyle(document.querySelector('#auth-screen')).visibility,
      editing:document.body.classList.contains('person-editing'),
      appInert:document.querySelector('#app-screen').inert,
      detailInert:document.querySelector('#person-detail').inert,
      formInert:document.querySelector('#person-form').inert,
      scrollLock:document.body.style.overflow,
      focusedInput:document.activeElement?.tagName==='INPUT',
    }));
    assert.deepEqual(view,{editorHidden:true,detailHidden:true,authVisibility:'visible',editing:false,appInert:false,detailInert:false,formInert:false,scrollLock:'',focusedInput:false});
    if(saving){
      release();await page.waitForLoadState('networkidle');
      assert.equal(await page.locator('#person-detail').isVisible(),false,'an old save must not reopen the prior person after sign-out');
      assert.equal(await page.locator('#auth-screen').isVisible(),true);
    }
  } finally {release?.();await context.close();}
});
test('a legacy cover never replaces the person initial or registered interest icons',async()=>{
  const {page,context}=await fixture(320);try {
    const row=page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'});
    assert.equal(await row.locator('.person-avatar').innerText(),'佐');
    assert.deepEqual(await row.locator('.person-interest-icon').evaluateAll(images=>images.map(i=>i.alt)),['読書','登山','旅行']);
    assert.match(await row.innerText(),/＋1/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    const failedPhoto=page.locator('#people-list .person-card').filter({hasText:'アレクサンドラ'});
    await failedPhoto.locator('.art-unavailable').waitFor({state:'attached'});
    assert.equal(await failedPhoto.locator('.person-avatar-letter').isVisible(),true);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('#people-list .person-interest-icon')).every(i=>i.complete && i.naturalWidth>0));
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-person-list-interests.png')});
    await row.click();await page.locator('.detail-interest-icon').first().waitFor();
    assert.deepEqual(await page.locator('.detail-interest-icon').evaluateAll(images=>images.map(i=>i.alt)),['読書','登山','旅行','犬']);
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-person-detail-interests.png')});
    await page.locator('#person-edit').click();await page.locator('#person-tag-input').fill('カラオケ');
    const choice=page.locator('#person-tag-suggestions button').filter({hasText:'カラオケ'});
    assert.equal(await choice.locator('img').count(),1);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('#person-tag-suggestions img')).every(i=>i.complete && i.naturalWidth>0));
    assert.equal(await choice.locator('img').evaluate(i=>i.complete && i.naturalWidth>0),true);
    const resultBox=await choice.boundingBox(),footerBox=await page.locator('#person-form .person-form-actions').boundingBox();
    assert.ok(resultBox.y+resultBox.height<=footerBox.y,'the filtered tag must remain visible above the save row');
    if(process.env.UX_PROOF_DIR)await page.screenshot({path:join(process.env.UX_PROOF_DIR,'v9-tag-search-icons.png')});
  } finally {await context.close();}
});

test('memo export selects dated records and copies and downloads the edited preview',async()=>{
  const {page,context}=await fixture();try {
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedFixtureText=text;}}}));
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.getByRole('button',{name:'メモを書き出す'}).click({timeout:1500});
    const preview=page.locator('#memo-export-preview');
    assert.match(await preview.inputValue(),/浅煎りがおすすめ/);
    assert.doesNotMatch(await preview.inputValue(),/佐藤|はる|市役所/);
    await page.getByRole('checkbox',{name:/浅煎り/}).uncheck();
    assert.doesNotMatch(await preview.inputValue(),/浅煎り/);
    await page.getByRole('button',{name:'すべて解除'}).click();
    assert.equal(await preview.inputValue(),'');
    assert.equal(await page.getByRole('button',{name:'ダウンロード'}).isDisabled(),true);
    await page.getByRole('button',{name:'全選択'}).click();
    await preview.fill('手で編集した日本語\n追記');
    await page.getByRole('button',{name:'コピー',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.copiedFixtureText),'手で編集した日本語\n追記');
    const downloadPromise=page.waitForEvent('download');
    await page.getByRole('button',{name:'ダウンロード'}).click();
    const download=await downloadPromise;
    assert.match(download.suggestedFilename(),/^conversation-notes.*\.txt$/);
    assert.equal(readFileSync(await download.path(),'utf8'),'手で編集した日本語\n追記');
    await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error('clipboard blocked');};});
    await page.getByRole('button',{name:'コピー',exact:true}).click();
    await page.locator('#toast').getByText(/手動でコピー/).waitFor();
    assert.equal(await preview.evaluate(input=>input.value.slice(input.selectionStart,input.selectionEnd)),'手で編集した日本語\n追記');
  } finally {await context.close();}
});

test('avatar editor uses registry icons and basic edits retain the saved avatar',async()=>{
  const {page,context}=await fixture();try {
    const row=page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'});
    await row.click();
    const editAvatar=page.getByRole('button',{name:'アイコンを編集'});
    await editAvatar.click({timeout:1500});
    await page.getByRole('button',{name:'趣味の絵',exact:true}).click();
    const search=page.locator('#illustration-search');
    for(const [query,label] of [['カメラ','写真'],['ジム','筋トレ'],['文房具','文房具']]){
      await search.fill(query);
      await page.locator('#illustration-options').getByRole('button',{name:label,exact:true}).waitFor();
    }
    await page.locator('#illustration-options').getByRole('button',{name:'文房具',exact:true}).click();
    await page.locator('#avatar-preview img[alt="文房具"]').waitFor();
    await page.locator('#avatar-save').click();
    await editAvatar.locator('img[alt="文房具"]').waitFor();
    await page.locator('#person-edit').click();
    assert.equal(await page.locator('#card-customize').count(),0);
    await page.locator('#person-role').fill('求人係');
    await page.locator('#person-save').click();
    await editAvatar.locator('img[alt="文房具"]').waitFor();
    await editAvatar.click();
    await page.locator('#avatar-preview img[alt="文房具"]').waitFor();
    await page.getByRole('button',{name:'頭文字',exact:true}).click();
    await page.getByRole('button',{name:'アイコン編集を閉じる'}).click();
    await editAvatar.locator('img[alt="文房具"]').waitFor();
    await page.locator('#detail-close').click();
    await row.locator('img[alt="文房具"]').waitFor();
  } finally {await context.close();}
});

test('topics browse is a mobile navigation tab and adding a topic returns to the same person',async()=>{
  const {page,context}=await fixture(320);try {
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedFixtureText=text;}}}));
    const topicTab=page.locator('#navigation').getByRole('button',{name:'話題',exact:true});
    await topicTab.click();
    assert.equal(await topicTab.getAttribute('aria-current'),'page');
    await page.locator('#navigation').getByRole('button',{name:'最近',exact:true}).click();
    await topicTab.click();
    await page.locator('#topic-search').fill('休日はどう過ごす');
    const copy=page.locator('#topic-list .topic-copy-button').first();
    await copy.click();
    assert.equal(await page.evaluate(()=>window.copiedFixtureText),'休日はどう過ごすことが多いですか？');
    const favorite=page.locator('#topic-list .topic-option').first().getByRole('button',{name:'お気に入りに追加'});
    await favorite.click();
    await page.locator('#topic-list .topic-option').first().getByRole('button',{name:'お気に入りから外す'}).waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'お気に入りから外す');
    await page.locator('#topic-tabs').getByRole('tab',{name:'お気に入り'}).click();
    assert.equal(await page.locator('#topic-list .topic-question').innerText(),'休日はどう過ごすことが多いですか？');
    await page.locator('#navigation').getByRole('button',{name:'人物',exact:true}).click();
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await page.locator('.follow-up-section').getByRole('button',{name:'＋ 追加'}).click();
    await page.locator('.topic-library-button').click();
    await page.locator('#topic-list .topic-toggle').first().click();
    const selected=await page.locator('#topic-list .topic-option.selected .topic-question').innerText();
    await page.locator('#topic-add-selected').click();
    await page.locator('#person-detail').getByText(selected,{exact:true}).first().waitFor();
    assert.match(await page.locator('#detail-body h1').innerText(),/佐藤/);
    assert.equal(await page.locator('#topic-picker').isVisible(),false);
    await page.locator('#detail-close').click();
    await topicTab.click();
    assert.equal(await page.locator('#topic-search').inputValue(),'休日はどう過ごす');
    assert.equal(await page.locator('#topic-list .topic-toggle').count(),0);
  } finally {await context.close();}
});

test('a failed avatar write keeps the old crop and a committed write survives a lost response',async()=>{
  const {page,context}=await fixture();try {
    let failPeople=false,loseAvatarResponse=false;
    await page.route('**/fixture-mode.json',route=>route.fulfill({json:{legacyPhoto:true,failPeople,loseAvatarResponse}}));
    await page.locator('#people-list .person-card').filter({hasText:'アレクサンドラ'}).click();
    const edit=page.getByRole('button',{name:'アイコンを編集'});
    await edit.click();
    const image=page.locator('#avatar-preview img.art-image');
    await page.waitForFunction(()=>document.querySelector('#avatar-preview img.art-image')?.naturalWidth>0);
    const crop=await image.evaluate(img=>[img.style.objectPosition,img.style.transform]);
    assert.deepEqual(crop,['20% 80%','scale(2)']);
    await page.getByRole('button',{name:'頭文字',exact:true}).click();
    failPeople=true;
    await page.locator('#avatar-save').click();
    await page.locator('#toast').getByText(/人物の保存に失敗/).waitFor();
    await page.locator('#avatar-editor-close').click();
    assert.deepEqual(await edit.locator('img.art-image').evaluate(img=>[img.style.objectPosition,img.style.transform]),crop);
    await edit.click();
    await image.waitFor();
    failPeople=false;
    const bytes=Buffer.from(readFileSync(join(__dirname,'../fixtures/tiny-jpeg.txt'),'utf8').trim(),'base64');
    await page.locator('#photo-file').setInputFiles({name:'fictional.jpg',mimeType:'image/jpeg',buffer:bytes});
    await page.locator('#photo-status').getByText(/写真を準備できました/).waitFor();
    loseAvatarResponse=true;
    await page.locator('#avatar-save').click();
    await page.locator('#avatar-editor').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.person-avatar-edit img.art-image')?.naturalWidth>0);
    assert.deepEqual(await edit.locator('img.art-image').evaluate(img=>[img.style.objectPosition,img.style.transform]),['50% 50%','scale(1)']);
  } finally {await context.close();}
});

test('photo selection is disabled while preparing an image and restored when the editor reopens',async()=>{
  const {page,context}=await fixture();try {
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    const edit=page.getByRole('button',{name:'アイコンを編集'});
    await edit.click();
    await page.getByRole('button',{name:'写真',exact:true}).click();
    await page.evaluate(()=>{HTMLImageElement.prototype.decode=()=>new Promise(()=>{});});
    const bytes=Buffer.from(readFileSync(join(__dirname,'../fixtures/tiny-jpeg.txt'),'utf8').trim(),'base64');
    const input=page.locator('#photo-file');
    await input.setInputFiles({name:'fictional.jpg',mimeType:'image/jpeg',buffer:bytes});
    await page.locator('#photo-status').getByText(/写真を準備しています/).waitFor();
    assert.equal(await input.isDisabled(),true);
    await page.locator('#avatar-editor-close').click();
    await edit.click();
    await page.getByRole('button',{name:'写真',exact:true}).click();
    assert.equal(await input.isEnabled(),true);
  } finally {await context.close();}
});

test('late detail reads cannot supply another person’s export',async()=>{
  const {page,context}=await fixture();let release;
  try {
    let notify, hold=true;
    const requested=new Promise(done=>{notify=done;});
    const blocked=new Promise(done=>{release=done;});
    await page.route('**/fixture-mode.json',async route=>{
      if(hold){hold=false;notify();await blocked;}
      await route.fulfill({json:{}});
    });
    await page.locator('#people-list .person-card').filter({hasText:'佐藤 健太'}).click();
    await requested;
    await page.locator('#detail-close').click();
    await page.locator('#people-list .person-card').filter({hasText:'森 悠介'}).click();
    await page.getByRole('button',{name:'メモを書き出す'}).click();
    release();await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#memo-export-preview').inputValue(),'');
    assert.match(await page.locator('#memo-export-list').innerText(),/書き出せる会話メモはありません/);
    assert.match(await page.locator('#detail-body h1').innerText(),/森 悠介/);
  } finally {release?.();await context.close();}
});

for(const width of [320,390,1194])test(`V10 registers a friend apart from work and filters the list at ${width}px`,async()=>{
  const {page,context}=await fixture(width,{version:10});
  const shot=async name=>{if(!process.env.V10_PROOF_DIR)return;await page.addStyleTag({content:'#toast,.toast{visibility:hidden!important}'});await page.screenshot({path:join(process.env.V10_PROOF_DIR,`relation-${name}-${width}.png`)});};
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  try {
    const filter=name=>page.locator('#people-filter').getByRole('button',{name,exact:true});
    const cards=page.locator('#people-list .person-card');
    await page.locator('#person-add').click();
    assert.equal(await page.locator('#person-assignment-section').isVisible(),true);
    assert.equal(await page.locator('#person-connection-field').isVisible(),false);
    await page.locator('#person-name').fill('架空 友子');
    await page.getByLabel('仕事',{exact:true}).uncheck();
    await page.getByLabel('友人',{exact:true}).check();
    assert.equal(await page.locator('#person-assignment-section').isVisible(),false);
    await page.locator('#person-connection').fill('大学の友人');
    await page.locator('#person-relationship').scrollIntoViewIfNeeded();
    await shot('form');await fits();
    await page.locator('#person-save').click();
    await page.locator('.compact-person-assignment').getByText('大学の友人',{exact:true}).waitFor();
    await shot('detail');
    await page.locator('#detail-close').click();
    await filter('家族・友人').click();
    assert.equal(await page.locator('#people-count').innerText(),'1人');
    assert.match(await cards.first().innerText(),/架空 友子[\s\S]*大学の友人/);
    await shot('private');await fits();
    await filter('その他').click();
    assert.match(await page.locator('#people-list').innerText(),/「その他」の人物はまだ登録されていません/);
    // The person without a workplace or a choice stays out of 仕事.
    await filter('仕事').click();
    assert.equal(await cards.count(),3);
    await filter('全員').click();
    assert.equal(await cards.count(),5);
    await page.locator('#search').fill('大学の友人');
    assert.equal(await cards.count(),1);
    await page.locator('#search').clear();
    // A colleague who is also a friend keeps the workplace and gains the connection.
    await cards.filter({hasText:'田中 美咲'}).click();
    await page.locator('#person-edit').click();
    assert.equal(await page.getByLabel('仕事',{exact:true}).isChecked(),true);
    await page.getByLabel('友人',{exact:true}).check();
    assert.equal(await page.locator('#person-organization').inputValue(),'図書館');
    await page.locator('#person-connection').fill('読書会の仲間');
    await page.locator('#person-save').click();
    await page.locator('.compact-person-assignment').getByText('図書館 / 地域連携室 · 読書会の仲間',{exact:true}).waitFor();
    await page.locator('#detail-close').click();
    await filter('家族・友人').click();assert.equal(await cards.count(),2);
    await filter('全員').click();await shot('all');await fits();
  } finally {await context.close();}
});

test('V10 shows talked-about themes, a question to open with, and keeps a correction',async()=>{
  const {page,context}=await fixture(390,{version:10});
  try {
    const open=name=>page.locator('#people-list .person-card').filter({hasText:name}).click();
    const star=id=>page.locator(`.star[data-star="${id}"]`),panel=page.locator('.star-panel');
    await open('佐藤 健太');
    await panel.waitFor();assert.equal(await page.locator('.star').count(),9);
    assert.match(await panel.innerText(),/まだ聞いていない[\s\S]*？/);
    const first=await page.locator('.star-question').innerText();
    await page.getByRole('button',{name:'別の聞き方'}).click();
    assert.notEqual(await page.locator('.star-question').innerText(),first);
    await star('family').click();
    assert.match(await panel.innerText(),/2026年10月2日に聞いた[\s\S]*息子さん/);
    await page.getByRole('button',{name:'元の会話を開く'}).click();
    await page.locator('[data-conversation-id=c1]').waitFor();
    await star('family').click();
    await page.getByRole('button',{name:'まだに直す'}).click();
    await page.locator('.star.is-open[data-star=family]').waitFor();
    await page.locator('#detail-close').click();await open('佐藤 健太');
    await page.locator('.star.is-open[data-star=family]').waitFor();
    await star('family').click();await page.getByRole('button',{name:'聞いたに直す'}).click();
    await page.locator('.star.is-heard[data-star=family]').waitFor();
    await page.locator('#detail-close').click();await open('アレクサンドラ');
    await page.locator('.prep-card').waitFor();
    assert.equal(await page.locator('.star-card').count(),0);
  } finally {await context.close();}
});

test('V10 hides a workplace without erasing it and leaves an assumed-work person unset',async()=>{
  const {page,context}=await fixture(390,{version:10});
  try {
    const open=async()=>{await page.locator('#people-list .person-card').filter({hasText:'田中 美咲'}).click();await page.locator('#person-edit').click();};
    const saved=()=>page.evaluate(async()=>{const {createClient}=await import('/tests/fixtures/v9-supabase.js');const c=createClient();
      return {person:(await c.from('people').select('*').eq('person_id','demo-tanaka').single()).data,rows:(await c.from('assignments').select('*').eq('person_id','demo-tanaka')).data};});
    const before=await saved();
    await open();await page.locator('#person-save').click();await page.locator('#person-editor').waitFor({state:'hidden'});
    assert.equal('relationship_kinds' in (await saved()).person,false);
    await page.locator('#person-edit').click();
    await page.getByLabel('友人',{exact:true}).check();
    await page.getByLabel('仕事',{exact:true}).uncheck();
    await page.locator('#person-save').click();await page.locator('#person-editor').waitFor({state:'hidden'});
    const after=await saved();
    assert.deepEqual(after.person.relationship_kinds,['friend']);
    assert.deepEqual(after.rows,before.rows);
  } finally {await context.close();}
});
