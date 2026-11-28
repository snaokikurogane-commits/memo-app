import { PURPOSES, cleanNickname, cleanPurpose, escapeHTML, scopeKey } from "../v9-preview/welcome.js?v=10-20261128";

export function bindQuickGuide(dialog, { willAddPerson, enter }) {
  const memory = new Map();
  let key = null;
  let opener = null;
  let settingsOpen = false;
  dialog.setAttribute("aria-labelledby", "welcome-title");
  dialog.setAttribute("aria-describedby", "welcome-description");

  function read(scope) {
    if (memory.has(scope)) return memory.get(scope);
    try {
      return JSON.parse(localStorage.getItem(scope)) || {};
    } catch {
      return {};
    }
  }

  function write(values) {
    const value = { ...read(key), ...values };
    memory.set(key, value);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Browser storage is optional. */ }
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    dialog.replaceChildren();
    opener?.focus({ preventScroll: true });
    key = opener = null;
  }

  function open(scope, settings = false) {
    const nextKey = scopeKey(scope);
    if (!nextKey) return false;
    close();
    key = nextKey;
    opener = dialog.ownerDocument.activeElement;
    settingsOpen = settings;
    const values = read(key);
    const title = settings ? "使い方の設定" : "人物ネタ帳へようこそ";
    dialog.innerHTML = `<header class="v10-guide-header">
      <img src="./app-icon-rabbit-180.png" alt="">
      <h2 id="welcome-title" tabindex="-1">${title}</h2>
    </header><div class="v10-guide-content">${settings
      ? `<p id="welcome-description">呼び名と利用目的は任意です。このブラウザに保存します。</p>
        <form>
          <label>呼び名<input id="welcome-nickname" type="text" maxlength="30" value="${escapeHTML(cleanNickname(values.nickname))}"></label>
          <label>利用目的<select id="welcome-purpose"><option value="">選択しない</option>${PURPOSES.map(
            purpose => `<option value="${purpose.id}"${values.purpose === purpose.id ? " selected" : ""}>${purpose.label}</option>`,
          ).join("")}</select></label>
          <button class="primary" type="submit">設定を保存</button>
        </form>
        <button class="text-button" type="button" data-guide="close">閉じる</button>`
      : `<p id="welcome-description">会話を短く残して、次に会う前に見返せます。</p>
        <figure class="v10-guide-example">
          <figcaption><span class="v10-guide-avatar" aria-hidden="true">佐</span><span>佐藤 みのり <small class="muted">見本</small></span></figcaption>
          <p>週末は山歩きに行くそう。</p>
          <div class="v10-guide-next"><span>会う前のメモ</span>山歩き、どうだった？</div>
        </figure>
        <button id="welcome-finish" class="primary" type="button" data-guide="enter">${willAddPerson() ? "最初の人物を追加" : "人物を見る"}</button>
        <button id="welcome-skip" class="text-button" type="button" data-guide="skip">スキップ</button>`}
    </div>`;
    dialog.showModal();
    dialog.querySelector("#welcome-title").focus({ preventScroll: true });
    return true;
  }

  function dismiss(start) {
    if (!key) return;
    if (!settingsOpen) write({ dismissed: true, completed: start || Boolean(read(key).completed) });
    const addPerson = start && willAddPerson();
    const showPeople = !settingsOpen && start;
    close();
    if (showPeople) enter(addPerson);
  }

  dialog.addEventListener("click", event => {
    const action = event.target.closest("[data-guide]")?.dataset.guide;
    if (action) dismiss(action === "enter");
  });
  dialog.addEventListener("submit", event => {
    event.preventDefault();
    if (!key || !settingsOpen) return;
    write({
      nickname: cleanNickname(dialog.querySelector("#welcome-nickname").value),
      purpose: cleanPurpose(dialog.querySelector("#welcome-purpose").value),
    });
    close();
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    dismiss(false);
  });
  return {
    close,
    open,
    offer(scope) {
      const scopeId = scopeKey(scope);
      return Boolean(scopeId && !read(scopeId).dismissed && open(scope));
    },
  };
}
