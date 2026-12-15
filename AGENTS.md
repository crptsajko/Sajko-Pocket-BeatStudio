<!-- coderabbit-ai-generated:v1 -->

# Delivery after app changes

After each application change, provide the user with a downloadable backup of the current source and available Git history, a standalone HTML build, and an Android APK. Save the changes to the authorized GitHub branch. Include the matching commit identifier.

Verify the builds and backup, and report any checks that could not be run. Compare the APK signing certificate with the preceding release when available; explain installation compatibility and tell the user to export their projects as `.sajo` before removing an existing installation when signatures differ. The backup does not include projects stored on a user device. Keep signing credentials private.