package ai.sajo.studio;

public final class ProjectFileSupportTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }
    public static void main(String[] args) {
        check(ProjectFileSupport.isPickerType(new String[]{".spbm"}), "new extension");
        check(ProjectFileSupport.isPickerType(new String[]{".SPBM, .sajo, application/octet-stream"}), "comma separated accepts");
        check(ProjectFileSupport.isPickerType(new String[]{".sajo"}), "legacy extension");
        check(ProjectFileSupport.isPickerType(new String[]{"application/octet-stream"}), "legacy binary MIME");
        check(!ProjectFileSupport.isPickerType(new String[]{"audio/*"}), "audio picker stays audio");
        check(ProjectFileSupport.isFilename("beat.spbm"), "new filename");
        check(ProjectFileSupport.isFilename("OLD.SAJO"), "legacy filename");
        check(!ProjectFileSupport.isFilename("beat.spbm.wav"), "reject unrelated file");
        byte[] header = {'S', 'A', 'J', 'O', 1, 0, 0, 0, 0, 0, 0, 0};
        for (int version = 1; version <= 5; version++) {
            header[4] = (byte) version;
            check(ProjectFileSupport.matches(header), "supported version " + version);
        }
        header[4] = 6;
        check(!ProjectFileSupport.matches(header), "unsupported version");
        header[4] = 5; header[5] = 1;
        check(!ProjectFileSupport.matches(header), "reserved header bytes");
        header[5] = 0; header[0] = 'X';
        check(!ProjectFileSupport.matches(header), "invalid magic");
        check(!ProjectFileSupport.matches(new byte[11]), "truncated header");
        System.out.println("Project picker, filenames and binary versions: passed");
    }
}
