export type ExistingPayuniSettlementOrder = {
  orderNo: string
  amount: number
  currency: string
  paymentGateway: string | null
  stripeSessionId: string | null
}

export type ExistingPayuniSettlementFailureCode =
  | 'PAYMENT_GATEWAY_MISMATCH'
  | 'PAYMENT_CURRENCY_MISMATCH'
  | 'PAYMENT_AMOUNT_MISMATCH'
  | 'PAYUNI_LEGACY_EVIDENCE_INCOMPLETE'

export function validateExistingPayuniSettlement(params: {
  order: ExistingPayuniSettlementOrder
  receivedAmount: number
  receivedCurrency: string
}): ExistingPayuniSettlementFailureCode | null {
  const { order, receivedAmount, receivedCurrency } = params

  if (order.currency.toUpperCase() !== receivedCurrency.toUpperCase()) {
    return 'PAYMENT_CURRENCY_MISMATCH'
  }
  if (!Number.isInteger(receivedAmount) || receivedAmount !== order.amount) {
    return 'PAYMENT_AMOUNT_MISMATCH'
  }
  if (order.paymentGateway === 'payuni') return null
  if (order.paymentGateway !== null) return 'PAYMENT_GATEWAY_MISMATCH'

  // Historical orders can predate paymentGateway persistence. PAYUNi checkout
  // stored MerTradeNo (= orderNo) in the shared gateway-session column, which
  // provides a second local binding in addition to the signed callback.
  if (order.stripeSessionId !== order.orderNo) {
    return 'PAYUNI_LEGACY_EVIDENCE_INCOMPLETE'
  }

  return null
}
