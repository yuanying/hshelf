const defaults = { direction: 'ltr', cover: 'alone' };
const options = {
  direction: { label: '綴じ方向', values: { ltr: '左綴じ', rtl: '右綴じ' } },
  cover: { label: '表紙', values: { alone: '表紙を単独にする', paired: '表紙から組む' } },
};

export function resolveReading(path, settings) {
  const result = Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, { value, source: null }]));
  for (const id of path) {
    for (const [key, { values }] of Object.entries(options)) {
      const value = settings[id]?.[key];
      if (Object.hasOwn(values, value)) result[key] = { value, source: id };
    }
  }
  return result;
}

export function createReadingSettings(main, works) {
  const storageKey = 'hshelf-mock-c-reading';
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem(storageKey)) ?? {}; } catch {}

  function resolve(work) {
    const path = [];
    for (let node = work; node; node = works.find(entry => entry.id === node.parent)) path.unshift(node.id);
    return resolveReading(path, settings);
  }

  function save(work, changes) {
    const next = { ...settings[work.id], ...changes };
    for (const key of Object.keys(next)) if (!next[key]) delete next[key];
    if (Object.keys(next).length) settings[work.id] = next;
    else delete settings[work.id];
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch {}
  }

  function open(work, onSave) {
    const dialog = document.createElement('dialog');
    dialog.className = 'reading-dialog';
    dialog.setAttribute('aria-labelledby', 'reading-title');
    const configured = resolve(work);
    const inherited = resolve(works.find(entry => entry.id === work.parent));
    const scope = work.pages ? 'この本' : 'このフォルダ';
    const sourceLabel = source => source === null ? '組み込みの既定値' : works.find(entry => entry.id === source).title;
    dialog.innerHTML = `<form method="dialog">
      <h2 id="reading-title">${work.pages ? 'この本の読み方' : 'このフォルダ以下の読み方'}</h2>
      <p>${work.title}${work.pages ? ' だけに適用' : ' と、個別設定のない配下のフォルダ・本に適用'}</p>
      ${Object.entries(options).map(([key, { label, values }]) => {
        const { value, source } = configured[key];
        const own = source === work.id;
        return `<label for="reading-${key}">${label}</label>
          <select id="reading-${key}" name="${key}">
            <option value="">${own ? '継承に戻す' : '継承する'}（${sourceLabel(inherited[key].source)}：${values[inherited[key].value]}）</option>
            ${Object.entries(values).map(([id, text]) => `<option value="${id}"${own && value === id ? ' selected' : ''}>${text}</option>`).join('')}
          </select>
          <small>${own ? `${scope}で設定` : `継承中：${sourceLabel(source)} から`}（${values[value]}）</small>`;
      }).join('')}
      <div class="reading-dialog-actions">
        <button class="action secondary" value="cancel">閉じる</button>
        <button class="action" value="save">保存</button>
      </div>
    </form>`;
    main.append(dialog);
    const form = dialog.querySelector('form');
    form.addEventListener('submit', event => {
      if (event.submitter?.value !== 'save') return;
      save(work, Object.fromEntries(new FormData(form)));
      onSave?.();
    });
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
  }

  return { resolve, save, open };
}
