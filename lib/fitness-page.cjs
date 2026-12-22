'use strict';

// The private bundle contains both the app and its own inline copy of the
// sync client. Adapt the authenticated response only, never the stored bundle.
const compatibility = `<script data-training-compat="1">
function fitnessDay(date) {
  // Training days start at midnight in Shanghai (UTC+8).
  return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
function fitnessId(provider) {
  if (typeof provider.randomUUID === 'function') return provider.randomUUID();
  var bytes = provider.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  var id = '';
  for (var i = 0; i < bytes.length; i++) {
    if (i === 4 || i === 6 || i === 8 || i === 10) id += '-';
    id += ('0' + bytes[i].toString(16)).slice(-2);
  }
  return id;
}
function fitnessNotice(state) {
  var note = document.getElementById('trainingNotice');
  var status = document.getElementById('syncStatus');
  if (state === 'synced' || (note.hidden && state === 'syncing')) {
    note.hidden = true;
    return;
  }
  note.hidden = false;
  note.firstChild.textContent = state ? status.textContent + ' ' :
    '训练页未加载完成。请重新打开页面，保留本机数据。';
  note.lastChild.hidden = !state || state === 'loading' || state === 'syncing';
}
document.addEventListener('DOMContentLoaded', function () {
  var status = document.getElementById('syncStatus');
  if (!document.querySelector('#weeklyBoard .week-row') || !status.dataset.state) {
    fitnessNotice(null);
  }
});
</script>`;

const notice = '<p id="trainingNotice" role="status"><span>正在加载训练计划… 若长时间无响应，请重新打开页面，保留本机数据。</span><a hidden href="#syncStatus">查看同步状态</a></p>';
const board = /<div\b[^>]*\bid="weeklyBoard"[^>]*>/;
const shanghaiFormatter = /new Intl\.DateTimeFormat\("en-CA",\s*\{timeZone:"Asia\/Shanghai",\s*year:"numeric",month:"2-digit",day:"2-digit"\}\)\.format\(/g;

function prepareFitnessPage(html) {
  if (html.includes('data-training-compat') || !board.test(html) ||
      !html.includes('id="syncStatus"') || !html.includes('id="allRecordsButton"') ||
      !html.includes('function renderSyncStatus(info){') ||
      !html.includes("$('#syncStatus').dataset.state=info.status;")) return html;

  const page = html.replace(/<script>([\s\S]*?)<\/script>/g, (tag, source) => {
    const isApp = source.includes('function renderSyncStatus(info){');
    if (!isApp && !source.includes('root.FitnessSync=')) return tag;
    let code = source.replace(/\b(this\.crypto|crypto)\.randomUUID\(\)/g, 'fitnessId($1)');
    if (isApp) {
      code = code
        .replace(shanghaiFormatter, 'fitnessDay(')
        .replace(/\.replaceAll\('-',/g, '.replace(/-/g,')
        .replace(/\.replaceChildren\(\);/g, ".textContent='';")
        .replace(/groups\.at\(-1\)/g, 'groups[groups.length - 1]')
        .replace(/Object\.hasOwn\(/g, 'Object.prototype.hasOwnProperty.call(')
        .replace('function renderHistory(){', `function renderHistory(){
          document.getElementById('allRecordsButton').textContent =
            records.length ? '全部记录（' + records.length + '）' : '全部记录';`)
        .replace("$('#syncStatus').dataset.state=info.status;", "$('#syncStatus').dataset.state=info.status;fitnessNotice(info.status);");
    }
    return '<script>' + code + '</script>';
  });
  return page.replace(board, tag => notice + tag).replace('<script>', () => compatibility + '<script>');
}

module.exports = { prepareFitnessPage };
