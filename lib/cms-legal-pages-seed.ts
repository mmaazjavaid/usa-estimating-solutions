import type { CmsPageSection } from '@/lib/cms-sections/types';
import { DEFAULT_CONTACT } from '@/lib/cms-defaults';
import { PRIVACY_POLICY_PATH, TERMS_AND_CONDITIONS_PATH } from '@/lib/legal-paths';

/**
 * Privacy Policy and Terms & Conditions are ordinary dynamic CMS pages: bootstrap inserts them once
 * with the default copy below, and from then on they are owned by the admin (Admin → Pages). The
 * seed never overwrites an existing page, so edits made in the admin are kept.
 */
export type LegalPageSeedDef = {
  path: string;
  slug: string;
  name: string;
  metaTitle: string;
  metaDescription: string;
  sections: CmsPageSection[];
};


const EMAIL = DEFAULT_CONTACT.emails[0];
const PHONE = DEFAULT_CONTACT.phones[0];
/** Business address shown in the legal pages (differs from the footer/contact address in Contact Data). */
export const LEGAL_ADDRESS = '30 N Gould St Ste R, Sheridan, WY';
/** Address the legal pages were first seeded with; replaced in live pages by `LEGAL_CONTENT_VERSION` 1. */
export const LEGACY_LEGAL_ADDRESS = 'Brooklyn, NY 11222, USA';
/**
 * Bump with a matching step in `migrateLegalPagesContent` when seeded legal copy must change in place.
 * v1: address change. v2: SMS messaging sections (+ "Last updated" date).
 */
export const LEGAL_CONTENT_VERSION = 2;
/** "Last updated" date the pages were first seeded with; replaced in live pages by v2. */
export const LEGACY_LAST_UPDATED = 'December 15, 2026';
export const LAST_UPDATED = 'December 17, 2026';

/** Headline is plain text: the hero alternates gradient colour on every second word. */
function heroSection(key: string, current: string, headlineHtml: string, intro: string): CmsPageSection {
  return {
    key,
    type: 'site_service_marketing_hero',
    order: 0,
    data: {
      breadcrumbParentHref: '/',
      breadcrumbParentLabel: 'Home',
      breadcrumbCurrent: current,
      headlineHtml,
      intro,
      layout: 'marketing_split',
      rightVisual: 'none',
    },
  };
}

function bodySection(key: string, html: string): CmsPageSection {
  return {
    key,
    type: 'site_rich_content',
    order: 1,
    data: { content: html, width: 'narrow' },
  };
}

const contactBlock = `<p><strong>USA Estimating Solutions</strong><br>${LEGAL_ADDRESS}<br>Email: <a href="mailto:${EMAIL}">${EMAIL}</a><br>Phone: ${PHONE}</p>`;

/** Carve-out wording required verbatim by the SMS provider (10DLC review) in both legal pages. */
export const SMS_CARVE_OUT =
  'No mobile information will be shared with third parties/affiliates for marketing/promotional purposes. All other categories exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties.';

const SMS_USES =
  'project updates, estimates, proposals, payment reminders, appointments, and occasional promotional offers';

/** `heading` is the full section title, e.g. "12. SMS / Text Messaging" (numbering is page-specific). */
function privacySmsSectionHtml(heading: string): string {
  return `<h2>${heading}</h2>
<p>By providing a telephone number and submitting our contact form, you consent to receive text messages from USA Estimating Solutions about ${SMS_USES}. Message frequency may vary. Message and data rates may apply.</p>
<ul>
<li><strong>Consent is optional.</strong> The phone number field is optional. You do not need to agree to receive text messages to request a quote or use our services.</li>
<li><strong>We do not share mobile information.</strong> ${SMS_CARVE_OUT}</li>
<li><strong>Opting out.</strong> Reply <strong>STOP</strong> to any message to stop receiving texts. Reply <strong>HELP</strong> for assistance, or contact us using the details below. We keep a record of your consent and of any opt-out request.</li>
</ul>
<p>For full messaging terms, see the "SMS Messaging Terms" section of our <a href="${TERMS_AND_CONDITIONS_PATH}">Terms &amp; Conditions</a>.</p>`;
}

function termsSmsSectionHtml(heading: string): string {
  return `<h2>${heading}</h2>
<p>These terms apply to text messages sent by USA Estimating Solutions to people who provide a telephone number and submit our contact form.</p>
<ul>
<li><strong>Program description:</strong> USA Estimating Solutions sends text messages about ${SMS_USES}.</li>
<li><strong>Consent is optional:</strong> the phone number field is optional, and agreeing to receive text messages is not a condition of requesting a quote or purchasing any service.</li>
<li><strong>Message frequency:</strong> message frequency varies based on your project and requests.</li>
<li><strong>Costs:</strong> message and data rates may apply, according to your mobile carrier plan.</li>
<li><strong>Opt out:</strong> reply <strong>STOP</strong> to any message to unsubscribe. You will receive one final message confirming that you have been unsubscribed, and no further messages will be sent unless you opt in again.</li>
<li><strong>Help:</strong> reply <strong>HELP</strong> to any message for assistance, or contact us at <a href="mailto:${EMAIL}">${EMAIL}</a> or ${PHONE}.</li>
<li><strong>Carriers:</strong> mobile carriers are not liable for delayed or undelivered messages.</li>
<li><strong>Privacy:</strong> we handle your mobile number as described in our <a href="${PRIVACY_POLICY_PATH}">Privacy Policy</a>. ${SMS_CARVE_OUT}</li>
</ul>`;
}

/**
 * Where each page's SMS section sits: right before "Contact Us", which moves down one number.
 * `migrateLegalPagesContent` uses the same anchors to add the section to pages that already exist.
 */
export const LEGAL_SMS_SECTIONS: Record<
  string,
  { numberedHeading: string; html: (heading: string) => string; contactBefore: string; contactAfter: string }
> = {
  'privacy-policy': {
    numberedHeading: '12. SMS / Text Messaging',
    html: privacySmsSectionHtml,
    contactBefore: '<h2>12. Contact Us</h2>',
    contactAfter: '<h2>13. Contact Us</h2>',
  },
  'terms-and-conditions': {
    numberedHeading: '16. SMS Messaging Terms',
    html: termsSmsSectionHtml,
    contactBefore: '<h2>16. Contact Us</h2>',
    contactAfter: '<h2>17. Contact Us</h2>',
  },
};

/** SMS section followed by the renumbered "Contact Us" heading it is inserted in front of. */
export function smsBlock(slug: string): string {
  const def = LEGAL_SMS_SECTIONS[slug];
  return `${def.html(def.numberedHeading)}\n\n${def.contactAfter}`;
}

const PRIVACY_POLICY_HTML = `
<p><em>Last updated: ${LAST_UPDATED}</em></p>
<p>USA Estimating Solutions ("we", "us" or "our") provides construction cost estimating, quantity takeoff, CPM scheduling, 3D visualization and related pre-construction services. This Privacy Policy explains what information we collect when you visit our website or use our services, how we use it, and the choices you have.</p>
<p>By using our website or submitting a request for a quote, you agree to the practices described in this policy.</p>

<h2>1. Information We Collect</h2>
<h3>Information you give us</h3>
<ul>
<li><strong>Contact details</strong> such as your name, email address, phone number and company name.</li>
<li><strong>Project information</strong> such as the project type, scope description, location, bid dates and any notes you send us.</li>
<li><strong>Project files</strong> such as drawings, plans, specifications and addenda that you upload or email to us so we can prepare an estimate.</li>
<li><strong>Billing information</strong> needed to invoice you for services. Card payments are handled by our payment processors; we do not store full card numbers.</li>
<li><strong>Communications</strong> you exchange with our team by email, phone or chat.</li>
</ul>
<h3>Information collected automatically</h3>
<ul>
<li><strong>Usage data</strong> such as pages viewed, referring pages, time on site, browser type, device type and approximate location derived from your IP address.</li>
<li><strong>Cookies and similar technologies</strong> used to keep the site working, remember preferences and measure traffic in aggregate. See "Cookies and Analytics" below.</li>
</ul>

<h2>2. How We Use Your Information</h2>
<ul>
<li>To respond to quote requests and questions, and to prepare and deliver estimates, takeoffs and other deliverables.</li>
<li>To communicate with you about your project, including clarifications, revisions and delivery timelines.</li>
<li>To send invoices, process payments and keep business records.</li>
<li>To operate, maintain, secure and improve our website and services.</li>
<li>To send occasional service updates or offers if you have agreed to receive them. You can opt out at any time.</li>
<li>To comply with legal obligations and to enforce our <a href="${TERMS_AND_CONDITIONS_PATH}">Terms &amp; Conditions</a>.</li>
</ul>

<h2>3. Your Project Documents Are Confidential</h2>
<p>We treat drawings, specifications, pricing and other project documents you share as confidential. They are used only to provide the services you request and are accessed only by team members and contractors who need them for that work and who are bound by confidentiality obligations. We do not sell, publish or share your project documents with other contractors, suppliers or competitors.</p>

<h2>4. How We Share Information</h2>
<p>We do not sell or rent your personal information. We share it only in these cases:</p>
<ul>
<li><strong>Service providers</strong> who help us run our business, such as website hosting, email delivery, file storage, analytics and payment processing. They may use the information only to perform services for us.</li>
<li><strong>Legal requirements</strong> when we believe disclosure is required by law, subpoena or other legal process, or is necessary to protect our rights, our clients or the public.</li>
<li><strong>Business transfers</strong> if we are involved in a merger, acquisition or sale of assets, in which case your information may be transferred as part of that transaction.</li>
<li><strong>With your consent</strong> for any other purpose you approve.</li>
</ul>

<h2>5. Cookies and Analytics</h2>
<p>We use essential cookies to make the website work and privacy-friendly analytics to understand how visitors use the site in aggregate. You can control or delete cookies through your browser settings. Blocking some cookies may affect how parts of the site work.</p>

<h2>6. Data Retention</h2>
<p>We keep contact details and project files for as long as needed to provide our services, handle revisions and follow-up questions, and meet legal, tax and accounting requirements. When information is no longer needed, we delete it or make it anonymous. You may ask us to delete your project files sooner, subject to any legal obligation to keep records.</p>

<h2>7. Data Security</h2>
<p>We use reasonable administrative, technical and physical safeguards to protect your information, including encrypted connections (HTTPS) and restricted access to project files. No method of transmission or storage is completely secure, so we cannot guarantee absolute security.</p>

<h2>8. Your Rights and Choices</h2>
<p>Depending on where you live, including under U.S. state privacy laws such as the California Consumer Privacy Act (CCPA), you may have the right to:</p>
<ul>
<li>Request access to the personal information we hold about you.</li>
<li>Ask us to correct inaccurate information.</li>
<li>Ask us to delete your personal information.</li>
<li>Opt out of marketing emails by using the unsubscribe link or contacting us.</li>
</ul>
<p>To make a request, contact us using the details below. We will verify your request and respond within the time required by applicable law. We will not discriminate against you for exercising these rights.</p>

<h2>9. Third-Party Links</h2>
<p>Our website may link to other websites, such as our social media pages. We are not responsible for the privacy practices of those sites and encourage you to read their privacy policies.</p>

<h2>10. Children's Privacy</h2>
<p>Our website and services are intended for businesses and adults. We do not knowingly collect personal information from children under 13. If you believe a child has provided us with information, please contact us and we will delete it.</p>

<h2>11. Changes to This Policy</h2>
<p>We may update this Privacy Policy from time to time. When we do, we will change the "Last updated" date at the top of this page. Significant changes will be highlighted on our website.</p>

${smsBlock('privacy-policy')}
<p>If you have questions about this Privacy Policy or how we handle your information, please contact us:</p>
${contactBlock}
`.trim();

const TERMS_HTML = `
<p><em>Last updated: ${LAST_UPDATED}</em></p>
<p>These Terms &amp; Conditions ("Terms") govern your use of the USA Estimating Solutions website and the construction estimating, quantity takeoff, CPM scheduling, 3D visualization and related services we provide (the "Services"). By using our website, requesting a quote or placing an order, you agree to these Terms. If you do not agree, please do not use the website or Services.</p>

<h2>1. Our Services</h2>
<p>We prepare cost estimates, material and labor takeoffs, schedules and related pre-construction documents based on the drawings, specifications and information you provide. The scope, deliverables, price and turnaround time for each project are confirmed in a quote or proposal before work begins.</p>

<h2>2. Quotes and Orders</h2>
<ul>
<li>Quotes are based on the documents and scope available at the time of the request and are valid for the period stated in the quote.</li>
<li>An order is confirmed when you accept the quote and, where required, make the agreed payment.</li>
<li>Changes to scope, revised drawings, addenda or additional trades after an order is confirmed may affect price and delivery time. We will tell you before doing extra work.</li>
</ul>

<h2>3. Client Responsibilities</h2>
<ul>
<li>Provide complete, legible and current drawings, specifications and project information.</li>
<li>Tell us about addenda, bid dates, site conditions and any special requirements that affect the estimate.</li>
<li>Confirm that you have the right to share the documents you send us.</li>
<li>Review the deliverables and let us know promptly about any questions or corrections.</li>
</ul>

<h2>4. Pricing and Payment</h2>
<ul>
<li>Prices are shown in U.S. dollars and are set out in your quote or on our <a href="/pricing">pricing</a> page.</li>
<li>Unless otherwise agreed in writing, payment is due as stated in the quote or invoice. We may require full or partial payment before work begins or before deliverables are released.</li>
<li>Late payments may delay current and future projects.</li>
</ul>

<h2>5. Delivery and Revisions</h2>
<p>We aim to deliver within the turnaround time agreed for each project. Turnaround times are estimates and may change if documents are incomplete, the scope changes or we need clarifications from you. Reasonable revisions related to the original scope are included as stated in your quote; revisions caused by new drawings, addenda or scope changes may be billed separately.</p>

<h2>6. Cancellations and Refunds</h2>
<p>You may cancel an order by contacting us in writing. If work has not started, any payment made will be refunded. If work has started, we may charge for work completed up to the date of cancellation. Completed and delivered work is not refundable, but we will work with you in good faith to resolve any concern about the quality of a deliverable.</p>

<h2>7. Estimates Are Professional Opinions</h2>
<p>Our estimates and takeoffs are professional opinions of probable cost and quantity based on the information available to us. Actual costs depend on market conditions, labor rates, material prices, site conditions, contractor means and methods, and other factors outside our control. We do not guarantee that bids, proposals or final construction costs will match our estimates. You are responsible for reviewing our deliverables and for all bidding, pricing and construction decisions you make.</p>

<h2>8. Confidentiality</h2>
<p>We keep your drawings, specifications, pricing and other project information confidential and use them only to provide the Services, as described in our <a href="${PRIVACY_POLICY_PATH}">Privacy Policy</a>. You agree to keep confidential any non-public information about our pricing methods and internal processes that we share with you.</p>

<h2>9. Intellectual Property</h2>
<ul>
<li><strong>Your documents</strong> remain your property (or the property of their owners). You give us permission to use them only to perform the Services.</li>
<li><strong>Deliverables</strong>: once paid in full, you may use the estimates, takeoffs and other deliverables we prepare for your own business purposes on the project they were created for.</li>
<li><strong>Our website content</strong>, including text, graphics, logos, templates and sample works, belongs to USA Estimating Solutions and may not be copied, resold or redistributed without our written permission.</li>
</ul>

<h2>10. Acceptable Use of the Website</h2>
<p>You agree not to misuse the website, including by attempting to gain unauthorized access, interfering with its operation, uploading malicious files, scraping content in bulk or using it for any unlawful purpose.</p>

<h2>11. Limitation of Liability</h2>
<p>To the fullest extent permitted by law, USA Estimating Solutions will not be liable for any indirect, incidental, special, consequential or punitive damages, or for lost profits, lost bids or lost business opportunities, arising from the use of our website or Services. Our total liability for any claim relating to a project is limited to the amount you paid us for the Services on that project.</p>

<h2>12. Disclaimer of Warranties</h2>
<p>The website and its content are provided "as is" and "as available". Except as expressly stated in these Terms or in a written agreement with you, we make no warranties of any kind, whether express or implied, including warranties of merchantability, fitness for a particular purpose or non-infringement.</p>

<h2>13. Indemnification</h2>
<p>You agree to indemnify and hold USA Estimating Solutions harmless from claims arising from your misuse of the website or Services, your violation of these Terms, or documents you provide that you did not have the right to share.</p>

<h2>14. Governing Law</h2>
<p>These Terms are governed by the laws of the State of New York, without regard to its conflict of law rules. Any dispute will be resolved in the state or federal courts located in New York, and you consent to the jurisdiction of those courts.</p>

<h2>15. Changes to These Terms</h2>
<p>We may update these Terms from time to time. The updated version will be posted on this page with a new "Last updated" date. Terms in effect when you placed an order continue to apply to that order.</p>

${smsBlock('terms-and-conditions')}
<p>If you have questions about these Terms, please contact us:</p>
${contactBlock}
`.trim();

export const LEGAL_PAGE_SEEDS: LegalPageSeedDef[] = [
  {
    path: PRIVACY_POLICY_PATH,
    slug: 'privacy-policy',
    name: 'Privacy Policy',
    metaTitle: 'Privacy Policy | USA Estimating Solutions',
    metaDescription:
      'How USA Estimating Solutions collects, uses and protects your personal information and project documents.',
    sections: [
      heroSection(
        'privacy-hero',
        'Privacy Policy',
        'Our Privacy Policy',
        'How we collect, use and protect your information and the project documents you share with us.',
      ),
      bodySection('privacy-body', PRIVACY_POLICY_HTML),
    ],
  },
  {
    path: TERMS_AND_CONDITIONS_PATH,
    slug: 'terms-and-conditions',
    name: 'Terms & Conditions',
    metaTitle: 'Terms & Conditions | USA Estimating Solutions',
    metaDescription:
      'The terms that apply to using the USA Estimating Solutions website and our construction estimating services.',
    sections: [
      heroSection(
        'terms-hero',
        'Terms & Conditions',
        'Our Terms & Conditions',
        'The terms that apply when you use our website and our construction estimating services.',
      ),
      bodySection('terms-body', TERMS_HTML),
    ],
  },
];
