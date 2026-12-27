import {MAX_TEXT, normalize} from './game.js';

// Only comparison data goes to the player before the round ends. These tags
// avoid putting the solution itself in an open, readable round document.
// They do not provide cheat-proof scoring on an untrusted client.
const encoder = new TextEncoder();
const hex = Array.from({length: 256}, (_, n) => n.toString(16).padStart(2, '0'));

async function tag(roundId, text, gap = null) {
  const data = encoder.encode(JSON.stringify(['reverse-audio-v3', roundId, gap, text]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, byte => hex[byte]).join('');
}

// The unmarked deletion detects a missing or extra character. A tag carrying
// the gap position can match a replacement only at the same position.
// Limit concurrent digest calls on phones, including for long sentences.
async function edits(roundId, text, mode) {
  const chars = [...text];
  const tags = [];
  for (let start = 0; start < chars.length; start += 24) {
    const batch = [];
    for (let i = start; i < Math.min(start + 24, chars.length); i++) {
      const prefix = chars.slice(0, i).join('');
      const suffix = chars.slice(i + 1).join('');
      const shorter = prefix + suffix;
      // At equal lengths two unmarked deletions would also allow moving a
      // character to a distant position, which is not a single edit.
      if (mode !== 'same') batch.push(tag(roundId, shorter));
      if (mode !== 'extra') batch.push(tag(roundId, shorter, i));
      if (mode === 'same' && i + 1 < chars.length && chars[i] !== chars[i + 1]) {
        const swapped = prefix + chars[i + 1] + chars[i] + chars.slice(i + 2).join('');
        batch.push(tag(roundId, swapped));
      }
    }
    tags.push(...await Promise.all(batch));
  }
  return tags;
}

function prepare(input) {
  if (typeof input !== 'string' || input.length > MAX_TEXT || !normalize(input)) {
    throw Error(`Bitte gib einen Text mit bis zu ${MAX_TEXT} Zeichen ein.`);
  }
  return normalize(input);
}

export async function makeProof(roundId, answer) {
  const target = prepare(answer);
  const exact = await tag(roundId, target);
  const near = (target.match(/\p{L}/gu) || []).length < 5
    ? []
    : await edits(roundId, target, 'create');
  return {exact, near};
}

export async function matchProof(roundId, typed, proof) {
  const input = prepare(typed);
  if (!proof || typeof proof.exact !== 'string' || !Array.isArray(proof.near)) {
    throw Error('Die Lösungsprüfung ist momentan nicht verfügbar.');
  }
  const exact = await tag(roundId, input);
  if (exact === proof.exact) return 'solved';
  if (!proof.near.length) return 'miss';

  // Two entries per code point of the answer, including repeated letters.
  const length = proof.near.length / 2;
  const difference = [...input].length - length;
  if (difference === -1) return proof.near.includes(exact) ? 'near' : 'miss';
  if (difference !== 0 && difference !== 1) return 'miss';
  const candidates = await edits(roundId, input, difference === 0 ? 'same' : 'extra');
  if (difference === 1) return candidates.includes(proof.exact) ? 'near' : 'miss';
  const allowed = new Set([proof.exact, ...proof.near]);
  return candidates.some(value => allowed.has(value)) ? 'near' : 'miss';
}
