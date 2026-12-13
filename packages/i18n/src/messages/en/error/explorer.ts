import { defineMessages } from "../../../message";

export const messages = defineMessages("error.explorer", {
  "error.explorer.outside": "This path is not in the folders of the project.",
  "error.explorer.notFound": "The file or folder does not exist.",
  "error.explorer.rootProtected": "A project folder cannot be renamed or deleted here.",
  "error.explorer.invalidName": "This name is not valid for a file or a folder.",
  "error.explorer.notFile": "This path is not a file.",
  "error.explorer.notDirectory": "This path is not a folder.",
  "error.explorer.exists": "A file or folder with the name {name} is in this folder already.",
  "error.explorer.unknownAgent": "The agent of this file tree does not exist.",
  "error.explorer.gitTimeout": "A Git command took too long and was stopped.",
  "error.explorer.gitCloudTimeout":
    "Git took too long in this cloud folder. Some files are only in the cloud, and Git must wait for them to download. Try again, or keep this folder downloaded on this computer.",
  "error.explorer.gitFailed": "Git reported an error: {detail}",
  "error.explorer.gitMissing": "Git is not installed on this computer.",
  "error.explorer.notRepository": "This folder is not a git repository.",
  "error.explorer.gitNoRemote": "This repository has no remote to push to.",
  "error.explorer.gitDetached": "Git is not on a branch. Create a branch first.",
  "error.explorer.gitDefaultBranch": "This is the default branch. Create a new branch first.",
  "error.explorer.gitNotGithub": "The remote is not on GitHub, so no pull request was made.",
  "error.explorer.ghNoAnswer": "GitHub CLI did not answer.",
  "error.explorer.gitActionRemote": "This server does not support commit and push from the app yet.",
  "error.explorer.serverUnsupported": "This server cannot show files. Update the server.",
  "error.explorer.clientUnsupported": "This CodeBot version cannot show the files of a server.",
  "error.explorer.remoteFailed": "The server could not finish this file action. Try again.",
  "error.explorer.checkpointMissing": "This checkpoint does not exist anymore.",
  "error.explorer.checkpointNoRepository": "Checkpoints need a Git repository in the project folder.",
});
