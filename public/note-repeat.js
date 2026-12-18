export const REPEAT_RATES = Object.freeze({ '1/4': 12, '1/8': 6, '1/8T': 4, '1/16': 3 });

export function createNoteRepeat(onHit) {
  const held = new Map();
  let pending = [];

  function flush(now) {
    while (pending.length && pending[0].at <= now) onHit(pending.shift());
  }

  function cancel(now, matches) {
    flush(now);
    pending = pending.filter((hit) => {
      if (!matches(hit)) return true;
      hit.voice?.release();
      return false;
    });
  }

  return {
    press: (token, pad) => held.set(token, pad),
    active: () => held.size > 0,
    release(token, now) {
      const pad = held.get(token);
      if (!held.delete(token) || [...held.values()].includes(pad)) return;
      cancel(now, (hit) => hit.pad === pad);
    },
    stopPad(pad, now) {
      for (const [token, value] of held) if (value === pad) held.delete(token);
      cancel(now, (hit) => hit.pad === pad);
    },
    stopOthers(pad, now) {
      for (const [token, value] of held) if (value !== pad) held.delete(token);
      cancel(now, (hit) => hit.pad !== pad);
    },
    cancelPending: (now) => cancel(now, () => true),
    clear(now) {
      held.clear();
      cancel(now, () => true);
    },
    schedule(at, tick, interval, pattern, play, bar = 0) {
      if (tick % interval !== 0) return;
      for (const pad of new Set(held.values())) pending.push({ pad, tick, at, pattern, bar, voice: play(pad) });
    },
    flush,
  };
}
