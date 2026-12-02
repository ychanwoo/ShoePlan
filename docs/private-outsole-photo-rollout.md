# Private outsole photo rollout

The existing `left_image_url` and `right_image_url` database columns now store
object paths for new analyses. The server can also read a legacy public URL
from the configured Supabase project. It issues a five-minute signed URL only
for objects in the verified user's latest record. Signed URLs are bearer links
until expiry and are kept out of browser storage and Kakao sharing.

## Deploy in this order

1. Deploy the path-aware application to Vercel. Confirm that production is on
   the new deployment before updating any historical references.
2. Using a designated test account, open an existing result and confirm both
   photos load. Confirm a new analysis appears on the result page after reload.
3. Run `supabase/rollout/outsole-photo-paths.sql` in the target project's SQL
   editor. The production origin is already set in the script. Use the target
   Supabase origin if running it in a different environment. The transaction
   stops without changing historical references if a legacy URL cannot be
   matched to an existing object in the expected bucket and folder. Review
   unusual historical paths separately before continuing. This script is a
   manual rollout step, not an automatic migration.
4. In Supabase Storage, edit `outsole-images` and turn **Public bucket** off
   (or update the bucket with the server-only Storage API).
5. Verify that a known legacy public URL for a test photo no longer serves
   image bytes, then confirm that the owner can still view the old photo
   through ShoePlan. Verify that a separate signed-in account sees only its
   own latest result, that signed-out requests receive 401, and that refreshing
   a result issues new links. Confirm Kakao shares contain text and the
   ShoePlan illustration with a link to the analysis entry page.

Never make the bucket public as a routine rollback. If the UI needs a rollback
after the cutover, keep a release that can read object paths and signed links.
The rollout does not move or delete Storage objects or reset analysis scores.
Links or images previously downloaded or cached by a recipient cannot be taken
back. When verifying cutoff, bypass local caches and check public CDN behavior
before declaring completion.
