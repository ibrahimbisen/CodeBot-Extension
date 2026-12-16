import { defineMessages } from "../../../message";

export const messages = defineMessages("error.auth", {
  "error.auth.serviceUnavailable":
    "CodeBot could not reach the account service. Check that the API is running, then try again.",
  "error.auth.sessionTimeout": "CodeBot did not answer in time. Check your internet connection, then try again.",
  "error.auth.networkBlocked":
    "A firewall or proxy on this network blocked CodeBot from reaching {host}. Ask your network administrator to allow {host}, then try again.",
  "error.auth.signInFirst": "Sign in to CodeBot first.",
  "error.auth.accountServiceNotConfigured": "Enter the address of your account service first.",
  "error.auth.accountServiceUrlInvalid": "The account service address must start with https:// and have no path.",
  "error.auth.accountServiceAddressInvalid": "Enter only the server address, for example account.yourdomain.com.",
  "error.auth.accountServiceNotFound": "CodeBot can't reach this server. Check the address, then try again.",
  "error.auth.accountServiceFixed":
    "The environment variable CODEBOT_AUTH_API_URL sets the account service. Remove it to change the address here.",
  "error.auth.signInFailed": "The sign-in did not finish. Try again.",
  "error.auth.signInCancelled": "The sign-in was cancelled or refused.",
  "error.auth.signInTimeout": "The sign-in took too long. Start it again.",
  "error.auth.signInBrowserFailed": "CodeBot could not open your browser for the sign-in.",
  "error.auth.signInUnavailable": "This CodeBot cannot open a browser for the sign-in.",
  "error.auth.signInRequired": "Sign in is required.",
  "error.auth.chatColorUnavailable": "The account service does not support chat colors yet. Try again later.",
  "error.auth.accountChangedDuringRegister": "The signed-in account changed while this server was being registered.",
  "error.auth.hostCredentialUnavailable": "The remote host credential is unavailable. Register the host again.",
  "error.auth.serviceError": "The account service returned an error.",
  "error.auth.serviceUnreachable":
    "CodeBot could not reach the account service. Check your connection, then try again.",
  "error.auth.serviceTimeout": "The account service did not answer in time. Try again.",
  "error.auth.serviceStatus": "The account service returned an error ({status}). Try again later.",
  "error.auth.deliveryTimeout":
    "CodeBot could not confirm delivery in time. The code may still arrive; check delivery before sending again.",
  "error.auth.companySignInFailed": "The company sign-in did not finish. Try again.",
  "error.auth.companySignInCancelled": "The company sign-in was cancelled.",
  "error.auth.companySignInTimeout": "The company sign-in took too long. Open the sign-in page again.",
  "error.auth.companySignInRefused": "The sign-in at your company was cancelled or refused.",
  "error.auth.companySignInDomainMismatch": "The company account has an email at a domain that is not in the setup.",
  "error.auth.companySignInAccountDisabled": "Your company turned off this account. Ask your administrator.",
  "error.auth.companySignInOff": "Company sign-in is off for this email.",
  "error.auth.companySignInEmailMissing": "Your company account did not give a verified email address.",
  "error.auth.companySignInUnavailable": "This CodeBot cannot open a browser for the company sign-in.",
  "error.auth.companySignInProviderRejected": "The provider did not accept the client ID or secret.",
  "error.auth.companySignInTokenInvalid": "The provider gave a sign-in that CodeBot cannot check.",
  "error.auth.companySignInProviderUnreachable": "The company sign-in provider did not answer.",
  "error.auth.companySignInDomainTaken": "One of these domains already signs in through another server.",
  "error.auth.companySignInNoServer": "Start this server before you set up company sign-in.",
});
