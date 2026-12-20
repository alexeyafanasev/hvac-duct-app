This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Authentication & User Management

The app uses Firebase Authentication (email/password) with an allowlist stored in the Firestore `users` collection. Only users present in `users` with `active !== false` can access projects and orders.

User management is handled by server routes using the Firebase Admin SDK, which allows an administrator to create/delete users and set their passwords directly.

### Required setup

1. Open the Firebase Console → Project settings → Service accounts → **Generate new private key**.
2. Create `.env.local` in the project root and add the key as a single-line JSON string:

```bash
FIREBASE_SERVICE_ACCOUNT_KEY='{"type":"service_account","project_id":"hvac-duct-app", ... }'
```

Alternatively, use base64:

```bash
FIREBASE_SERVICE_ACCOUNT_BASE64=<base64 of the service account JSON file>
```

Or separate variables:

```bash
FIREBASE_PROJECT_ID=hvac-duct-app
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

3. Restart the dev/production server.

### First login

If the `users` collection is empty, `/login` shows a **Create Administrator** form. Create the first administrator there (if a Firebase Auth account with that email already exists, it is reused). After that, public setup is disabled.

Administrators can then open **Users** on the main page to:
- add/remove users,
- change names, roles and active status,
- set a new password for any user.

Regular users have no access to `/admin/users`.

### Projects and orders ownership

New projects are tagged with the creator's `ownerId` (plus `ownerEmail` / `ownerName` for display).

- **Administrators** (`role: "admin"` in `users`) can view and edit all projects, orders and nesting pages.
- **Regular users** (`role: "user"`) can view and edit only their own projects and the orders/nesting inside them. Opening someone else's project/order link shows an access denied message.

For server-enforced protection (recommended), deploy the rules in `firestore.rules` to Firebase (Console → Firestore Database → Rules, or `firebase deploy --only firestore:rules`). Projects created before ownership was added have no `ownerId`, so they remain visible/editable to administrators only; add an `ownerId` field with the desired user's UID if a regular user needs access to an old project.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
