/**
 * Copy for /privacy and /terms (N9, issue #273). Every statement describes what the code does today.
 * Dimath checked each one against the code (apps/api, docker, scripts) on 2026-12-22, in the review
 * of PR #302, and the text was corrected to match. The code is the source of truth: where
 * AGENTS/DATA_LIFECYCLE.md or another doc disagrees with it, fix the doc, not this text. Do not add
 * a promise here that the code does not keep: change the code first, then this text, and move
 * `updatedOn`.
 */

export interface LegalSection {
  /** Anchor for the in-page contents list: a public URL fragment, so keep it once shipped. */
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly items?: readonly string[];
}

export interface LegalDocument {
  readonly eyebrow: string;
  readonly title: string;
  readonly summary: string;
  /** ISO date (UTC) of the last change to the text. */
  readonly updatedOn: string;
  readonly sections: readonly LegalSection[];
}

/** Shown on both pages until a legal review exists. */
export const DRAFT_NOTICE =
  'Student project draft. Séréndeva is a university industry project, and this text has not had a legal review.';

/** The words of the page itself, around the document. */
export const LEGAL_PAGE_COPY = {
  updated: 'Last updated',
  contents: 'On this page',
  draftBadge: 'DRAFT',
} as const;

export const LEGAL_LINKS = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const;

export const PRIVACY_NOTICE: LegalDocument = {
  eyebrow: 'PRIVACY',
  title: 'Privacy notice',
  summary:
    'What Séréndeva collects, where it is kept, how long, and how to export or delete it. Vendors and other users never see your body data or your wardrobe, and we never sell it.',
  updatedOn: '2026-12-23',
  sections: [
    {
      id: 'what-we-collect',
      heading: 'What we collect',
      paragraphs: ['Only what the app and the vendor portal need to work:'],
      items: [
        'Your account: email address, first and last name, an optional skin tone, your style preferences, when you last signed in, and when you gave body-data consent. Your password is stored only as a one-way hash. If you sign in with Google, we keep the link to that Google account.',
        'Body data, only after you agree to it: the measurements you type in or that a scan produces, the avatar made from your photos or measurements, and the try-on pictures of that avatar.',
        'Your wardrobe: garment photos and their details, outfits, what you wore and when, planned outfits, and calendar events you add or import from Google Calendar. If you connect Google Calendar, we keep an encrypted access key that lets us read your events until you disconnect.',
        'A push notification token for each phone, if you allow notifications.',
        'Account security events: we record when a verification email or password-reset email is sent and when its link is used, and when your password is changed in the app. Each of these emails, whether at sign-up, on a resend or for a forgotten password, and each password change also records the IP address and the browser or app the request came from, to spot misuse of your account.',
        'For vendors: company name, contact email and catalog items. A vendor API key is stored only as a one-way hash and shown once, when it is created.',
      ],
    },
    {
      id: 'body-photos',
      heading: 'Body photos are kept only for the scan',
      paragraphs: [
        'A body scan uses one or two photos: one from the front, and one from the side if you add it. They are stored in a temporary folder for that one scan. The scanning service is built to delete them as soon as it has read them, our server deletes the scan’s folder when the scan ends, whatever the outcome, and anything left over is removed within two days.',
        'No account record keeps a body photo. The record of the scan task keeps the photo’s file name, not the photo, for up to 30 days, after the photo itself has been deleted.',
        'What stays is the result: the numbers and your avatar. You can delete the measurements at any time.',
      ],
    },
    {
      id: 'where-data-is-kept',
      heading: 'Where your data is kept',
      paragraphs: [
        'Account and wardrobe records are kept in the project database. Photos and 3D files are kept in Cloudflare R2 file storage, private to you; the app opens them through links that stop working after one hour.',
        'Before a garment photo is stored, it is re-encoded, which removes the location and other details a camera adds to a photo.',
      ],
    },
    {
      id: 'who-can-see-it',
      heading: 'Who can see it',
      paragraphs: [
        'You, and the small project team that runs Séréndeva, when they need to fix a problem. No other user and no vendor can see your measurements, photos, wardrobe or identity. We do not sell your data, show advertising, or use advertising or analytics cookies.',
        'These services help run the app, and each receives only what its job needs:',
      ],
      items: [
        'Cloudflare R2 stores photos and files.',
        'Resend sends account emails, such as email verification and password reset, to your address.',
        'Google, if you choose to sign in with Google or connect Google Calendar.',
        'Expo delivers push notifications to your phone through Apple’s or Google’s push service. A notification holds only a fixed message, such as “Your avatar is ready”, and an internal item number.',
        'MET Norway provides weather for outfit suggestions. It receives an event location rounded to about one kilometre, nothing about you.',
        'Sentry receives reports of errors in the app’s server and in the web portal. Before a report is sent we remove request contents, cookies, IP addresses, emails, passwords, tokens and measurement fields. A report can still include an internal account ID, the address of the request that failed, and your browser or app type.',
        'Redis hosting (planned: Upstash) holds background tasks, which can include your measurements and skin tone, for up to 7 days.',
        'The server host (not chosen yet) runs the app, the database and the scanning service.',
      ],
    },
    {
      id: 'how-long',
      heading: 'How long we keep it',
      paragraphs: [],
      items: [
        'Body photos: deleted when the scan ends; anything a failure leaves behind is removed within two days.',
        'Measurements, avatar, garments, outfits and calendar events: until you delete them or your account.',
        'Account security events: until your account is erased.',
        'A data export file: you can get a download link for it for 7 days. The file itself is not deleted automatically yet; it is deleted when your account is erased. Records of background tasks: 30 days.',
        'Sign-in tokens: removed 7 days after they expire.',
        'A suspended account: kept as it is while suspended; if the suspension is not lifted within 12 months, the account and its data are erased, as for a deleted account.',
        'Error reports: 30 days. Encrypted database backups: about 30 days (never more than 35).',
        'Server logs record each request, including your IP address and the page or API path requested, without the query part of the address, so the one-time code in an email link is not kept. They never record passwords or measurements, and are overwritten as new entries arrive (rotated by size, not kept by date).',
      ],
    },
    {
      id: 'your-choices',
      heading: 'Export, withdraw, delete',
      paragraphs: [],
      items: [
        'Download your data from the app at any time, up to three times a day. The file is ready within minutes. Its link works for one hour, and you can get a new link for 7 days. It holds your own data, including the record of anything the project team did to your account (a suspension, a lift, an erasure request or an export) and its reason (not the name of the team member who acted), except the IP address and device recorded with each security event. It never includes passwords or sign-in tokens.',
        'Withdraw body-data consent in the app. No new measurements or scans can start; a scan already running may still finish. Measurements and the avatar you already have stay until you delete them.',
        'If your account is suspended, we email you the reason. You cannot sign in while it is suspended, so you cannot download or delete your data in the app; you can ask the project team for a copy or for deletion through the contact address (see “Changes and contact”).',
        'Disconnect Google Calendar. We delete our access and the imported events (and outfits planned for them), and ask Google to revoke our access. If Google cannot be reached, you can remove Séréndeva at myaccount.google.com/permissions.',
        'Delete your account in the mobile app after confirming your password. It stops working at once, everywhere. Your data is erased about 30 days later, in the nightly clean-up after the 30th day (backups and logs age out on their own schedule, see “How long we keep it”); signing in again before then cancels the deletion.',
      ],
    },
    {
      id: 'after-deletion',
      heading: 'After an account is erased',
      paragraphs: [
        'An erased account can remain inside an encrypted backup for up to 35 days. In our database we keep only a keyed fingerprint of the email address and the date, to record that an account was erased. Copies in server logs, error reports and backups go when those expire (see “How long we keep it”).',
      ],
    },
    {
      id: 'browser',
      heading: 'In your browser',
      paragraphs: [
        'The web portal sets two cookies: one keeps you signed in and cannot be read by page scripts, and one remembers your light or dark theme.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes and contact',
      paragraphs: [
        'When this notice changes, the date at the top changes with it. A contact address for privacy questions will be added before the app is released to the public.',
      ],
    },
  ],
};

export const TERMS_OF_USE: LegalDocument = {
  eyebrow: 'TERMS',
  title: 'Terms of use',
  summary:
    'The ground rules for using the Séréndeva app and vendor portal while the project is in development.',
  updatedOn: '2026-12-23',
  sections: [
    {
      id: 'the-service',
      heading: 'What Séréndeva is',
      paragraphs: [
        'Séréndeva is a student industry project: a mobile app for your wardrobe and an early web portal for clothing vendors, where most vendor features are not built yet. It is provided as it is, for testing and demonstration. Features may change or stop, and we cannot promise that it is always available or free of errors.',
      ],
    },
    {
      id: 'your-account',
      heading: 'Your account',
      paragraphs: [],
      items: [
        'Give accurate details and keep your password to yourself.',
        'Vendor API keys are not used by any feature yet. When they are, keep them secret. A vendor admin can replace or revoke a key, and the old one stops working at once.',
        'You can delete your account at any time in the mobile app, as the privacy notice describes. If you are a vendor admin, deleting your account does not delete your company’s vendor profile or its catalog.',
      ],
    },
    {
      id: 'your-content',
      heading: 'Your photos and content',
      paragraphs: [
        'Your photos and wardrobe stay yours. You let the project store and process them only to give you the app’s features, and you can delete them at any time. Vendors are responsible for the catalog items they upload and must have the right to use them.',
      ],
    },
    {
      id: 'fair-use',
      heading: 'Fair use',
      paragraphs: ['Please do not:'],
      items: [
        'upload photos of other people without their permission, or anything unlawful;',
        'try to reach another person’s data, or get around the limits on requests;',
        'overload, probe or attack the service.',
        'The project team can suspend an account that breaks these rules, and emails you the reason. A suspended account cannot sign in. Its data stays stored while it is suspended; if the suspension is not lifted within 12 months, the account and its data are erased.',
      ],
    },
    {
      id: 'estimates',
      heading: 'Measurements and suggestions are estimates',
      paragraphs: [
        'Measurements from a body scan, avatars and outfit suggestions are produced automatically and can be wrong. Do not use the measurements for medical purposes.',
      ],
    },
    {
      id: 'ownership',
      heading: 'Ownership',
      paragraphs: [
        'Séréndeva’s code and design are © 2026 Séréndeva and its contributors, all rights reserved. The source code is public to read but not to reuse (see the LICENSE file). Third-party fonts, photographs and libraries keep their own licences.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes',
      paragraphs: ['When these terms change, the date at the top changes with it.'],
    },
  ],
};
