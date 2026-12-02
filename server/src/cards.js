import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { randomInt, createHash } from 'node:crypto';

// Read only the project's existing, trusted deck source. No request input is evaluated.
const source = readFileSync(new URL('../../dist/decks.js', import.meta.url), 'utf8');
const decks = runInNewContext(`${source}\nJSON.stringify({daily: dailyDeck, weekly: weeklyDeck});`, {}, { timeout: 1000 });
const { daily, weekly } = JSON.parse(decks);
const moodIds = ['default', 'happy', 'calm', 'anxious', 'angry', 'low', 'envious', 'regretful'];
const kinds = ['daily', 'moment', 'weekly'];

export function validateDrawInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['kind', 'mood'].includes(key))) {
    throw Object.assign(new Error('只接受 kind 和 mood 两个字段'), { status: 400 });
  }
  const { kind = 'daily', mood = 'default' } = body;
  if (!kinds.includes(kind) || !moodIds.includes(mood)) throw Object.assign(new Error('抽牌玩法或心情无效'), { status: 400 });
  return { kind, mood: kind === 'weekly' ? 'default' : mood };
}

export function periodFor(kind, now = new Date()) {
  // Product periods follow Asia/Shanghai regardless of the server's timezone.
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  const date = new Date(`${get('year')}-${get('month')}-${get('day')}T00:00:00Z`);
  if (kind === 'weekly') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function chooseCard(kind, mood) {
  const deck = kind === 'weekly' ? weekly : daily;
  const card = deck[randomInt(deck.length)];
  const [reading, action] = kind === 'weekly' ? [card.reading, card.action] : card.messages[mood];
  const { title, symbol, color, verse } = card;
  return { title, symbol, color, verse, reading, action, mood };
}

export function publicDecks() {
  const clean = deck => deck.map(({ title, symbol, color, verse }) => ({
    id: createHash('sha256').update(title).digest('hex').slice(0, 12), title, symbol, color, verse,
  }));
  return { daily: clean(daily), weekly: clean(weekly) };
}
