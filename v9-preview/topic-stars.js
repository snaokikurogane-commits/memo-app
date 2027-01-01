// Which of nine everyday themes a person has already talked about, read from the memos themselves.
// A star can be corrected by hand; only corrections are stored (people.topic_stars).
import {interestsForTags} from './interest-icons.js?v=9-20261127-photo-notes';
import {childrenInfo} from './family.js?v=9-20261127-photo-notes';

const words = text => new RegExp(text.split(' ').join('|'), 'i');
// Clockwise from the top of the chart.
export const topicStars = [
  {id:'food',label:'食べ物',icon:'food',
    words:words('ご飯 ごはん ランチ 美味し おいし カフェ スイーツ ラーメン 居酒屋 お酒 酒飲 ビール 日本酒 チョコ カカオ バーガー パティシエ ドーナツ 料理 中華 うどん 焼肉 寿司 スシロー'),
    questions:['最近おいしかったお店はありますか？','お昼はいつもどうしていますか？','甘いものは好きですか？']},
  {id:'travel',label:'旅行',icon:'travel',
    words:words('旅行 一人旅 ハワイ ホテル 観光 飛行機 万博 海外 温泉 沖縄 台湾 京都 へ行った ディズニーシー'),
    questions:['最近どこか出かけましたか？','これから行ってみたい場所はありますか？','旅行は計画を立てるほうですか？']},
  {id:'game',label:'映画・ゲーム',icon:'movie',
    words:words('映画 洋画 ゲーム Switch Netflix YouTube ドラマ アニメ 漫画 ポケモン ポケポケ 番組 マーダーミステリー Nintendo ゲーミング'),
    questions:['最近おもしろかった映画やドラマはありますか？','YouTubeは何を見ることが多いですか？','ゲームはしますか？']},
  {id:'school',label:'学生時代',icon:'college',
    words:words('学生時代 大学時代 高校時代 中学時代 部活 サークル 同級生 専門学校'),
    questions:['学生のころは部活をしていましたか？','学生のころ、どんなアルバイトをしていましたか？','得意だった科目は何ですか？']},
  {id:'work',label:'仕事',icon:'work',
    words:words('仕事 職場 上司 会議 残業 転職 異動 業務 出勤 通勤 組合 研修 勤務 担当 窓口 復帰 現場 社労士'),
    questions:['最近、お仕事は忙しいですか？','今の仕事でおもしろいのはどんなところですか？','前はどんな仕事をしていましたか？']},
  {id:'family',label:'家族',icon:'children',
    words:words('奥さん 嫁さん 旦那 夫婦 妻 息子 娘 子ども 子供 お子さん 孫 妊娠 出産 育児 結婚 入籍 婚約 彼女 彼氏 プロポーズ お母さん お父さん 母親 父親 両親 妹 お姉さん お兄さん 弟 恋愛'),
    questions:['ご家族はお元気ですか？','お休みの日はご家族と過ごすことが多いですか？','ご実家にはよく帰りますか？']},
  {id:'local',label:'地元・住まい',icon:'hometown',
    words:words('地元 実家 帰省 出身 一人暮らし 新居 引っ越し 引越し 住んで 同棲'),
    questions:['地元はどちらですか？','家の近くによく行くお店はありますか？','今のところに住んで長いですか？']},
  {id:'sports',label:'スポーツ',icon:'soccer',
    words:words('スポーツ ジム 筋トレ ゴルフ 野球 サッカー フットサル テニス マラソン バスケ バレーボール ヨガ マッスル 水泳 ランニング'),
    questions:['体を動かすのは好きですか？','スポーツは見るほうですか、するほうですか？','最近、運動していますか？']},
  {id:'hobby',label:'趣味',icon:'music',
    words:words('趣味 カメラ イラスト 読書 音楽 ライブ 推し アイドル 釣り キャンプ 車買 車を買 新車 バイク おしゃれ ガンプラ パチンコ スロット 競馬 歴史 曲が好き ボカロ ディズニー サンリオ ファンクラブ フルーツジッパー FRUITS\\sZIPPER 愛犬 愛猫 ペット 犬を飼 猫を飼'),
    questions:['休みの日は何をしていることが多いですか？','最近ハマっているものはありますか？','昔から続けていることはありますか？']},
];
// Easiest to bring up first. Family is never suggested: it can touch on things better left to them.
const suggestionOrder = ['food','travel','hobby','game','local','sports','school','work'];
const themeOfInterest = new Map(Object.entries({
  food:'food coffee cooking baking bread sweets alcohol',
  travel:'travel onsen airplane',
  game:'movie gaming anime manga boardgame',
  sports:'tennis gym running soccer baseball basketball golf cycling hiking swimming yoga',
  work:'study', family:'parenting', none:'other',
}).flatMap(([theme, ids]) => ids.split(' ').map(id => [id, theme])));

const normalized = value => String(value || '').normalize('NFKC');
const conversationText = item => [item.recap, item.note].filter(Boolean).map(normalized).join('\n');

// The one line of a long memo that made the star light up.
export function topicExcerpt(conversation, star) {
  const line = conversationText(conversation).split(/[\n。]|\s\/\s/).map(part => part.trim().replace(/^[・\-*]\s*/, ''))
    .find(part => star.words.test(part)) || '';
  if (line.length <= 80) return line;
  const start = Math.max(0, line.search(star.words) - 30);
  return `${start ? '…' : ''}${line.slice(start, start + 78)}…`;
}

function profileThemes(detail) {
  const themes = new Set(interestsForTags(detail.person.profile_tags).map(icon => themeOfInterest.get(icon.id) || 'hobby'));
  if (detail.familyMembers?.length || childrenInfo(detail.person).hasChildren) themes.add('family');
  return themes;
}

// `conversations` come newest first. A correction is true (talked about) or the time it was set back to
// "not yet", so that a memo written afterwards can light the star again.
export function topicStarStates(detail) {
  const saved = detail.person.topic_stars || {};
  const profile = profileThemes(detail);
  return topicStars.map(star => {
    const fix = saved[star.id];
    const resetAt = typeof fix === 'string' ? Date.parse(fix) : NaN;
    const source = (detail.conversations || []).find(item => star.words.test(conversationText(item)) &&
      !(Date.parse(item.created_at) <= resetAt)) || null;
    const fromProfile = Number.isNaN(resetAt) && profile.has(star.id);
    return {star, source, fromProfile, heard:Boolean(source) || fromProfile || fix === true};
  });
}

export function suggestedStars(states, limit = 3) {
  const open = new Set(states.filter(item => !item.heard).map(item => item.star.id));
  return suggestionOrder.filter(id => open.has(id)).slice(0, limit);
}

// The value to store after a correction. Nothing is kept when the memos already say the same.
export function correctedTopicStars(detail, id, heard, now = new Date()) {
  const next = {...(detail.person.topic_stars || {})};
  delete next[id];
  const automatic = topicStarStates({...detail, person:{...detail.person, topic_stars:next}}).find(item => item.star.id === id)?.heard;
  if (automatic !== heard) next[id] = heard ? true : now.toISOString();
  return Object.keys(next).length ? next : null;
}
