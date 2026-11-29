# Deploying Syncd

How to put Syncd online on your own accounts: the website on **Vercel** and the room server on **Render**, both on free plans. Takes about 20 minutes and costs $0.

## How the pieces fit

| Part | What it does | Where it runs |
|---|---|---|
| Website (`apps/web`) | The pages people open | Vercel (free) |
| Room server (`apps/server`) | Rooms, chat, sync, roles, voice setup | Render (free) |
| Saved schedules (optional) | Keeps scheduled parties when the free server sleeps | Upstash Redis (free) |

Vercel can't host the room server because it needs connections that stay open, so the server lives on Render. Video streams straight from YouTube and voice goes directly between browsers, so the server only carries small messages and the free limits are plenty.

You'll need accounts on GitHub, Vercel and Render.

---

## Step 1: Merge the pull request

1. Open [PR #2](https://github.com/Thedext3r/watchalong/pull/2).
2. Click **Merge pull request**, then **Confirm merge**.

> **Important:** this PR deletes `vercel.json` from the repo root. That file told Vercel to serve the folder as plain files, which only worked for the old single-page version. Keep it deleted, or the site shows a 404.

A failing check saying **"Vercel: Authorization required to deploy"** is fine to ignore. Vercel just won't auto-build code that comes from a fork, and it doesn't block merging.

---

## Step 2: Put the website on Vercel

**If you already have a Vercel project for this repo:**

1. Open the project → **Settings** → **Build and Deployment**.
2. Under **Root Directory**, click **Edit**, choose `apps/web`, and **Save**.
3. Under **Framework Settings**, the preset should say **Next.js**. Turn **off** any overrides for Build Command, Output Directory and Install Command.

**If you're starting fresh:**

1. In Vercel, click **Add New…** → **Project** and import **Thedext3r/watchalong**.
2. Next to **Root Directory**, click **Edit** and pick `apps/web`. The framework switches to Next.js by itself.
3. Leave everything else as it is and click **Deploy**.

| Setting | Value |
|---|---|
| Root Directory | `apps/web` |
| Framework preset | Next.js |
| Build / Output / Install | Default (no overrides) |

When it finishes, note your site address (it ends in `.vercel.app`). You'll need it in step 3.

The site will open but show **"Can't reach the Syncd server"**. That's expected until step 4.

---

## Step 3: Put the room server on Render

1. Go to [dashboard.render.com](https://dashboard.render.com) and sign in with GitHub.
2. Click **+ New** → **Web Service**.
3. Choose **Thedext3r/watchalong**. If it isn't listed, click **Configure account** and give Render access to the repo.
4. Fill in the form:

| Field | Value |
|---|---|
| Name | `couch-server` |
| Language | Node |
| Branch | `main` |
| Region | Closest to your viewers (Singapore for India) |
| Root Directory | *Leave empty* |
| Build Command | `npm ci --include=dev && npm run build --workspace=@watchalong/server` |
| Start Command | `npm start --workspace=@watchalong/server` |
| Instance Type | **Free** |

5. Under **Environment Variables**, add:

| Key | Value |
|---|---|
| `CLIENT_ORIGIN` | Your Vercel address, e.g. `https://watchalong.vercel.app` (no slash at the end) |
| `NODE_VERSION` | `20.18.1` |

6. Open **Advanced** and set **Health Check Path** to `/health`.
7. Click **Deploy Web Service** and wait until the status says **Live**.
8. Note the server address at the top of the page (it ends in `.onrender.com`).

**Check it's running:** open `https://<your-server>.onrender.com/health`. You should see `{"ok":true, …}`.

Render's banner about the free instance "spinning down" just means the server sleeps after about 15 quiet minutes. The next visitor waits around 50 seconds while it wakes up. You don't need to upgrade.

---

## Step 4: Connect the website to the server

1. In Vercel, open the project → **Settings** → **Environment Variables**.
2. Add this variable:

| Field | Value |
|---|---|
| Key | `NEXT_PUBLIC_SERVER_URL` |
| Value | Your Render address, e.g. `https://couch-server-xxxx.onrender.com` (no slash at the end) |
| Type | **Config** (not Secret) |
| Environments | Production, Preview and Development |

Vercel warns that names starting with `NEXT_PUBLIC_` are visible in the browser. That's correct and fine here: visitors' browsers need the server address to join rooms.

3. Click **Save**.
4. Go to **Deployments**, open the **⋯** menu on the latest deployment and click **Redeploy**. The address is built into the site, so it only takes effect after a rebuild.

---

## Step 5: Test it

1. Open your site. The "Can't reach the server" message should be gone (give it up to a minute if the server was asleep).
2. Click **Start a Watch Party** and join with a name. You're the host.
3. Copy the room link from **Invite** and open it in a private window, or send it to a friend. Join with a different name.
4. As the host, paste a YouTube link and press **Play**. Both windows should play together, and play, pause and seek should follow the host.
5. Send a chat message, tag someone with `@`, and try **Join** on Voice.

Once this works, tell Andre so he can take down his copy (his Vercel project and his `couch-ofrp` server on Render).

---

## Step 6 (optional, recommended): Keep scheduled parties safe

The free server forgets everything when it sleeps or redeploys. Live rooms don't mind, but a party scheduled for tonight would disappear. A free Upstash database fixes that.

1. Go to [console.upstash.com](https://console.upstash.com) and sign up (no card needed).
2. Click **Create Database** → **Redis**. Name it `couch`, pick the region closest to your Render server, and choose the **Free** plan.
3. Open the database and find the **REST API** section. Copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
4. In Render, open your server → **Environment** → add both variables with those values → **Save Changes**. Render redeploys by itself.
5. Open the health check again. It should now include `"durable": true`.

> Treat the Upstash token like a password. Paste it only into Render's environment settings, never into chat or the code.

---

## Using your own domain later

1. Add the domain in Vercel under **Settings** → **Domains** and follow its DNS steps.
2. In Render, change `CLIENT_ORIGIN` to list both addresses separated by a comma, e.g. `https://couch.yourdomain.com,https://watchalong.vercel.app`.

---

## Troubleshooting

**The site shows a 404 or a list of files**
Vercel is serving the repo as plain files. Make sure `vercel.json` is gone from the repo root (merging PR #2 removes it) and that **Root Directory** is `apps/web` with no overrides. Then redeploy.

**"Can't reach the Syncd server" after step 4**
- Wait a minute. The free server may be waking up, and the page retries on its own.
- Check `NEXT_PUBLIC_SERVER_URL` in Vercel: it starts with `https://`, ends in `.onrender.com`, and has no slash or space at the end.
- Make sure you redeployed after saving the variable.

**The home page loads but rooms never connect (CORS error in the browser console)**
`CLIENT_ORIGIN` on Render must match your site address exactly: `https://`, the same spelling, and no slash at the end. Vercel preview links (the long `…-git-…` ones) are different addresses, so they won't connect unless you add them, comma-separated.

**Render build fails with "tsup: not found" or a TypeScript error**
The build command needs `--include=dev` so the build tools get installed. Copy the exact command from step 3. Also check that Render's **Root Directory** is empty, not `apps/server`: the server shares code with the website, so it builds from the top of the repo.

**Render build fails on the Node version**
Add the environment variable `NODE_VERSION` = `20.18.1` and deploy again.

**Rooms disappear after a while**
That's the free server sleeping or redeploying. Rooms live in its memory and close then. Instant rooms are meant to be short-lived. For scheduled parties, set up Upstash (step 6).

**Voice works for most people but not for one friend**
Some strict networks (offices, some mobile carriers) block direct connections between browsers. They need a relay called a TURN server. Add one with the `NEXT_PUBLIC_ICE_SERVERS` variable in Vercel; the README has an example.

**A video says the owner doesn't allow it to be played on other sites**
Some YouTube videos block embedding. Nothing to fix on your side; pick another video.
