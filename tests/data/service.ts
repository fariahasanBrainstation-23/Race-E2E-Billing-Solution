/** A non-ISP (OTT) service, created and then assigned to the own entity. */
export const serviceData = {
  billingType: 'Prepaid',
  category: 'OTT', // ISP, VAS, OTT or Real IP
  namePrefix: 'E2E OTT Service', // made unique on each run
  price: '100', // TODO: confirm the price with the team
  description: 'Created by the Own-Entity-purchase E2E flow',
  provider: 'Bongo',
  vatType: 'Default', // Default, Custom or No VAT
  includeVat: true,
  // dd-mm-yyyy. Start is today unless set.
  startDate: '',
  endDate: '31-12-2027',
  availability: 'Both', // Super App & Selfcare, Billing Solution or Both

  // ---------- Tab 2: Additional Information > Revenue Settings ----------
  // Needed for partner (reseller / sub-reseller) commission to be shared on purchases.
  revenueShare: true,
  allowAllEntitiesRevenueShare: true, // false: pick entities in "Select Entities (Revenue Share)"
  revenueShareIspActivationDependency: false,
};

export type ServiceData = typeof serviceData;
