// The transport bound is per text field. The rules impose no word or guess count.
export const MAX_TEXT = 500;
export const MAX_OPEN = 3;

export const clean = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const normalize = text => clean(text.replace(/\p{P}/gu, '')).toLocaleLowerCase('de-DE');

// At the first difference, only one edit is still available. Compare the rest
// once, also allowing a single adjacent transposition (including at the end).
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const sameTail = (x, y) => a.slice(x).join('') === b.slice(y).join('');
  if (a.length > b.length) return sameTail(i + 1, i);
  if (a.length < b.length) return sameTail(i, i + 1);
  return sameTail(i + 1, i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && sameTail(i + 2, i + 2));
}

export function verdict(input, solution) {
  const guess = normalize(input);
  const target = normalize(solution);
  if (!guess || !target) return 'miss';
  if (guess === target) return 'solved';
  if ((target.match(/\p{L}/gu) || []).length < 5) return 'miss';
  return oneEdit([...guess], [...target]) ? 'near' : 'miss';
}

// For Firestore the caller appends only the new entry to the guesses
// subcollection. Previous guesses are never needed to verify the current one.
export function changeRound(round, action, typed, uid, {missingAudio = false} = {}) {
  if (!uid || round.status !== 'open' || uid !== round.to) {
    throw Error('Dieses Rätsel ist bereits geschlossen oder für jemand anderen bestimmt.');
  }
  const guesses = [...(round.guesses ?? [])];
  if (action === 'guess') {
    if (typeof typed !== 'string' || !normalize(typed)) throw Error('Gib einen Tipp ein.');
    if (typed.length > MAX_TEXT) throw Error(`Dein Tipp darf höchstens ${MAX_TEXT} Zeichen haben.`);
    const result = verdict(typed, round.answer);
    guesses.push({text: typed, result});
    return {status: result === 'solved' ? 'solved' : 'open', guesses};
  }
  if (action === 'cancelled' && missingAudio !== true) {
    throw Error('Nur bei einer fehlenden Aufnahme kannst du die Runde abbrechen.');
  }
  if (action !== 'revealed' && action !== 'cancelled') throw Error('Ungültige Aktion.');
  return {status: action, guesses};
}

export function shareAttempt(status, lastAttempt) {
  if (status !== 'solved' && status !== 'revealed') return null;
  return lastAttempt ?? null;
}

// A and B have independent quotas. Even when closing, the sender of the
// original puzzle determines the list, regardless of who performs the write.
export function slotField(pair, senderUid) {
  if (senderUid && senderUid === pair.a) return 'openA';
  if (senderUid && senderUid === pair.b) return 'openB';
  throw Error('Dieses Rätsel gehört zu einer anderen Freundschaft.');
}

export function slotChange(ids, id, add) {
  if (add === ids.includes(id)) throw Error('Der Spielstand hat sich geändert. Bitte aktualisieren.');
  if (add && ids.length >= MAX_OPEN) {
    throw Error(`Pro Freund kannst du höchstens ${MAX_OPEN} offene Rätsel verschicken.`);
  }
  return add ? [...ids, id] : ids.filter(value => value !== id);
}

const guessCount = r => r.count ?? r.guesses?.length ?? 0;
export const wrongCount = r => r.wrong ?? r.guesses?.filter(g => g.result === 'miss').length ?? 0;

function tally(rounds) {
  const result = {
    total: rounds.length, started: 0, open: 0, solved: 0, lost: 0, cancelled: 0,
    completed: 0, rate: null, lostRate: null, guesses: 0, wrong: 0
  };
  for (const r of rounds) {
    if (r.status === 'cancelled') {
      result.cancelled++;
      continue;
    }
    const count = guessCount(r);
    result.guesses += count;
    result.wrong += wrongCount(r);
    if (r.status === 'open') {
      result.open++;
      // Private recordings do not affect shared stats. The first submitted
      // text, a win, or giving up counts as having tried the puzzle.
      if (count > 0) result.started++;
    } else if (r.status === 'solved' || r.status === 'revealed') {
      result.started++;
      result.completed++;
      if (r.status === 'solved') result.solved++;
      else result.lost++;
    }
  }
  if (result.completed) {
    result.rate = Math.round(100 * result.solved / result.completed);
    result.lostRate = 100 - result.rate;
  }
  return result;
}

// Pass the history of one friendship. "lost" in the sent column means the
// recipient gave up; it is never credited to the sender as a win.
export function summary(rounds, uid) {
  return {
    received: tally(rounds.filter(r => r.to === uid)),
    sent: tally(rounds.filter(r => r.from === uid))
  };
}
