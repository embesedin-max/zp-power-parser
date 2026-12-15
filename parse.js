const https = require('https');

const GIST_ID = process.env.GIST_ID;
const GIST_TOKEN = process.env.GIST_TOKEN;
const TG_ALARM_URL = 'https://' + 't.me/s/zoe_alarm';
const TG_NEWS_URL = 'https://' + 't.me/s/zoda_gov_ua';

function fetchHtml(url) {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    };
    https.get(url, options, (res) => {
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

function cleanMessage(rawHtml) {
  return rawHtml
    .split('</div>')[0]
    .replace(/^[^>]+>/, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}

async function run() {
  // 1. Збираємо графіки світла з ZOE_Alarm
  const html = await fetchHtml(TG_ALARM_URL);
  const messages = html.split('tgme_widget_message_text');
  let latestScheduleText = '';
  let scheduleHeader = '';

  for (let i = messages.length - 1; i > 0; i--) {
    const text = cleanMessage(messages[i]);
    if (!latestScheduleText && text.includes('1.1:') && text.includes('6.2:')) {
      latestScheduleText = text;
      const firstLine = text.split('\n').find(line => line.includes('ГПВ') || line.includes('відключень'));
      scheduleHeader = firstLine ? firstLine.trim() : 'Актуальний ГПВ (ZOE_Alarm)';
      break;
    }
  }

  const queueNames = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];
  const queues = {};

  queueNames.forEach(q => {
    if (!latestScheduleText) {
      queues[q] = ['Графік у останніх повідомленнях не знайдено'];
      return;
    }
    const regex = new RegExp(`${q}:[^\\n]*`, 'g');
    const match = latestScheduleText.match(regex);
    if (match && match[0]) {
      const timeRanges = match[0].match(/\d{2}:\d{2}\s*[-–—]\s*\d{2}:\d{2}/g);
      queues[q] = timeRanges 
        ? timeRanges.map(t => `${t} (Немає світла)`)
        : ['Відключень за графіком не заплановано'];
    } else {
      queues[q] = ['Відключень за графіком не заплановано'];
    }
  });

  // 2. Збираємо 3 свіжі новини Запоріжжя з каналу ЗОВА
  const newsHtml = await fetchHtml(TG_NEWS_URL);
  const newsMessages = newsHtml.split('tgme_widget_message_text');
  const news = [];

  for (let i = newsMessages.length - 1; i > 0 && news.length < 3; i--) {
    const text = cleanMessage(newsMessages[i]);
    if (text.length > 40) {
      news.push({
        id: String(i),
        text: text.slice(0, 220) + (text.length > 220 ? '...' : '')
      });
    }
  }

  const now = new Date().toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' });
  const result = {
    updatedAt: now,
    header: scheduleHeader,
    queues,
    news
  };

  const status = await updateGist(result);
  console.log('Gist оновлено (світло + новини ЗОВА), статус:', status);
}

run();
