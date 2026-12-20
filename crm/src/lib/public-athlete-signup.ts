import { tokenHash } from "@/lib/client-access";
export const publicSignupVerifiedAction = "athlete.public_signup.email_verified";
export const publicSignupPrefix = (organizationId: string) => "public-signup:v1:" + organizationId + ":";
export const publicSignupKey = (organizationId: string, email: string) => publicSignupPrefix(organizationId) + email;
export const publicSignupDigest = (organizationId: string, token: string) => tokenHash(publicSignupPrefix(organizationId) + token);
export function publicSignupLink(origin: string, token: string) {
  const url = new URL("/client/verify-signup", origin);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}
