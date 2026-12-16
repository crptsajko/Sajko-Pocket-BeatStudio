const worklets = new WeakMap();

export function prepareEffects(context) {
  if (!context.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.resolve(false);
  if (!worklets.has(context)) {
    const url = globalThis.SajoPortable?.crushWorkletUrl ?? new URL('crush-worklet.js', location.href).href;
    const promise = context.audioWorklet.addModule(url).then(
      () => { worklets.set(context, true); return true; },
      () => { worklets.set(context, false); return false; },
    );
    worklets.set(context, promise);
  }
  return Promise.resolve(worklets.get(context));
}

export const rateCrusherReady = (context) => worklets.get(context) === true;
