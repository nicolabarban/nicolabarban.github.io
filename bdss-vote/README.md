# BDSS Contest 2026 — check-in + Eurovision-style voting

Pages (served at nicolabarban.com/bdss-vote/): `index.html` students · `admin.html` control room · `reveal.html` big screen.

## Deploy the backend (once, ~5 min)
1. Create a Google Sheet → Extensions → Apps Script. Paste `apps-script/Code.gs` (regenerate with `./build.sh` after editing `assets/core.js`).
2. Edit the PIN in `setAdminPin()`, run it once, then remove the PIN from the code.
3. Deploy → New deployment → Web app → Execute as **Me**, Who has access **Anyone**. Copy the `/exec` URL.
4. Paste it in `assets/config.js` (`API_URL`), commit, push.
After a code change: Manage deployments → pencil → New version (keeps the URL).

## Running the evening
Admin: set groups + room code → phase *Check-in* → *Voting* → save jury points → *Reveal* → open the big screen (Space = next).
Rules enforced server-side: no voting for own group, 12-10-8-7-6-5-4-3-2-1 each used once, one ballot per student.
Final score = jury points (12…1 by rank) + televote points (12…1 by rank of summed student points). Ties: televote, then list order.
Without `API_URL` the pages run a demo backend in the browser (PIN `demo`).
