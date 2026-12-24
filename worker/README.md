# The relay pass office

Quick play sends everything through Cloudflare's TURN relay, so strangers never see each other's address. The relay wants
a password made from a secret key; this Worker keeps the key and gives each rider a password that lasts four hours.

1. Create a TURN key at <https://dash.cloudflare.com/?to=/:account/realtime/turn> (**Realtime > TURN Server**), or with
   `npx cf realtime turn keys create --name tidelamp`. Keep its ID (`uid`) and its secret, which is shown only once.
2. In this folder, not in the one above, which would publish the game instead:

       npx wrangler login
       npx wrangler deploy
       npx wrangler secret put TURN_KEY_ID
       npx wrangler secret put TURN_KEY_API_TOKEN   (the secret)

3. Put the address that `deploy` prints into `RELAY` at the top of `js/net.js`.

Only pages on the addresses in `ORIGINS` (`wrangler.jsonc`) are served, ten passes a minute each. A script can fake its
origin, so watch the usage page, and delete the TURN key if it is ever abused: every pass dies with it.
