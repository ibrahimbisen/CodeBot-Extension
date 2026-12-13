import { defineMessages } from "../../message";

export const messages = defineMessages("cloudSync", {
  "cloudSync.title": "Cloud Sync",
  "cloudSync.description": "Sign in to your Cloud Sync server to use your files in CodeBot.",
  "cloudSync.loadFailed": "CodeBot could not read the Cloud Sync status.",
  "cloudSync.actionFailed": "The Cloud Sync action failed.",
  "cloudSync.address.title": "Server address",
  "cloudSync.address.description": "The address of your Cloud Sync (Nextcloud) server.",
  "cloudSync.address.placeholder": "https://cloud.example.com",
  "cloudSync.account.title": "Account",
  "cloudSync.account.description": "Your browser opens the sign-in page of the server.",
  "cloudSync.account.waiting": "Finish the sign-in in your browser.",
  "cloudSync.account.signedIn": "Signed in as {account}.",
  "cloudSync.account.expired": "The server refused the saved sign-in. Sign in again.",
  "cloudSync.signIn": "Sign in",
  "cloudSync.signOut": "Sign out",
  "cloudSync.cancel": "Cancel",
});
