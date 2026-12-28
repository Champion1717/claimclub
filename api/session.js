// GET /api/session?id=cs_...  -> { paid, kind, plan, email }  Confirms a payment after redirect.
const Stripe = require('stripe');
module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) { res.statusCode = 400; return res.end(JSON.stringify({ paid: false })); }
  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const s = await stripe.checkout.sessions.retrieve(id);
    // Prepaid cards are not allowed for memberships: undo the payment and tell the page (see _prepaid.js).
    if (s.status === 'complete') {
      const { blockPrepaid, PREPAID_MSG } = require('./_prepaid');
      let blocked = false;
      try { blocked = await blockPrepaid(stripe, s); } catch (e) { console.error('[session] prepaid check failed', e.message); }
      if (blocked) return res.end(JSON.stringify({ paid: false, prepaid: true, message: PREPAID_MSG }));
    }
    const paid = s.status === 'complete' && (s.payment_status === 'paid' || s.payment_status === 'no_payment_required');
    res.end(JSON.stringify({ paid, kind: s.metadata && s.metadata.kind, plan: s.metadata && s.metadata.plan, email: s.customer_details && s.customer_details.email }));
  } catch (e) { res.statusCode = 400; res.end(JSON.stringify({ paid: false })); }
};
