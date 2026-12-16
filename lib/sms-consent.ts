/**
 * SMS disclosure shown below the contact form, worded exactly as the SMS provider (10DLC review)
 * requires. Consent is given by providing a phone number and submitting the form, so the phone
 * field is optional. The wording lives here so the form shows, and the submission email records,
 * the same text the visitor saw.
 */
export const SMS_BRAND_NAME = "USA Estimating Solutions"

/** Text before the "Privacy Policy & Terms" links. */
export const SMS_DISCLOSURE_BEFORE_LINKS = `By providing a telephone number and submitting this form you are consenting to be contacted by SMS text message from ${SMS_BRAND_NAME}. Type of messages will include notifications, reminders, etc. Message & data rates may apply. Message frequency may vary.`

/** Text after the "Privacy Policy & Terms" links. */
export const SMS_DISCLOSURE_AFTER_LINKS =
  "Reply Help for more information. You can reply STOP to opt-out of further messaging."

/** Full disclosure as plain text (for the submission record). */
export const SMS_DISCLOSURE_TEXT = `${SMS_DISCLOSURE_BEFORE_LINKS} Privacy Policy & Terms. ${SMS_DISCLOSURE_AFTER_LINKS}`
