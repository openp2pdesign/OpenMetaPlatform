// chat-trace.js's trace with the parts that depend on the day it ran replaced, for checkpoint.sh to compare two runs:
//
//   node tests/omp/chat-dates.js <chat.json>   (writes the result to its output)
//
// log.B_dates are the first five dates the chat shows: the three older messages that chat-trace.js inserts (40 days, 3
// days and 1 day before, at 10:00, 14:30 and 09:15), and two just sent. Each is compared with what simple-chat should
// show on that day, and replaced by a placeholder only if it is exactly that: a wrong day, hour or format stays as it
// is, and shows as a difference. The day of the run is the trace's `ranAt` (local time), or, in a trace written before
// it had one, the file's date. (A run across midnight may leave a "Yesterday" in it: run it again.)
const fs = require('fs');

const two = n => String(n).padStart(2, '0');
const clock = d => two(d.getHours() % 12 || 12) + ':' + two(d.getMinutes()) + (d.getHours() < 12 ? ' am' : ' pm');
const daysBefore = (now, n, h, m) => { const d = new Date(now); d.setDate(d.getDate() - n); d.setHours(h, m, 0, 0); return d; };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SENT_WITHIN_MIN = 10;   // "just sent": at most this long before the run's time

function normalise(shown, now) {
  const old = daysBefore(now, 40, 10, 0), week = daysBefore(now, 3, 14, 30);
  const expected = [
    [two(old.getDate()) + '/' + two(old.getMonth() + 1) + '/' + old.getFullYear() + ' 10:00 am', '<the date 40 days before> 10:00 am'],
    ['Last ' + WEEKDAYS[week.getDay()] + ' at 02:30 pm', 'Last <weekday 3 days before> at 02:30 pm'],
    ['Yesterday at 09:15 am', 'Yesterday at 09:15 am']
  ];
  const sent = Array.from({ length: SENT_WITHIN_MIN + 1 }, (_, i) => clock(new Date(now.getTime() - i * 60000)));
  return shown.map((text, i) => expected[i] ? (text === expected[i][0] ? expected[i][1] : text) : (sent.includes(text) ? '<just now>' : text));
}

module.exports = { normalise };
if (require.main === module) {
  const file = process.argv[2], { ranAt, ...trace } = JSON.parse(fs.readFileSync(file, 'utf8'));
  trace.log.B_dates = normalise(trace.log.B_dates, ranAt ? new Date(ranAt) : fs.statSync(file).mtime);
  console.log(JSON.stringify(trace, null, 1));
}
