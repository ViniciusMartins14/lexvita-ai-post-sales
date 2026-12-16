/** Created by the backend from a phone already authenticated by the channel. Never model arguments. */
export interface CustomerContext {
  readonly customerId: string;
  readonly subjectDigest: string;
}
