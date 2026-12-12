package ai.sajo.studio;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

final class PcmWav {
    private PcmWav() { }

    static byte[] encode(byte[] pcm, int rate, int channels) {
        int alignment = channels * 2;
        return ByteBuffer.allocate(44 + pcm.length).order(ByteOrder.LITTLE_ENDIAN)
                .put(new byte[]{'R','I','F','F'}).putInt(36 + pcm.length)
                .put(new byte[]{'W','A','V','E','f','m','t',' '}).putInt(16).putShort((short) 1).putShort((short) channels)
                .putInt(rate).putInt(rate * alignment).putShort((short) alignment).putShort((short) 16)
                .put(new byte[]{'d','a','t','a'}).putInt(pcm.length).put(pcm).array();
    }
}
