/**
 * Copy for /privacy and /terms (N9, issue #273). Every statement describes what the code does today
 * (AGENTS/DATA_LIFECYCLE.md, AGENTS/SECURITY.md and docs/API_REFERENCE.md, checked against
 * apps/api on 2026-12-22). Do not add a promise here that the code does not keep: change the code
 * first, then this text, and move `updatedOn`.
 */

export interface LegalSection {
  /** Anchor for the in-page contents list. */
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

export const LEGAL_LINKS = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
] as const;

export const PRIVACY_NOTICE: LegalDocument = {
  eyebrow: 'PRIVACY',
  title: 'Privacy notice',
  summary:
    'What Séréndeva collects, where it is kept, how long, and how to export or delete it. Nobody else sees your body data or your wardrobe.',
  updatedOn: '2026-12-22',
  sections: [
    {
      id: 'what-we-collect',
      heading: 'What we collect',
      paragraphs: ['Only what the app and the vendor portal need to work:'],
      items: [
        'Your account: email address, first and last name, and an optional skin tone. Your password is stored only as a one-way hash. If you sign in with Google, we keep the link to that Google account.',
        'Body data, only after you agree to it: the measurements you type in or that a body scan produces, and the avatar made from them.',
        'Your wardrobe: garment photos and their details, outfits, what you wore and when, planned outfits, and calendar events you add or import from Google Calendar.',
        'A push notification token for each phone, if you allow notifications.',
        'Account security events: when you verify your email, ask for a password reset or change your password, we record the time, the IP address and the browser or app it came from, to spot misuse of your account.',
        'For vendors: company name, contact email and catalog items. A vendor API key is stored only as a one-way hash and shown once, when it is created.',
      ],
    },
    {
      id: 'body-photos',
      heading: 'Body photos are never kept',
      paragraphs: [
        'A body scan uses two photos. They are stored in a temporary folder for that one scan and deleted as soon as the scan ends, whether it succeeded, failed or was cancelled. The scanning service deletes them too, and anything left over is removed within a day. No record ever points to a body photo.',
        'What stays is the result: the numbers and your avatar. You can delete the measurements at any time.',
      ],
    },
    {
      id: 'photos-and-storage',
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
        'You. Vendors never see your measurements, photos, wardrobe or identity. We do not sell your data, show advertising, or use advertising or analytics cookies.',
        'A few services help run the app, and each receives only what its job needs:',
      ],
      items: [
        'Cloudflare R2 stores photos and files.',
        'Resend sends account emails, such as email verification and password reset, to your address.',
        'Google, if you choose to sign in with Google or connect Google Calendar.',
        'Expo delivers push notifications to your phone.',
        'MET Norway provides weather for outfit suggestions. It receives an event location rounded to about one kilometre, nothing about you.',
        'Sentry receives error reports with personal details removed: no names, emails, measurements, photos or passwords, only an internal account number.',
      ],
    },
    {
      id: 'how-long',
      heading: 'How long we keep it',
      paragraphs: [],
      items: [
        'Body photos: until the scan ends, and never more than a day.',
        'Measurements, avatar, garments, outfits and calendar events: until you delete them or your account.',
        'Account security events: until your account is erased.',
        'A data export file: 7 days. Records of background tasks: 30 days.',
        'Sign-in tokens: removed 7 days after they expire.',
        'Error reports: 90 days. Encrypted database backups: 30 days.',
        'Server logs, which include the IP address of each request but never passwords, tokens or measurements: overwritten as new entries arrive (they are rotated by size, not kept by date).',
      ],
    },
    {
      id: 'your-choices',
      heading: 'Export, withdraw, delete',
      paragraphs: [],
      items: [
        'Download your data from the app at any time, up to three times a day. The file is ready within minutes, its link works for one hour, and the file is deleted after 7 days. It holds your own data only, never passwords or tokens.',
        'Withdraw body-data consent in the app. New measurements stop and a scan in progress is cancelled. Measurements you already have stay until you delete them.',
        'Disconnect Google Calendar. We revoke our access at Google and remove the imported events.',
        'Delete your account after confirming your password, or Google sign-in. It stops working at once, everywhere. Everything is erased 30 days later; signing in again before then cancels the deletion.',
      ],
    },
    {
      id: 'after-deletion',
      heading: 'After an account is erased',
      paragraphs: [
        'An erased account can remain inside an encrypted backup for up to 30 days. We keep a keyed fingerprint of the email address and the date, to record that an account was erased, and nothing else about you. Vendor statistics keep their counts with your account removed from them.',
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
  updatedOn: '2026-12-22',
  sections: [
    {
      id: 'the-service',
      heading: 'What Séréndeva is',
      paragraphs: [
        'Séréndeva is a student industry project: a mobile app for your wardrobe and a web portal for clothing vendors. It is provided as it is, for testing and demonstration. Features may change or stop, and we cannot promise that it is always available or free of errors.',
      ],
    },
    {
      id: 'your-account',
      heading: 'Your account',
      paragraphs: [],
      items: [
        'Give accurate details and keep your password to yourself.',
        'Vendors keep API keys secret. A leaked key should be replaced.',
        'You can delete your account at any time, as the privacy notice describes.',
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
      ],
    },
    {
      id: 'estimates',
      heading: 'Measurements and suggestions are estimates',
      paragraphs: [
        'Body measurements, avatars, size advice and outfit suggestions are produced automatically and can be wrong. Check a size before you buy, and do not use the measurements for medical purposes.',
      ],
    },
    {
      id: 'ownership',
      heading: 'Ownership',
      paragraphs: [
        'The Séréndeva name, design and code are © 2026 Séréndeva. All rights reserved.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes',
      paragraphs: [
        'When these terms change, the date at the top changes with it. Accounts that break these terms may be suspended.',
      ],
    },
  ],
};
