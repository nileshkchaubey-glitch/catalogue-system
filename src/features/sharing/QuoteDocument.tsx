import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { validBuyerContact } from "../../../shared/buyer-projection.mjs";
import type { QuoteSnapshot } from "../../../shared/quote-pricing.mjs";
import type { Workspace } from "../../model";
import "./quote-document.css";

// A4 and screen use the same confirmed fields. Never recompute from the current price list.
type Props = { quote: QuoteSnapshot; businessName: string; contact: Workspace["buyerContact"] };
const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").trim();

function Document({ quote, businessName, contact }: Props) {
  const business = validBuyerContact(contact) ? contact : undefined;
  const location = [business?.address, business?.city].filter(Boolean).join(", ");
  const numbers = [business?.phone && business.phone !== business.whatsapp && "Phone +" + business.phone,
    business?.whatsapp && "WhatsApp +" + business.whatsapp].filter(Boolean).join(" · ");
  return <article className="quote-document" aria-label="Quotation document">
    <div className="quote-heading">
      <div className="quote-identity">
        {business?.logo && <img src={business.logo} alt="" />}
        <div><b>{clean(businessName)}</b>
          {business?.description && <div>{clean(business.description)}</div>}
          {location && <div>{clean(location)}</div>}
          {numbers && <div>{numbers}</div>}
        </div>
      </div>
      <div className="quote-reference">
        <strong>Quotation</strong>
        <div>{quote.confirmedAt.slice(0, 10)}</div>
        <span>Ref {quote.id}</span>
      </div>
    </div>
    <div className="quote-recipient"><span>Prepared for</span><b>{clean(quote.customerName)}</b></div>
    <table aria-label="Quotation items">
      <thead><tr>
        <th scope="col">Product and size</th><th scope="col">Quantity</th>
        <th scope="col">Rate</th><th scope="col">Amount</th>
      </tr></thead>
      <tbody>{quote.lines.map(line => <tr key={line.variantId}>
        <th scope="row">{clean(line.name)}
          <span>{[line.brand ?? "", line.variant].filter(Boolean).map(clean).join(" · ")}</span>
        </th>
        <td data-label="Quantity">{line.quantity} {line.unit}</td>
        <td data-label="Rate">₹{line.rate}</td>
        <td data-label="Amount">₹{line.subtotal}</td>
      </tr>)}</tbody>
    </table>
    <div className="quote-total"><span>Total (INR)</span><strong>₹{quote.total}</strong></div>
  </article>;
}

// Keep the print document outside the scrollable modal. Only mount for a
// confirmed quotation with current recipient consent. No new browser window.
export function ConfirmedDocument(props: Props) {
  return <>
    <div className="quote-screen"><Document {...props} /></div>
    {createPortal(<div className="quote-print">
      <style media="print">{`
        body > :not(.quote-print), dialog, dialog::backdrop { display:none!important }
        html, body { overflow:visible!important; height:auto!important }
      `}</style>
      <Document {...props} />
    </div>, document.body)}
  </>;
}

export function PrintQuotation({ onError }: { onError: () => void }) {
  return <button type="button" className="primary" onClick={() => {
    try { window.print(); } catch { onError(); }
  }}><Printer size={16} aria-hidden="true" /> Print or save PDF</button>;
}
