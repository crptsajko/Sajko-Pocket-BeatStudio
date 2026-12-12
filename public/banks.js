export const BANKS = ['A', 'B', 'C', 'D'];
export const BANK_SIZE = 16;
export const PAD_COUNT = BANKS.length * BANK_SIZE;
export const defaultPadSettings = () => ({ volume: 85, pitch: 0, pan: 0, start: 0, end: 1 });
export const bankOf = (pad) => Math.floor(pad / BANK_SIZE);
export const padSlots = (bank) => Array.from({ length: BANK_SIZE }, (_, index) => bank * BANK_SIZE + index);
export const padLabel = (pad) => BANKS[bankOf(pad)] + String(pad % BANK_SIZE + 1).padStart(2, '0');
