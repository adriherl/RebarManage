# RebarManage

A website that matches surplus rebar to future shop drawings and keeps waste low. Upload the surplus and the future plan, and the site matches them, works out the waste and its shape, returns reusable offcuts to surplus, and shows the cutting and bending steps in 3D.

It is a plain HTML, CSS and JavaScript site on Vercel. Supabase holds the data, sign-in and shop drawing files.

## Folders

- `site/`: the website. `model.js` holds the matching rules, `shop3d.js` the 3D view, `cloud.js` loading and saving, `project.js` sign-in and the Project page, `app.js` the other pages.
- `supabase/migrations/`: tables, access rules and functions. All names start with `rebar`, so the site can share a Supabase project with other apps.
- `tests/e2e.mjs`: runs the built site in Chrome against a local Supabase.

## Set up

1. Run the file in `supabase/migrations/` on the Supabase project.
2. In Vercel, import this repository and set two environment variables: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Never use the secret key: it would become public, and the build refuses it.
3. In Supabase, under Authentication, URL Configuration, add the website address to the allowed redirect URLs. Keep "Confirm email" switched on, because project invites rely on confirmed addresses.

## Work on it

```
npm install
SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... npm run build    # writes dist/
BACKUP=backup.json npm test                                     # needs a local Supabase and a backup file from the site
```

This repository is public. Keep project data, backup files and drawings out of it.
