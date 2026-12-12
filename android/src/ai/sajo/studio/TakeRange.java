package ai.sajo.studio;

final class TakeRange {
    final int startSeconds;
    final int durationMs;

    private TakeRange(int startSeconds, int durationMs) {
        this.startSeconds = startSeconds;
        this.durationMs = durationMs;
    }

    static TakeRange parse(String from, String to) {
        try {
            double start = Double.parseDouble(from.trim());
            double end = Double.parseDouble(to.trim().replace(',', '.'));
            if (!Double.isFinite(start) || !Double.isFinite(end) || start < 0 ||
                    start != Math.floor(start) || end > 360000) return null;
            long duration = Math.round((end - start) * 1000);
            return duration >= 250 && duration <= 59000 ? new TakeRange((int) start, (int) duration) : null;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}
