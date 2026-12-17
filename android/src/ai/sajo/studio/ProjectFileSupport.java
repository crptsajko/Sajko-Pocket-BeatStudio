package ai.sajo.studio;

import java.util.Locale;

/** Shared checks for project picker types and native project saves. */
final class ProjectFileSupport {
    private ProjectFileSupport() {}

    static boolean isPickerType(String[] types) {
        if (types == null) return false;
        for (String type : types) {
            if (type == null) continue;
            for (String item : type.split(",")) {
                String token = item.trim().toLowerCase(Locale.ROOT);
                if (token.equals(".spbm") || token.equals(".sajo") || token.equals("application/octet-stream")) return true;
            }
        }
        return false;
    }

    static boolean isFilename(String filename) {
        if (filename == null) return false;
        String name = filename.toLowerCase(Locale.ROOT);
        return name.endsWith(".spbm") || name.endsWith(".sajo");
    }

    static boolean matches(byte[] bytes) {
        return bytes != null && bytes.length >= 12 &&
                bytes[0] == 'S' && bytes[1] == 'A' && bytes[2] == 'J' && bytes[3] == 'O' &&
                bytes[4] >= 1 && bytes[4] <= 5 && bytes[5] == 0 && bytes[6] == 0 && bytes[7] == 0;
    }
}
