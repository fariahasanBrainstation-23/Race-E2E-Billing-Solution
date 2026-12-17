/** Values for the after-purchase operations in the Own-Entity-purchase flow. */
export const operationsData = {
  renewFrequency: '1', // number of billing cycles to renew

  renewReversalReason: 'Network not good', // reverses the whole renewed period

  suspendReason: 'Payment Overdue', // suspended instantly

  reactivateReason: 'Payment done', // reactivated instantly

  extendDays: '5 days', // 1 to 15 days
  extendReason: 'Network problem',
  extendFreeOfCost: false,

  cancelExtendReason: 'E2E test: cancel extend',
  cancelExtendAutoAdjust: true,

  disconnectReason: 'Bad Network', // disconnected instantly, Auto Adjust on
};

export type OperationsData = typeof operationsData;
