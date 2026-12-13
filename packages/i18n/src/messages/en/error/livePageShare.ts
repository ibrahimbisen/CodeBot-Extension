import { defineMessages } from "../../../message";

export const messages = defineMessages("error.livePageShare", {
  "error.livePageShare.signedOut": "Sign in to Cloud Sync to share live pages.",
  "error.livePageShare.unauthorized": "The Cloud Sync sign-in is no longer valid. Sign in again to share live pages.",
  "error.livePageShare.unreachable": "CodeBot cannot reach the Cloud Sync server for sharing. Try again.",
  "error.livePageShare.unexpectedAnswer": "The Cloud Sync server sent an unexpected answer about sharing.",
  "error.livePageShare.refused": "The Cloud Sync server refused this sharing request.",
  "error.livePageShare.notAllowed": "You may not share this live page. Ask its owner.",
  "error.livePageShare.editNotAllowed": "You may not let others edit this live page, because you can only view it.",
  "error.livePageShare.pageMissing": "This live page is no longer on the Cloud Sync server.",
  "error.livePageShare.personMissing": "The Cloud Sync server cannot share with this person or group.",
  "error.livePageShare.alreadyShared": "This person or group already has access to the live page.",
  "error.livePageShare.shareMissing": "This access to the live page no longer exists.",
  "error.livePageShare.notChangeable": "You may not change this access to the live page.",
});
