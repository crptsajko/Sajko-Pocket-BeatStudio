package ai.sajo.studio;

import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaDataSource;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.os.SystemClock;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;

final class AudioDecode {
    private AudioDecode() { }

    static byte[] wav(byte[] input) throws IOException {
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        try {
            extractor.setDataSource(new MediaDataSource() {
                @Override public int readAt(long position, byte[] target, int offset, int size) {
                    if (position < 0 || position >= input.length) return -1;
                    int count = Math.min(size, input.length - (int) position);
                    System.arraycopy(input, (int) position, target, offset, count);
                    return count;
                }
                @Override public long getSize() { return input.length; }
                @Override public void close() { }
            });
            MediaFormat format = null;
            String mime = null;
            for (int track = 0; track < extractor.getTrackCount(); track++) {
                MediaFormat candidate = extractor.getTrackFormat(track);
                String type = candidate.getString(MediaFormat.KEY_MIME);
                if (type != null && type.startsWith("audio/")) {
                    format = candidate;
                    mime = type;
                    extractor.selectTrack(track);
                    break;
                }
            }
            if (format == null) throw new IOException("No audio track was found.");
            if (format.containsKey(MediaFormat.KEY_DURATION) && format.getLong(MediaFormat.KEY_DURATION) > 60_000_000L) {
                throw new IOException("Choose a sample up to 60 seconds long.");
            }

            format.setInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();
            int channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            int rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            checkFormat(rate, channels);
            ByteArrayOutputStream pcm = new ByteArrayOutputStream(64 * 1024);
            MediaCodec.BufferInfo metadata = new MediaCodec.BufferInfo();
            boolean inputEnded = false;
            long deadline = SystemClock.elapsedRealtime() + 10_000;
            byte[] copy = new byte[8192];
            while (SystemClock.elapsedRealtime() < deadline) {
                if (!inputEnded) {
                    int index = codec.dequeueInputBuffer(3_000);
                    if (index >= 0) {
                        ByteBuffer buffer = codec.getInputBuffer(index);
                        if (buffer == null) throw new IOException("No audio data.");
                        buffer.clear();
                        int count = extractor.readSampleData(buffer, 0);
                        inputEnded = count < 0;
                        codec.queueInputBuffer(index, 0, Math.max(0, count),
                                inputEnded ? 0 : extractor.getSampleTime(), inputEnded ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                        if (!inputEnded) extractor.advance();
                    }
                }
                int index = codec.dequeueOutputBuffer(metadata, 3_000);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat output = codec.getOutputFormat();
                    channels = output.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    rate = output.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    if (output.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
                            output.getInteger(MediaFormat.KEY_PCM_ENCODING) != AudioFormat.ENCODING_PCM_16BIT) {
                        throw new IOException("Android could not convert this audio format.");
                    }
                    checkFormat(rate, channels);
                } else if (index >= 0) {
                    try {
                        if (metadata.size > 0 && (metadata.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                            if (pcm.size() + metadata.size > rate * channels * 2L * 60) throw new IOException("Choose a sample up to 60 seconds long.");
                            ByteBuffer output = codec.getOutputBuffer(index);
                            if (output == null) throw new IOException("No decoded audio.");
                            output.position(metadata.offset);
                            output.limit(metadata.offset + metadata.size);
                            while (output.hasRemaining()) {
                                int count = Math.min(copy.length, output.remaining());
                                output.get(copy, 0, count);
                                pcm.write(copy, 0, count);
                            }
                        }
                        if ((metadata.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            if (pcm.size() == 0) throw new IOException("This audio file is empty.");
                            return PcmWav.encode(pcm.toByteArray(), rate, channels);
                        }
                    } finally { codec.releaseOutputBuffer(index, false); }
                }
            }
            throw new IOException("Android audio decoding timed out.");
        } catch (RuntimeException failure) {
            throw new IOException("Android could not convert this audio format.", failure);
        } finally {
            if (codec != null) {
                try { codec.release(); } catch (RuntimeException ignored) { }
            }
            extractor.release();
        }
    }

    private static void checkFormat(int rate, int channels) throws IOException {
        if (rate < 8000 || rate > 96000 || channels < 1 || channels > 2) {
            throw new IOException("Choose a mono or stereo audio sample.");
        }
    }
}
