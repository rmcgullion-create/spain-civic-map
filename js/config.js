/*
 * App settings you can change without touching the rest of the code.
 *
 * subscription.paymentLink: paste your Stripe Payment Link here
 *   (it looks like https://buy.stripe.com/XXXXXXXX). While it is empty,
 *   the Subscribe button shows "available soon" and takes no payments.
 * subscription.manageLink: optional Stripe customer-portal link so
 *   subscribers can cancel or update their card.
 */
window.APP_CONFIG = {
  subscription: {
    price: '3 €',
    paymentLink: '',
    manageLink: '',
  },
};
