// Prepaid cards are not allowed for memberships (Nov 28 2026). Almost every prepaid card failed its first full charge
// after the trial, and custom Radar rules need a paid Stripe plan. So right after a membership checkout we look at the
// card: if it is prepaid, we cancel the subscription, refund what was charged today and tell the person to use another card.
// Safe to call more than once (the session check and the webhook both call it).
const PREPAID_MSG = "Prepaid cards can't be used for a membership, so we canceled that payment and refunded it. Please use a debit or credit card.";

async function cardFunding(stripe, sub) {
  const pm = sub.default_payment_method;
  if (pm && typeof pm === 'object' && pm.card) return pm.card.funding;
  const cust = typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id;
  if (!cust) return null;
  const list = await stripe.paymentMethods.list({ customer: cust, type: 'card', limit: 3 });
  return list.data[0] && list.data[0].card ? list.data[0].card.funding : null;
}

// Returns true when the session paid for a membership with a prepaid card (and undoes it).
async function blockPrepaid(stripe, s) {
  if (!s || s.mode !== 'subscription' || !s.subscription) return false;
  const subId = typeof s.subscription === 'string' ? s.subscription : s.subscription.id;
  const sub = await stripe.subscriptions.retrieve(subId, { expand: ['default_payment_method'] });
  if ((sub.metadata && sub.metadata.prepaid_blocked) === '1') return true;
  if ((await cardFunding(stripe, sub)) !== 'prepaid') return false;
  console.log('[prepaid] blocking', s.id, subId);
  await stripe.subscriptions.update(subId, { metadata: { prepaid_blocked: '1' } });
  if (sub.status !== 'canceled') { try { await stripe.subscriptions.cancel(subId, { prorate: false }); } catch (e) { console.error('[prepaid] cancel failed', e.message); } }
  const cust = typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id;
  if (cust) {
    const since = (s.created || Math.floor(Date.now() / 1000)) - 600;
    const ch = await stripe.charges.list({ customer: cust, limit: 10, created: { gte: since } });
    for (const c of ch.data) {
      if (c.paid && !c.refunded && c.amount_refunded < c.amount) {
        try { await stripe.refunds.create({ charge: c.id, reason: 'requested_by_customer', metadata: { why: 'prepaid_card' } }); }
        catch (e) { console.error('[prepaid] refund failed', c.id, e.message); }
      }
    }
  }
  return true;
}

module.exports = { blockPrepaid, PREPAID_MSG };
