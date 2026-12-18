<!-- coderabbit-ai-generated:v1 -->

# Delivery after app changes

After each application change, provide the user with a downloadable backup of the current source and available Git history, a standalone HTML build, and an Android APK. Save the changes to the authorized GitHub branch. Include the matching commit identifier.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:531040692d550517cd6e9f6b20f9deb81d18321377a326c37a0550d84013bce1 -->

Verify the builds and backup, and report any checks that could not be run. Compare the APK signing certificate with the preceding release when available; explain installation compatibility and tell the user to export their projects as `.spbm` before removing an existing installation when signatures differ. The backup does not include projects stored on a user device. Keep signing credentials private.

<!-- /coderabbit-ai-generated:v1 -->