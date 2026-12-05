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

## Existing workspace tools

- **Dashboard:** open the work queue, filter missing photos, rates or review, and use the quick actions. Private notes can be pinned, linked to an existing task and docked above or below the queue. Use Device notes for notes stored in this browser. Open Synced notes and choose Save to access notes on another signed-in device. Copy existing device notes manually. Dashboard layout preferences stay on the browser where you set them.
- **Visual product board:** derived readiness stages reflect actual product records. Use Quick Edit or the product editor to complete missing details; moving a card cannot make a size Ready.
- **Catalogue builder:** choose a collection, add or remove products, reorder its products, save and preview. Collection order is independent of master product order.
- **Buyer photos:** collection links can optionally include small saved-photo snapshots, subject to the displayed limits. Review the intended collection and expiry before preparing. Share on WhatsApp opens the messaging app; you choose the recipient and send. Mark sent only after sending. Revocation prevents new opens, not recall of copies. Collection links still exclude rates.
- **AI-assisted import:** guided TSV supports reviewed product rows, including brand and MRP. Source evidence review uses the original file checksum and a matching JSON proposal. For PDF files the manual prompt asks for actual page references. Review every locator and unknown field; the checksum is file identity, not accuracy. Approve private drafts explicitly.
- **AI Provider Manager:** select a preferred profile and inspect configuration/usage status. A preference is not activation. The AWS synthetic-image pilot is disabled by default and requires verified temporary credentials, an approved synthetic source, an active Free Plan and a quota reservation. Gemini and OpenAI are not activated. No API keys belong in the browser. Automatic PDF extraction is not implemented.

## Development candidate

- **Photo-first entry:** from Products or Dashboard, choose **Take photo** or **Choose photos**. Fill the same product details and size rows. Use **Photo queue and assignments** to attach more photos to the open product or a size. **Save & Next** opens the next unfinished product. **Pause photo entry** and **More → Resume photo entry** keep work in the same browser and account. The queue holds up to 24 unfinished photos. Keep the browser’s site data until the batch is saved.
- **Photos while creating a collection:** open Collections and the builder. **Take photo**, **Choose photos** and **Photo library** open the product form. Saving a draft adds it to the current selection while retaining the collection name and order. Save the collection separately. Verify each size you want included in a buyer link.
- **Excel and bulk entry:** use Catalogue Excel to download or upload the Products workbook. Keep both IDs when updating existing rows. SKU cells use text to retain leading zeros. The workbook can contain up to 20,000 rows and an import can review up to 2,000 changed variants. Existing optional values are preserved when their cells are blank. Fast Entry can paste SKU and both verified packing quantities with the variant rows.
- **Rates and photos:** edit MRP for a variant with a pending selling rate. To clear a saved selling rate, select **Clear selling rate** and confirm. The previous rate history is retained. A size that loses its last effective photo returns to Draft.
- **Collection and customer selection:** select products and choose **Create collection from selection** to open the existing builder. The collection uses whole products and its buyer link includes Ready sizes. To select exact sizes for one customer, open their buying list, filter Ready variants or add the matching Ready variants, then save and preview before preparing a link.

See [current status](CURRENT_STATUS.md) for the deployed version and the release candidate.
