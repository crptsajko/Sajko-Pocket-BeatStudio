// Storage tracks the last committed sample identities, so writes must not overlap.
export function serializeSaves(save) {
  let tail = Promise.resolve();
  return () => {
    const next = tail.then(save, save);
    tail = next.catch(() => {});
    return next;
  };
}
