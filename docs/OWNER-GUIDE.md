# Catalogue Studio team quick guide

After signing in, open **Products** and look for **Start here**. The guide
checks off steps as you work. After completion, **Show guide** brings it back.
**Help** is available from every workspace tab.

1. **Add your first product.** Choose **New product**. Enter the product name
   and its sizes and selling units. Choose **Save Draft** to finish this
   product or **Save & Next** to enter another.
2. **Set a selling rate.** Open **Rates** and choose **Update rates**. Enter
   a positive selling rate for each size you sell. Review and confirm the
   changes. For purchase-cost markup, use **More → Apply markup to rates**.
   It uses the current filter and the selected variants, when applicable. Check the scope and preview,
   then choose **Confirm markup** to apply it.
3. **Add a customer.** Open **Customers** and choose **Add customer**. Enter
   the name and WhatsApp number. Tick the permission box if the customer
   asked for the catalogue and agreed to receive it on WhatsApp.
4. **Prepare a customer link.** Find the product in **Products** and choose
   **Mark ready**. Review the size, photo and availability, tick the
   verification box and save. Only Ready sizes appear in the buyer catalogue.
   In **Send**, choose a collection or an eligible confirmed quotation, set
   an expiry, and choose **Prepare link**. Choose **Copy link** and paste it
   into your message. Use **Share links** to review activity or revoke access.

Anyone with an active collection link can open it. Collection links contain
no rates. Confirmed quotation links use the saved recipient and consent rules.
If automatic copy is unavailable, select and copy the link from the link field.
Use **Mark sent** after you send the message. The guide counts the first
recorded preparation, even after the link expires or is revoked. Link activity
shows the latest 100 prepared links.

## Enter a category from web photos

1. In **Products**, open the approved category or choose it under **Filters**. Confirm the department and category in the entry form. **Save & Next** keeps the category for the next new entry. Unfiltered entry opens the last successfully saved category for this account in this browser. An unfinished queue draft keeps its own edited category.
2. Find the exact product on your supplier or manufacturer's site. Check the model, material, shape, lid, colour and any printed markings against your stock or supplier sheet. Use your own photo, a photo covered by written permission, or a compatible license. Keep the original page, model/SKU and permission or license in your sourcing records. For practice, Wikimedia Commons has CC0 examples of [paper cups](https://commons.wikimedia.org/wiki/File:Paper_Cups_-_isolated.png) and [foil containers](https://commons.wikimedia.org/wiki/File:Packed_food.jpg). Use them to practise copying, after checking the file page. They describe the pictured samples only.
3. On desktop, right-click the permitted photo and choose **Copy image**. Focus the photo box in **Products** and press **Ctrl+V** (on Mac, **Command+V**), or choose **Paste image** and allow clipboard access if prompted. On a phone, save the permitted image to the gallery and choose **Choose photos**. A local JPG, PNG or WebP up to 16 MB can also be browsed or dropped. The photo queue shows a preview before upload. Choose **Edit** to crop or rotate, and **Use original** to check the framing.
4. Enter the product name, confirmed sizes and selling unit. Leave unconfirmed size, brand, packing and rates blank. If several sizes are planned, add each row as its size is confirmed. Use one shared cover across sizes when the photo is accurate for all of them. Open **Size photo** on the size row for a different appearance. When an existing name or SKU is flagged, check the current record and edit it when it is the same product. Open **Collections** to choose membership. Suggestions come from Ready products in that category and are optional.
5. Review the selected photo and fields, then choose **Save & Next** or **Save Draft** and confirm. Use **Photo queue** to stage another product while the current entry is open. Choose **Photo queue → Shared photos** to add another view of the current product. Use **Pause photo entry** and **More → Resume photo entry** to resume a batch. Review drafts and obtain owner approval of the photo rights, product facts and customer-facing selection before marking sizes Ready and preparing a buyer link. Only Ready sizes can be shared.

## Return to your work

- Open **Recent products** on Products or Dashboard. The last ten additions appear above the list. Use the arrow keys and Enter to open an item. Escape or Back closes the list.
- Back closes the top panel first, including a selected size photo. In a changed product, choose **Save Draft**, **Discard** or **Keep Editing**. Back from this choice keeps your edits.
- Back between workspace pages restores the previous product search and filters for the current session. From the first page with nothing open, Back follows normal browser navigation.
- **Ask for quote** counts as an explicit pricing choice. The board shows the remaining work for the filtered brand.

## Three ways to work on products

- **Products > Product sheet**. Sort by Category to fold sections on the current page. Enter and pasted rates skip folded rows. Drop a photo on its row, use F8 to find a missing photo and Ctrl+S to review saving. Folded rows are removed from the current page selection.
- **Products > Edit**. In a wide desktop editor, search the product list or choose Recent. Pick a size thumbnail to change the photo and fields in place. Use Details for product information and Shared photos for common images. Switching with changes offers Save Draft, Discard or Keep Editing.
- **Products > Missing photos > Add size photos**. Filter or select products first to narrow the list. Sizes that already have photos are locked here. Choose a missing size and use Take photo, Gallery or drop a file. A preview marked Not saved is local. Undo clears that size. Save draft & next saves all pending photos for this product and moves to the next missing size or product. Use Skip product before adding photos, or after undoing them. Use Edit to replace an existing photo.

## Existing workspace tools

- **Dashboard:** open the work queue, filter missing photos, rates or review, and use the quick actions. Private notes can be pinned, linked to an existing task and docked above or below the queue. Use Device notes for notes stored in this browser. Open Synced notes and choose Save to access notes on another signed-in device. Copy existing device notes manually. Dashboard layout preferences stay on the browser where you set them.
- **Visual product board:** derived readiness stages reflect actual product records. Use Quick Edit or the product editor to complete missing details; moving a card cannot make a size Ready.
- **Catalogue builder:** choose a collection, add or remove products, reorder its products, save and preview. Collection order is independent of master product order.
- **Buyer photos:** collection links can optionally include small saved-photo snapshots, subject to the displayed limits. Review the intended collection and expiry before preparing. Share on WhatsApp opens the messaging app; you choose the recipient and send. Mark sent only after sending. Revocation prevents new opens, not recall of copies. Choose whether to include approved rates when preparing a new link. Previously prepared snapshots retain their original content.
- **AI-assisted import:** guided TSV supports reviewed product rows, including brand and MRP. Source evidence review uses the original file checksum and a matching JSON proposal. For PDF files the manual prompt asks for actual page references. Review every locator and unknown field; the checksum is file identity, not accuracy. Approve private drafts explicitly.

## Development candidate

- **Photo-first entry:** the queue holds up to 24 unfinished photos. Keep this browser’s site data until the batch is saved.
- **Photos while creating a collection:** open Collections and the builder. **Take photo**, **Choose photos** and **Photo library** open the product form. Saving a draft adds it to the current selection while retaining the collection name and order. Save the collection separately. Verify each size you want included in a buyer link.
- **Excel and bulk entry:** use Catalogue Excel to download or upload the Products workbook. Keep both IDs when updating existing rows. SKU cells use text to retain leading zeros. The workbook can contain up to 20,000 rows and an import can review up to 2,000 changed variants. Existing optional values are preserved when their cells are blank. Fast Entry can paste SKU and both verified packing quantities with the variant rows.
- **Rates and photos:** edit MRP for a variant with a pending selling rate. To clear a saved selling rate, select **Clear selling rate** and confirm. The previous rate history is retained. A size that loses its last effective photo returns to Draft.
- **Collection and customer selection:** select products and choose **Create collection from selection** to open the existing builder. The collection uses whole products and its buyer link includes Ready sizes. To select exact sizes for one customer, open their buying list, filter Ready variants or add the matching Ready variants, then save and preview before preparing a link.

See [STATUS.md](STATUS.md) for the live version.
