// Slashed — the crowd: everyone else on Slash.
//
// Who is on the site right now, who can be asked into a party, who sends you an invite, who answers a message,
// and how each of them plays (how fast they lock in, how often they are right, what they say when the answer
// lands). There is no server yet, so all of it is made up here, on the device: the people are stand-ins named
// after figures from a finance team's day (Basis Point, Burn Rate, Net Thirty…), each with a made-up year of
// their own. They come and go on a slow clock so the room feels lived in.
//
// This is the one file to replace when there is a real room to join. What the rest of the app uses:
//   crowd.online()            who is here now: [{ id, name, where, busy }]
//   crowd.count               how many are on Slash now (more than the list shows)
//   crowd.invite(id)          ask someone in → Promise<{ ok, line }>
//   crowd.message(id, text)   send a line; their answer arrives as a 'message' event
//   crowd.find(name)          the person someone means by a name, or null
//   crowd.thread(id)          what has been said between you
//   crowd.on(name, fn)        'change' | 'invite' { from } | 'message' { from, text }
//   persona(id)               how a player plays (speed, sharp, cocky, chatty, faves)
//   line(kind, ctx)           something a player says when `kind` happens

const HANDLES = [
  'Basis Point', 'Burn Rate', 'Net Thirty', 'Cap Table', 'Dry Powder', 'Run Rate', 'Petty Cash', 'Bull Run',
  'Blue Chip', 'Yield Curve', 'Top Line', 'Free Cash', 'Par Value', 'Wire Day', 'Gross Margin', 'Compound',
  'The Float', 'Escrow', 'Arbitrage', 'Accrual', 'Ledger', 'Rollover', 'Soft Close', 'Month End',
];
const WHERE = { reel: 'On the reel', story: 'Riding Story', overview: 'On Overview', party: 'In a party' };
const DMS = 'slashed.dms';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const unit = (s) => (hash(s) % 10007) / 10007;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (_) { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* private mode */ } };

/** How a player plays. The same id always plays the same way. */
export function persona(id) {
  const faves = ['🔥', '👏', '😂', '😮', '💸', '💀', '🫡', '👀'];
  const a = hash(id + ':faves');
  return {
    speed: 0.15 + unit(id + ':speed') * 0.8,        // 1 locks in early
    sharp: 0.34 + unit(id + ':sharp') * 0.4,        // how often they are right
    cocky: unit(id + ':cocky') > 0.62,              // votes for themselves when in doubt
    chatty: 0.25 + unit(id + ':chatty') * 0.6,      // how often they have something to say
    faves: [faves[a % 8], faves[(a >> 3) % 8], faves[(a >> 6) % 8]],
  };
}

// What people say. Short, lower-case, the way a group chat sounds. `{you}` and `{name}` are filled in.
const LINES = {
  hello: ['let’s slash', 'ok who’s ready', 'i’ve been training for this', 'no mercy', 'hi hi', 'be gentle'],
  ask: ['easy', 'oh no', 'i know this one', 'this is rigged', 'hmm', 'wait wait'],
  locked: ['locked', 'in', 'done. hurry up', 'final answer'],
  right: ['called it', 'too easy', 'never in doubt', 'told you', 'light work', 'i read the room'],
  wrong: ['no way', 'robbed', 'recount', 'i was so sure', 'who saw that coming', 'pain'],
  mine: ['that’s me', 'guilty', 'i contain multitudes', 'the numbers don’t lie', 'thank you, thank you'],
  youRight: ['ok {you} 👀', '{you} is cooking', 'how did {you} know', '{you} has a spreadsheet for this'],
  youWrong: ['{you}…', 'so close {you}', 'we believed in you {you}'],
  youLead: ['{you} stop', 'someone catch {you}', 'all eyes on {you}'],
  slow: ['tick tock', 'any day now', '{you}?'],
  wait: ['press start already', 'who else is coming', 'stretching', 'i’ve got my spreadsheet open', 'ready', 'loser buys lunch', 'is it on yet'],
  end: ['gg', 'rematch', 'again.', 'good game all', 'i demand a recount', 'same time next year'],
};
/** A line for `kind`, or '' when nobody has anything to say. */
export function line(kind, { you = 'you' } = {}) {
  const pool = LINES[kind];
  return pool ? pick(pool).replace('{you}', you) : '';
}

// What someone answers when you message them: a little of what you said, mostly who they are.
const REPLIES = {
  party: ['in. send it', 'say when', 'only if i win', 'give me two minutes', 'starting without me is illegal'],
  hi: ['hey!', 'oh hi', 'hello from month end', 'hi, how was your year?'],
  question: ['ask me after close', 'depends who’s asking', 'ha. yes', 'i’ll check the ledger'],
  other: ['ha', 'noted', 'love that', 'bold', 'putting that in the notes', 'say less'],
};
const replyTo = (text) => {
  const t = text.toLowerCase();
  if (/party|play|game|join|slash/.test(t)) return pick(REPLIES.party);
  if (/^(hi|hey|hello|yo|sup)\b/.test(t)) return pick(REPLIES.hi);
  if (t.includes('?')) return pick(REPLIES.question);
  return pick(REPLIES.other);
};

class Crowd {
  constructor() {
    this.listeners = {};
    this.people = HANDLES.map((name, i) => ({
      id: 'c-' + name.toLowerCase().replace(/[^a-z]+/g, '-'), name,
      where: ['reel', 'story', 'overview', 'party'][hash(name) % 4],
      here: i < 9,                                             // nine to begin with; the rest drift in
    }));
    this.extra = 11 + (hash(String(new Date().getHours())) % 9);   // people on Slash who are not in the list
    this.asked = false;                                        // one invite comes your way per visit
    this.t0 = Date.now();
    this.quiet = false;                                        // true while you are in a party: nobody asks then
    if (typeof window !== 'undefined') this.timer = setInterval(() => this.drift(), 2600);
  }

  on(name, fn) { (this.listeners[name] || (this.listeners[name] = [])).push(fn); }
  emit(name, data) { (this.listeners[name] || []).forEach((fn) => fn(data)); }

  get count() { return this.people.filter((p) => p.here).length + this.extra; }

  /** Who is here now, the free ones first. */
  online() {
    return this.people.filter((p) => p.here)
      .map((p) => ({ id: p.id, name: p.name, where: WHERE[p.where], busy: p.where === 'party' }))
      .sort((a, b) => a.busy - b.busy);
  }

  /** The person a name means: "burn rate", "Burn", "basis". */
  find(name) {
    const q = String(name || '').trim().toLowerCase();
    if (!q) return null;
    const on = this.people.filter((p) => p.here), all = this.people;
    return on.find((p) => p.name.toLowerCase() === q) || on.find((p) => p.name.toLowerCase().startsWith(q))
      || on.find((p) => p.name.toLowerCase().includes(q)) || all.find((p) => p.name.toLowerCase().includes(q)) || null;
  }

  /** The room changes a little: someone arrives, someone leaves, someone moves on to another part of the year. */
  drift() {
    const P = this.people, r = Math.random();
    const p = pick(P);
    if (r < 0.34) { const here = P.filter((x) => x.here).length; if (!p.seated && (p.here ? here > 6 : here < 14)) p.here = !p.here; }
    else if (r < 0.7 && !p.seated) p.where = pick(['reel', 'story', 'overview', 'overview', 'party']);
    else this.extra = Math.max(6, Math.min(34, this.extra + (Math.random() < 0.5 ? -1 : 1)));
    this.emit('change');
    // Once you have been around for a while, someone asks you in.
    if (!this.asked && !this.quiet && Date.now() - this.t0 > 48000 && Math.random() < 0.3) {
      const from = pick(P.filter((x) => x.here && x.where !== 'party'));
      if (from) { this.asked = true; this.emit('invite', { from: { id: from.id, name: from.name } }); }
    }
  }

  /** Ask someone into your party. They answer in a second or two; someone already in a party says so. */
  invite(id) {
    const p = this.people.find((x) => x.id === id);
    return new Promise((done) => {
      if (!p || !p.here) return done({ ok: false, line: 'Just left.' });
      setTimeout(() => {
        if (p.where === 'party' && Math.random() < 0.8) return done({ ok: false, line: 'Mid-game. Next one.' });
        p.where = 'party'; p.seated = true;
        this.emit('change');
        done({ ok: true, line: line('hello') });
      }, 1100 + Math.random() * 1900);
    });
  }

  /** They have left your table (the party closed). */
  release() { this.people.forEach((p) => { if (p.seated) { p.seated = false; p.where = 'overview'; } }); }

  thread(id) { return (read(DMS, {})[id] || []).slice(-30); }

  /** Send a line to someone. Their answer comes back as a 'message' event (and is kept with the thread). */
  message(id, text) {
    const p = this.people.find((x) => x.id === id);
    const said = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!p || !said) return false;
    const keep = (me, t) => { const all = read(DMS, {}); all[id] = (all[id] || []).concat({ me, text: t, at: Date.now() }).slice(-30); write(DMS, all); };
    keep(true, said);
    setTimeout(() => {
      const back = replyTo(said);
      keep(false, back);
      this.emit('message', { from: { id: p.id, name: p.name }, text: back });
    }, 1500 + Math.random() * 2400);
    return true;
  }
}

export const crowd = new Crowd();
