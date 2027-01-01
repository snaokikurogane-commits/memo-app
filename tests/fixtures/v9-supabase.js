// Fictional data for local UI verification. Never imported by the published app.
const data = {
  app_members:[{user_id:'demo-user',role:'owner',active:true}],
  people:[
    {person_id:'demo-sato',canonical_name:'佐藤 健太',name_kana:'さとう けんた',profile_tags:['サッカー','同期','コーヒー'],active_status:'active',card_style:'mist',card_image:{mode:'auto'},icon_style:'none'},
    {person_id:'demo-tanaka',canonical_name:'田中 美咲',name_kana:'たなか みさき',profile_tags:['読書','旅行'],active_status:'active',card_style:'watercolor',card_image:{mode:'auto'},icon_style:'none'},
    {person_id:'demo-mori',canonical_name:'森 悠介',name_kana:'もり ゆうすけ',profile_tags:['ハイキング','ゴルフ'],active_status:'active',card_style:'summer',card_image:{mode:'auto'},icon_style:'none'},
    {person_id:'demo-long',canonical_name:'アレクサンドラ・とても長い名前の人物',name_kana:'あれくさんどら',profile_tags:['仕事','地域活動','旧友','同期'],active_status:'active',card_style:'sunset',card_image:null,icon_style:'none'},
  ],
  assignments:[
    {assignment_id:'a1',person_id:'demo-sato',fiscal_year:'令和8年度',organization:'市役所',department:'企画課',role:'主事',verified_status:'verified'},
    {assignment_id:'a2',person_id:'demo-tanaka',fiscal_year:'令和8年度',organization:'図書館',department:'地域連携室',role:'',verified_status:'verified'},
    {assignment_id:'a3',person_id:'demo-long',fiscal_year:'令和8年度',organization:'とても長い組織名が続く地域まちづくり協議会',department:'地域連携と新しい取り組みを考える部門',role:'運営担当',verified_status:'verified'},
  ],
  conversations:[
    {conversation_id:'c1',person_id:'demo-sato',occurred_at:'2026-10-02T09:00:00+09:00',created_at:'2026-10-02T00:30:00Z',recap:'週末に息子さんとサッカー観戦。',note:'新しいスタジアムに行った話。来月も家族で観戦予定。',tags:['サッカー']},
    {conversation_id:'c2',person_id:'demo-sato',occurred_at:'2026-09-15T09:00:00+09:00',created_at:'2026-09-15T00:30:00Z',recap:'駅前のコーヒー店がお気に入り。',note:'浅煎りがおすすめとのこと。',tags:['コーヒー']},
    {conversation_id:'c3',person_id:'demo-tanaka',occurred_at:'2026-09-30T09:00:00+09:00',created_at:'2026-09-30T00:30:00Z',recap:'最近は短編小説を読んでいる。',note:'次におすすめを聞いてみたい。',tags:['読書']},
  ],
  follow_up_items:[
    {follow_up_id:'f1',person_id:'demo-sato',body:'サッカー観戦はどうでしたか？',due_at:'2026-10-10',status:'open',created_at:'2026-10-02T09:00:00Z'},
    {follow_up_id:'f2',person_id:'demo-sato',body:'おすすめのコーヒー豆は？',due_at:null,status:'open',created_at:'2026-10-01T09:00:00Z'},
    {follow_up_id:'f3',person_id:'demo-tanaka',body:'最近読んでよかった本は？',due_at:null,status:'open',created_at:'2026-10-01T09:00:00Z'},
  ],
  family_members:[{family_member_id:'k1',person_id:'demo-sato',relationship:'child',display_name:'はる',birth_date:'2018-05-12',note:'サッカーが好き'}],
  events:[],topic_preferences:[],
};
const photos=new Map();
function backendValue(value,key) {
  if(['occurred_at','completed_at','created_at'].includes(key) && typeof value==='string')return value.replace(/Z$/,'+00:00');
  if(Array.isArray(value))return value.map(item=>backendValue(item));
  if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(name=>[name,backendValue(value[name],name)]));
  return value;
}
const keys={people:'person_id',assignments:'assignment_id',conversations:'conversation_id',follow_up_items:'follow_up_id',family_members:'family_member_id',events:'event_id'};
class Query {
  constructor(table) {this.table=table;this.filters=[];this.operation='select';this.bounds=null;this.one=false;this.orders=[];}
  select(columns='*',options={}) {this.columns=columns;this.count=options.count;return this;}
  range(a,b) {this.bounds=[a,b];return this;}
  order(key,options={}) {this.orders.push([key,options.ascending!==false]);return this;}
  eq(key,value) {this.filters.push(row=>['card_image','profile_tags','age_info','photo_paths','topic_stars'].includes(key)
    ? JSON.stringify(backendValue(row[key]??null))===JSON.stringify(backendValue(typeof value==='string'?JSON.parse(value):value))
    : row[key]===value);return this;}
  is(key,value) {this.filters.push(row=>(row[key]??null)===value);return this;}
  in(key,values) {this.filters.push(row=>values.includes(row[key]));return this;}
  contains(key,values) {this.filters.push(row=>Object.entries(values).every(([k,v])=>row[key]?.[k]===v));return this;}
  limit(count) {this.bounds=[0,count-1];return this;}
  single() {this.one=true;return this;}
  maybeSingle() {this.one=true;return this;}
  insert(values) {this.operation='insert';this.values=values;return this;}
  upsert(values,options={}) {this.options=options;return this.insert(values);}
  update(values) {this.operation='update';this.values=values;return this;}
  delete() {this.operation='delete';return this;}
  async result() {
    const mode=await fetch('/fixture-mode.json',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}));
    if (mode.failDirectory && this.table==='people' && this.operation==='select') return {data:null,error:{message:'確認用：人物を読み込めません'}};
    if (mode.failPeople && this.table==='people' && this.operation!=='select') return {data:null,error:{message:'確認用：人物の保存に失敗しました'}};
    if (mode.failQuestions && this.table==='follow_up_items' && this.operation==='insert') return {data:null,error:{message:'確認用：質問の保存に失敗しました'}};
    if (mode.failCompletion && this.table==='follow_up_items' && this.operation==='update' && this.values?.status==='completed') return {data:null,error:{message:'確認用：完了状態の保存に失敗しました'}};
    if (mode.legacyLinks && /source_conversation_id|reply_to_conversation_id/.test(this.columns||'')) return {data:null,error:{code:'42703',message:'確認用：関連付けの列がありません'}};
    let rows=data[this.table]||[];
    if (this.table==='people' && this.operation==='select') {
      if (mode.emptyDirectory) rows=[];
      if (mode.largeDirectory) rows=[...rows,...Array.from({length:506},(_,index)=>({
        person_id:`extra-${index}`,canonical_name:`試験用の人物 ${index}`,active_status:'active',profile_tags:[],
      }))];
    }
    if (this.table==='app_members' && mode.viewer) rows=rows.map(row=>({...row,role:'viewer'}));
    let selected=rows.filter(row=>this.filters.every(filter=>filter(row)));
    if (this.operation==='insert') {
      selected=(Array.isArray(this.values)?this.values:[this.values]).map(values=>({...values,[keys[this.table]]:values[keys[this.table]]||crypto.randomUUID(),created_at:new Date().toISOString(),status:values.status||'open'}));
      const identity=this.options?.onConflict?.split(',') || [keys[this.table]];
      selected=selected.filter(row=>{
        const old=rows.find(item=>identity.every(key=>item[key]===row[key]));
        if(old && this.options?.ignoreDuplicates) return false;
        if(old) Object.assign(old,row);else rows.push(row);
        return true;
      });
    } else if (this.operation==='update') {
      selected.forEach(row=>Object.assign(row,this.values));
      if(mode.loseAvatarResponse && this.table==='people' && this.values?.card_image) {
        return {data:null,error:{message:'確認用：アイコンの保存応答が失われました'}};
      }
    }
    else if (this.operation==='delete') data[this.table]=rows.filter(row=>!selected.includes(row));
    selected.sort((a,b)=>{
      for (const [key,asc] of this.orders) {
        const order=String(a[key]||'').localeCompare(String(b[key]||''))*(asc?1:-1);
        if (order) return order;
      }
      return 0;
    });
    const count=selected.length;
    if (this.bounds) selected=selected.slice(this.bounds[0],this.bounds[1]+1);
    return {data:backendValue(this.one?selected[0]||null:selected),error:null,count};
  }
  then(resolve,reject) {return this.result().then(resolve,reject);}
}
export function createClient() {
  return {
    from:table=>new Query(table),
    auth:{getSession:async()=>({data:{session:{user:{id:'demo-user'}}},error:null}),onAuthStateChange:()=>{},signOut:async()=>({error:null})},
    storage:{from:bucket=>({
      upload:async(path,blob)=>{
        if (bucket==='conversation-photos') {
          const mode=await fetch('/fixture-mode.json',{cache:'no-store'}).then(r=>r.json());
          if (mode.failConversationPhotoUpload) return {error:new Error('確認用：写真のアップロードに失敗しました')};
          if (photos.has(path)) return {error:new Error('確認用：写真はアップロード済みです')};
        }
        photos.set(path,blob);
        return {error:null};
      },
      download:async path=>{
        const mode=await fetch('/fixture-mode.json',{cache:'no-store'}).then(r=>r.json());
        if (mode.legacyPhoto && path==='demo-long/00000000-0000-4000-8000-000000000000.jpg') {
          const base64=await fetch('/tests/fixtures/tiny-jpeg.txt').then(r=>r.text());
          return {data:new Blob([Uint8Array.from(atob(base64.trim()),char=>char.charCodeAt(0))],{type:'image/jpeg'}),error:null};
        }
        return mode.failPhoto?{error:new Error('確認用：写真の取得失敗')}:{data:photos.get(path),error:photos.has(path)?null:new Error('写真なし')};
      },
      remove:async paths=>{paths.forEach(path=>photos.delete(path));return {error:null};},
    })},
  };
}
