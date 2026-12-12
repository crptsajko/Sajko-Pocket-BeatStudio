package ai.sajo.studio;

import java.io.ByteArrayOutputStream;

final class CaptureGate {
    private static final int SIGNAL = 48;
    private static final int PRE_ROLL_MS = 160;
    private final int frameBytes;
    private final int limit;
    private final byte[] previous;
    private final ByteArrayOutputStream pcm = new ByteArrayOutputStream(64 * 1024);
    private int next;
    private int buffered;
    private boolean started;

    CaptureGate(int rate, int channels, int seconds) {
        this(rate, channels, seconds * 1000, true);
    }

    CaptureGate(int rate, int channels, int durationMs, boolean preRoll) {
        frameBytes = 2 * channels;
        limit = Math.round(rate * durationMs / 1000f) * frameBytes;
        previous = new byte[preRoll ? rate * PRE_ROLL_MS / 1000 * frameBytes : 0];
    }

    boolean started() { return started; }
    boolean full() { return pcm.size() >= limit; }
    byte[] bytes() { return pcm.toByteArray(); }

    void append(byte[] block, int length) {
        length -= length % frameBytes;
        if (length == 0 || full()) return;
        int offset = 0;
        if (!started) {
            int hits = 0;
            int firstHit = 0;
            for (int i = 0; i < length; i += 2) {
                int signal = (short) ((block[i] & 255) | (block[i + 1] << 8));
                if (Math.abs(signal) >= SIGNAL) {
                    if (hits == 0) firstHit = i;
                    if (++hits >= 2) break;
                }
            }
            if (hits < 2) {
                if (previous.length > 0) remember(block, length);
                return;
            }
            started = true;
            if (previous.length > 0) {
                int first = (next + previous.length - buffered) % previous.length;
                int count = Math.min(buffered, previous.length - first);
                pcm.write(previous, first, count);
                if (buffered > count) pcm.write(previous, 0, buffered - count);
            } else offset = firstHit - firstHit % frameBytes;
        }
        pcm.write(block, offset, Math.min(length - offset, limit - pcm.size()));
    }

    private void remember(byte[] block, int length) {
        if (length >= previous.length) {
            System.arraycopy(block, length - previous.length, previous, 0, previous.length);
            next = 0;
            buffered = previous.length;
            return;
        }
        int count = Math.min(length, previous.length - next);
        System.arraycopy(block, 0, previous, next, count);
        if (length > count) System.arraycopy(block, count, previous, 0, length - count);
        next = (next + length) % previous.length;
        buffered = Math.min(previous.length, buffered + length);
    }
}
