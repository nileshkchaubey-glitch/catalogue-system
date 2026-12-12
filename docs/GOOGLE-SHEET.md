# Google Sheet bridge

Edit catalogue data in your own Google Sheet and bring the changes back into the app with a review.
The app stays the source of truth. Nothing is saved until you press Save in the review.

## What goes to the Sheet
- One row per size: Status, Product name, Size, Brand, Unit, Selling price, MRP, Items per Pack, Packs per Carton,
  Minimum order, Minimum order unit, Lid included, Stock status, Category, Department, SKU, Has photo.
- Hidden: Product ID, Variant ID, Row check (used to match rows and to catch edits made in the app after sending).
- Never sent: purchase prices, private notes, photos, customers, quotations.
- Tabs: Products (with dropdowns, colours, filter), Summary (live counts per category), Help, Lists (dropdown sources).

## One-time setup (about 5 minutes)
1. Create a new Google Sheet in your own Google account, for example "XL Traders Catalogue".
2. Open Extensions > Apps Script. Delete the sample code and paste all of `tools/google-sheet/Code.gs`. Save.
3. Deploy > New deployment > Select type: Web app.
   - Execute as: Me
   - Who has access: Anyone
   Press Deploy and allow the permissions Google asks for (the script only touches this one Sheet).
4. Reload the Sheet. A menu "Catalogue Studio" appears. Choose Show connection code and copy it.
5. In the app: Products > More (⋯) > Catalogue Excel > Google Sheets or CSV. Paste the code in Connection code and press Connect Google Sheet.
   Do this once on each phone or computer you use.

## Daily use
1. Send to Google Sheet — fills the Products tab.
2. Edit in the Sheet. Edited cells turn yellow. New rows at the bottom (without IDs) become Draft products.
3. Get updates from Google Sheet — the app shows only rows that changed. Read any Check or Blocked notes, then Save.
4. After a clean save the app sends fresh data back and the yellow marks go away.

## Rules
- Blank cells keep the app value. Clear values in the app.
- Changing a product name or category on any row changes the whole product.
- Ready is set only in the app. Size, unit or brand changes from the Sheet turn Ready off for that size.
- If a size was changed in the app after sending, the row is marked Check and is not saved unless you tick it.
- Sending again while the Sheet has yellow (unsaved) cells asks before replacing them.
- The connection code is a key. If it leaks, use Catalogue Studio > Change connection key in the Sheet and connect again.

## Code
- App: `src/features/import/sheet-sync.ts` (rows, row check, connection, transport) and `sheet-import.ts` (review).
- Sheet: `tools/google-sheet/Code.gs` (web app, design, change marks). Tested with a mock in `tests/google-sheet-sync.test.mjs`.
- CSP allows `script.google.com` and `script.googleusercontent.com` for this bridge only.
- After changing `Code.gs`, paste it again and use Deploy > Manage deployments > Edit > New version (the URL stays the same).
