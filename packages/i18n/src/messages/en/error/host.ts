import { defineMessages } from "../../../message";

export const messages = defineMessages("error.host", {
  "error.host.iceServersMissing": "Remote Signal has not supplied ICE servers.",
  "error.host.keyRotationUnavailable": "This server cannot change its key without the account service.",
  "error.host.keyRotationRefused":
    "The account service did not accept the new server key. The current key stays in use.",
  "error.host.webRtcNotConfigured": "The WebRTC host service is not configured.",
  "error.host.runtimeNotInstalled": "The remote desktop runtime is not installed.",
  "error.host.setupUnavailable": "Permission setup is not available.",
  "error.host.accountChangedDuringUpdate": "The signed-in account changed while this server was being updated.",
  "error.host.nameBeforePublish": "Name this CodeBot before publishing it.",
  "error.host.memberNotFound": "The remote member does not exist.",
  "error.host.publishBeforeInvite": "Make this CodeBot public before creating an invite.",
  "error.host.teamAccessUnavailable": "Your team access is unavailable.",
  "error.host.ownerIdentityUnavailable": "The host owner identity is unavailable.",
  "error.host.reserveAddressFailed": "Could not reserve the public address.",
  "error.host.publishFailed": "This CodeBot could not be published.",
  "error.host.mobileConnectPublishFailed": "This CodeBot could not be published for Mobile Connect.",
  "error.host.mobileConnectHostChanged": "The Mobile Connect host changed. Try again.",
  "error.host.mobileConnectHostMismatch": "Your account has a different key for this server. Try again.",
  "error.host.noServer": "This computer has no server to change.",
  "error.host.identityLocalOnly": "The server name and logo can only be changed on the computer that runs it.",
  "error.host.timezoneInvalid": "This timezone is not known.",
  "error.host.signalHomeUnknown": "This Signal server is not available.",
  "error.host.turnLimitInvalid": "This thread limit is not valid.",
  "error.host.maintenanceInterrupted":
    "Interrupted host maintenance. Verify the application and reset host state before retrying.",
  "error.host.updateFailed":
    "Host update failed during {phase}. Verify bundle ownership, signing, tenant status and free disk space before resetting state.",
  "error.host.tenantsNotIdle": "Tenants did not remain idle for five minutes within two hours.",
  "error.host.tenantShutdownTimeout": "Tenant shutdown timed out. No application replacement was started.",
  "error.host.tenantHealthMissing":
    "Tenant health reports are missing or unhealthy after restart. Inspect tenant sessions before another update.",
  "error.host.personalityInvalid": "This response style is not known.",
  "error.host.borrowNoOwnAccount":
    "Your agents on this computer need your own {provider} account. Sign in to it in Server settings > Sharing. The owner did not let your agents use their accounts.",
  "error.host.borrowUseOwnAccount":
    "This agent uses an account of the owner of this computer. Pick your own {provider} account for it in the agent settings.",
  "error.host.borrowOtherPersonAccount":
    "This {provider} account belongs to another person on this computer. Only their agents can use it.",
  "error.host.borrowAccountNotYours": "This account is not yours, so you cannot remove it.",
  "error.host.borrowInvalid": "This sharing setting is not valid.",
  "error.host.borrowUnsupported": "This server cannot share its computer yet. Update the server.",
  "error.host.borrowAdminUsesProviders": "Owners and admins add accounts in Server settings > Providers.",
  "error.host.borrowMemberFullAccess": "Members cannot give an agent full access to this computer.",
  "error.host.borrowLoadNotShared": "The owner does not share this computer with you now, so you cannot see its load.",
});
