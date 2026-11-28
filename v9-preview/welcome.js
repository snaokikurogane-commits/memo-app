// Optional, browser-local guide. It never creates or changes a person or memo.
const PURPOSES = [
  {id: 'work', label: '仕事・地域のつながり', hint: '次に会うときの話題に'},
  {id: 'friends', label: '友人・家族', hint: '好きなことや近況を忘れずに'},
  {id: 'everyday', label: 'いろいろな出会い', hint: '自分のペースで使いたい'},
];
const EXAMPLES = {
  work: {note: '来月のイベントを準備中。休日はカフェ巡りが好き。', next: 'イベントの準備、その後どうですか？', icon: 'coffee', label: 'カフェ'},
  friends: {note: '週末にキャンプへ行くそう。新しい道具の話で盛り上がった。', next: '週末のキャンプ、どうだった？', icon: 'camping', label: 'キャンプ'},
  everyday: {note: '最近、写真を撮るのが楽しいそう。桜の季節が待ち遠しい。', next: '最近、どんな写真を撮りましたか？', icon: 'camera', label: '写真'},
};
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const cleanNickname = value => String(value || '').trim().slice(0, 30);
const cleanPurpose = value => PURPOSES.some(item => item.id === value) ? value : '';
const scopeKey = ({project, userId} = {}) => typeof project === 'string' && project && typeof userId === 'string' && userId
  ? `people-notebook:welcome:v1:${JSON.stringify([project, userId])}` : null;

export { PURPOSES, cleanNickname, cleanPurpose, escapeHTML, scopeKey };

export function bindWelcome(dialog) {
  if (!dialog || typeof dialog.showModal !== 'function') throw new TypeError('案内用のdialogが必要です。');
  const memory = new Map();
  let key = null, step = 0, nickname = '', purpose = '', saved = {}, previousFocus = null;
  dialog.setAttribute('aria-labelledby', 'welcome-title');
  dialog.setAttribute('aria-describedby', 'welcome-description');

  function read(scope) {
    if (memory.has(scope)) return memory.get(scope);
    try {
      const value = JSON.parse(globalThis.localStorage?.getItem(scope) || 'null');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  function remember(completed) {
    const value = completed
      ? {dismissed: true, completed: true, nickname: cleanNickname(nickname), purpose: cleanPurpose(purpose)}
      : {dismissed: true, completed: Boolean(saved.completed), nickname: cleanNickname(saved.nickname), purpose: cleanPurpose(saved.purpose)};
    memory.set(key, value);
    try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* Still usable with blocked browser storage. */ }
  }
  function close() {
    if (dialog.open) dialog.close();
    dialog.innerHTML = '';
    key = null; step = 0; nickname = ''; purpose = ''; saved = {};
    previousFocus?.focus?.({preventScroll: true}); previousFocus = null;
  }
  function dismiss(completed = false) {
    if (!key) return;
    remember(completed); close();
  }
  function capture() {
    if (step !== 1) return;
    nickname = cleanNickname(dialog.querySelector('#welcome-nickname')?.value);
    purpose = cleanPurpose(dialog.querySelector('input[name="welcome-purpose"]:checked')?.value);
  }
  function intro() {
    return `<div class="welcome-art" aria-hidden="true">
      <span class="welcome-art-orbit welcome-art-orbit-one"></span><span class="welcome-art-orbit welcome-art-orbit-two"></span>
      <div class="welcome-art-note"><div class="welcome-art-person"><img src="./assets/interests/coffee.webp" alt=""><div><strong>あの人の、好きなこと。</strong><span>カフェ巡り · 写真</span></div></div><p>「今度、旅行に行くんです」</p><span class="welcome-art-next">次に聞く → 旅行、どうでしたか？</span></div>
      <img class="welcome-art-rabbit" src="./app-icon-rabbit-180.png" alt=""><img class="welcome-art-camera" src="./assets/interests/camera.webp" alt="">
    </div><p class="welcome-kicker">人物ネタ帳へようこそ</p><h2 id="welcome-title" tabindex="-1">会話のつづきを、<br>ひとことから。</h2><p id="welcome-description">好きなことも、何気ない会話も。<br>覚えておきたいことを、あなたの手元に。</p><div class="welcome-mini-steps"><span>人を追加</span><span aria-hidden="true">→</span><span>会話をメモ</span><span aria-hidden="true">→</span><span>会う前に確認</span></div>`;
  }
  function choices() {
    return `<p class="welcome-kicker">あなたに合う使い方で</p><h2 id="welcome-title" tabindex="-1">どんなつながりを<br>覚えておきたい？</h2><p id="welcome-description">どちらも任意です。あとから案内を開き直せます。</p><label class="welcome-name-label" for="welcome-nickname">呼び名 <span>任意</span></label><input id="welcome-nickname" type="text" maxlength="30" autocomplete="off" placeholder="例：あおい" value="${escapeHTML(nickname)}"><fieldset class="welcome-purposes"><legend>使いたい場面 <span>任意</span></legend>${PURPOSES.map(item => `<label class="welcome-purpose"><input type="radio" name="welcome-purpose" value="${item.id}"${purpose === item.id ? ' checked' : ''}><span><strong>${item.label}</strong><small>${item.hint}</small></span></label>`).join('')}</fieldset><p class="welcome-privacy">この設定は、このブラウザのこのアカウントだけに保存します。</p>`;
  }
  function example() {
    const example = EXAMPLES[purpose] || EXAMPLES.everyday;
    return `<p class="welcome-kicker">はじめのひとこと</p><h2 id="welcome-title" tabindex="-1">${nickname ? `${escapeHTML(nickname)}さん、<br>` : ''}まずは、一人から。</h2><p id="welcome-description">「人物」の「＋ 追加」から、覚えておきたい人を登録。会話は、こんな短いメモで大丈夫。</p><div class="welcome-example"><div class="welcome-example-head"><img src="./assets/interests/${example.icon}.webp" alt=""><div><strong>たとえば、こんなメモ</strong><span>${example.label}が好きな人</span></div><span class="welcome-sample-label">見本</span></div><p>${example.note}</p><div class="welcome-example-next"><strong>次に聞くこと</strong><p>${example.next}</p></div></div><p class="welcome-example-help">写真だけの記録もできます。<br>見本は保存されないので、気軽に始めましょう。</p>`;
  }
  function render(focus = true) {
    dialog.innerHTML = `<div class="welcome-layout"><div class="welcome-top"><span class="welcome-wordmark">人物ネタ帳 <span>はじめのガイド</span></span><span class="welcome-step-count" aria-label="3ステップ中の${step + 1}">${step + 1} / 3</span></div><div class="welcome-body">${[intro, choices, example][step]()}</div><div class="welcome-bottom"><div class="welcome-progress" aria-hidden="true">${[0, 1, 2].map(index => `<span${index === step ? ' class="current"' : ''}></span>`).join('')}</div><div class="welcome-actions">${step > 0 ? '<button id="welcome-back" class="secondary" type="button" data-welcome-action="back">戻る</button>' : ''}<button id="${step === 2 ? 'welcome-finish' : 'welcome-next'}" class="primary" type="button" data-welcome-action="${step === 2 ? 'finish' : 'next'}">${step === 2 ? '人物ネタ帳をはじめる' : step === 0 ? '使い方を見る' : '次へ'}</button></div><button id="welcome-skip" class="welcome-skip" type="button" data-welcome-action="skip">スキップして始める</button><p class="welcome-reopen">使い方は「使い方ガイド」からいつでも確認できます。</p></div></div>`;
    if (focus) dialog.querySelector('#welcome-title')?.focus({preventScroll: true});
  }
  function open(scope) {
    const nextKey = scopeKey(scope);
    if (!nextKey) return false;
    if (dialog.open) close();
    key = nextKey; saved = read(key); step = 0;
    nickname = cleanNickname(saved.nickname); purpose = cleanPurpose(saved.purpose);
    previousFocus = dialog.ownerDocument?.activeElement;
    render(false); dialog.showModal();
    dialog.querySelector('#welcome-title')?.focus({preventScroll: true});
    return true;
  }
  dialog.addEventListener('click', event => {
    const action = event.target.closest?.('[data-welcome-action]')?.dataset.welcomeAction;
    if (!key || !action) return;
    if (action === 'skip') dismiss();
    else if (action === 'finish' && step === 2) dismiss(true);
    else if (action === 'next' && step < 2) {capture(); step += 1; render();}
    else if (action === 'back' && step > 0) {capture(); step -= 1; render();}
  });
  dialog.addEventListener('cancel', event => {event.preventDefault(); dismiss();});
  return {
    offer(scope) {const scopeId = scopeKey(scope); return scopeId && !read(scopeId).dismissed ? open(scope) : false;},
    open,
    close,
  };
}
