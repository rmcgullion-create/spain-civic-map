/*
 * App settings you can change without touching the rest of the code.
 *
 * subscription.paymentLink: paste your PayPal subscription link here
 *   (it looks like https://www.paypal.com/webapps/billing/plans/subscribe?plan_id=P-XXXX).
 *   While it is empty, the Subscribe button shows "available soon" and takes no payments.
 * subscription.manageLink: optional link where subscribers can cancel,
 *   for example https://www.paypal.com/myaccount/autopay/
 */
window.APP_CONFIG = {
  subscription: {
    price: '3 €',
    paymentLink: '',
    manageLink: '',
  },
};
