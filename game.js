// The same comparison is used for online guesses and accepted spelling corrections.
export const clean = text => text.trim().normalize('NFC').replace(/\s+/gu, ' ');
const normalize = text => clean(text).toLocaleLowerCase('de-DE');

export function verdict(input, solution) {
  const guess = Array.from(normalize(input)), answer = Array.from(normalize(solution));
  if (guess.join('') === answer.join('')) return 'solved';
  if (answer.length < 5 || Math.abs(answer.length - guess.length) > 1) return 'miss';
  let i = 0;
  while (i < answer.length && guess[i] === answer[i]) i++;
  // Exactly one insertion, deletion, substitution or adjacent transposition.
  const tail = (a,b) => guess.slice(a).join('') === answer.slice(b).join('');
  const near = guess.length > answer.length ? tail(i+1,i)
    : guess.length < answer.length ? tail(i,i+1)
    : tail(i+1,i+1) || (guess[i] === answer[i+1] && guess[i+1] === answer[i] && tail(i+2,i+2));
  return near ? 'near' : 'miss';
}

export function changeRound(round, action, typed, uid) {
  if (round.status !== 'open' || uid !== round.to) throw Error('Dieses Rätsel ist bereits geschlossen oder für jemand anderen bestimmt.');
  let status = action;
  const guesses = [...round.guesses];
  if (action === 'guess') {
    const guess = clean(typed);
    if (!guess || guess.length > 80) throw Error('Gib einen Tipp mit 1 bis 80 Zeichen ein.');
    const result = verdict(guess, round.answer);
    if (result === 'near') return { near:true };
    if (guesses.length >= 2000) throw Error('Die Historie ist voll. Du kannst noch auflösen oder abbrechen.');
    guesses.push(guess);
    status = result === 'solved' ? 'solved' : 'open';
  } else if (!['revealed','cancelled'].includes(action)) throw Error('Ungültige Aktion.');
  return { status, guesses };
}

export function slotChange(open, id, add) {
  if (add && open.length >= 5) throw Error('Ihr habt bereits fünf offene Rätsel. Schließt zuerst eines ab.');
  if (add === open.includes(id)) throw Error('Der Spielstand hat sich geändert. Bitte aktualisieren.');
  return add ? [...open,id] : open.filter(value => value !== id);
}
export function summary(rounds, uid) {
  const mine = rounds.filter(r => r.to === uid);
  const completed = mine.filter(r => ['solved','revealed'].includes(r.status));
  return {
    solved: completed.filter(r=>r.status==='solved').length,
    completed: completed.length,
    guesses: completed.reduce((n,r)=>n+r.guesses.length,0)
  };
}
