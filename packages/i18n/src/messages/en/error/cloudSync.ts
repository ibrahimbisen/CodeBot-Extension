import { defineMessages } from "../../../message";

export const messages = defineMessages("error.cloudSync", {
  "error.cloudSync.addressInvalid": "Enter a valid https address of the Cloud Sync server.",
  "error.cloudSync.unreachable": "CodeBot cannot reach the Cloud Sync server.",
  "error.cloudSync.unexpectedAnswer": "The Cloud Sync server sent an unexpected answer.",
  "error.cloudSync.signInExpired": "The Cloud Sync sign-in expired. Sign in again.",
  "error.cloudSync.signInRefused": "The Cloud Sync server refused the sign-in.",
  "error.cloudSync.fileUnreadable": "The Cloud Sync sign-in file is unreadable. Sign in again.",
  "error.cloudSync.revokeFailed":
    "You are signed out here, but the server did not remove the app password. Remove it in the security settings of the server.",
});
