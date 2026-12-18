import { stretchChannels } from './time-stretch.js';

self.onmessage = ({ data: { channels, rate, ratio } }) => {
  try {
    const result = stretchChannels(channels, rate, ratio);
    self.postMessage({ channels: result }, result.map(({ buffer }) => buffer));
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
