import { validateExistingPayuniSettlement } from '@/lib/payment/existing-settlement'

const strictOrder = {
  orderNo: 'ORD-STRICT',
  amount: 790,
  currency: 'TWD',
  paymentGateway: 'payuni',
  stripeSessionId: 'ORD-STRICT',
}

describe('validateExistingPayuniSettlement', () => {
  it('accepts a strictly bound PAYUNi order', () => {
    expect(
      validateExistingPayuniSettlement({
        order: strictOrder,
        receivedAmount: 790,
        receivedCurrency: 'TWD',
      })
    ).toBeNull()
  })

  it('accepts a legacy null-provider order only with the stored PAYUNi session binding', () => {
    expect(
      validateExistingPayuniSettlement({
        order: { ...strictOrder, paymentGateway: null },
        receivedAmount: 790,
        receivedCurrency: 'TWD',
      })
    ).toBeNull()
  })

  it.each([
    ['provider', { paymentGateway: 'stripe' }, 'PAYMENT_GATEWAY_MISMATCH'],
    ['currency', { currency: 'USD' }, 'PAYMENT_CURRENCY_MISMATCH'],
    ['amount', { amount: 791 }, 'PAYMENT_AMOUNT_MISMATCH'],
    [
      'legacy evidence',
      { paymentGateway: null, stripeSessionId: null },
      'PAYUNI_LEGACY_EVIDENCE_INCOMPLETE',
    ],
  ])('rejects a %s mismatch', (_label, override, expected) => {
    expect(
      validateExistingPayuniSettlement({
        order: { ...strictOrder, ...override },
        receivedAmount: 790,
        receivedCurrency: 'TWD',
      })
    ).toBe(expected)
  })
})
