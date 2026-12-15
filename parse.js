const https = require('https');

const GIST_ID = process.env.GIST_ID;
const GIST_TOKEN = process.env.GIST_TOKEN;
const TG_URL = 'https://' + 't.me/s/Zaporizhzhyaoblenergo';

function fetchHtml(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

function updateGist(content) {
  const payload = JSON.stringify({
    files: { 'zp-power.json': { content: JSON.stringify(content, null, 2) } }
  });

  const options = {
    hostname: 'api.' + 'github.com',
    path: `/gists/${GIST_ID}`,
    method: 'PATCH',
    headers: {
      'User-Agent': 'ZP-Power-Bot',
      'Authorization': `token ${GIST_TOKEN}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    }
  };

  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      res.on('data', () => {});
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function run() {
  const html = await fetchHtml(TG_URL);
  const messages = html.split('tgme_widget_message_text');
  
  // Шукаємо найсвіжіше повідомлення з графіком відключень
  let latestScheduleText = '';
  for (let i = messages.length - 1; i > 0; i--) {
    const cleanText = messages[i]
      .split('</div>')[0]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ');

    if (cleanText.includes('1.1') && (cleanText.includes('ГПВ') || cleanText.includes('черг'))) {
      latestScheduleText = cleanText;
      break;
    }
  }

  if (!latestScheduleText) {
    console.log('Нових графіків у останніх повідомленнях не знайдено.');
    return;
  }

  const queueNames = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];
  const queues = {};

  queueNames.forEach(q => {
    const regex = new RegExp(`${q}[^\\n]*`, 'g');
    const match = latestScheduleText.match(regex);
    if (match && match[0]) {
      const timeRanges = match[0].match(/\d{2}:\d{2}\s*[-–—]\s*\d{2}:\d{2}/g);
      queues[q] = timeRanges 
        ? timeRanges.map(t => `${t} (Немає світла)`)
        : ['Відключень за графіком не заплановано'];
    } else {
      queues[q] = ['Немає даних у поточному повідомленні'];
    }
  });

  const now = new Date().toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' });
  const result = { updatedAt: now, queues };

  const status = await updateGist(result);
  console.log('Gist оновлено, статус:', status);
}

run();
