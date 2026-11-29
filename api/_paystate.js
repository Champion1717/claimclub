// Payment state of a member (Nov 29 2026). One rule for the filing queue, the filing bot and the Members page.
//   paid     made a real payment ($5 or more): filing fee, a plan charged at signup, or the first full charge after a trial.
//            Their claims go first and get filed.
//   trial    in a $2 or free trial that has not reached its first full charge yet (plus 6 hours after the trial ends,
//            while Stripe makes the first charge). Filed after paid members.
//   failed   the payment failed (past due), or the trial ended without a full payment. Not a paying member; we do not file.
//   cancelled cancelled before ever making a full payment. We do not file.
//   free     free Standard plan (offer G). test, none: test or no membership.
// paid_at is set by the webhook (checkout and invoice.paid) and by /api/membership link (migration membership_paid_at).
const GRACE = 6 * 3600e3;
function payState(m, now = Date.now()) {
  if (!m) return 'none';
  if (m.status === 'test') return 'test';
  if (m.plan === 'std') return 'free';
  if (m.status === 'past_due') return 'failed';
  if (m.paid_at) return 'paid';
  const end = m.trial_ends_at ? Date.parse(m.trial_ends_at) : 0;
  if (m.status === 'ended') return end && end > now ? 'cancelled' : (m.payment_failed_at ? 'failed' : 'cancelled');
  if (end && end + GRACE > now) return 'trial';
  return 'failed';
}
const FILES = { paid: true, trial: true, free: true, test: true, none: true, failed: false, cancelled: false };
const canFile = (state) => FILES[state] !== false;
const PAY_RANK = { paid: 0, trial: 1, free: 2, test: 3, none: 3, failed: 9, cancelled: 9 };
const PAY_NAME = { paid: 'Paid', trial: 'In trial', failed: 'Payment failed', cancelled: 'Cancelled, never paid', free: 'Free Standard', test: 'Test', none: 'No plan' };
const REAL = 500; // cents: anything under $5 (the $2 trial start, $0 trials) is not a real payment
module.exports = { payState, canFile, PAY_RANK, PAY_NAME, REAL };
