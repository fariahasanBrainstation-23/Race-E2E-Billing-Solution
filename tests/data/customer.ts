/** Values for a new customer, created under the own entity from the previous step. */
export const customerData = {
  businessDivision: 'Own',
  connectionCategory: 'Home', // Home, Office, Shop or HouseHold
  billingType: 'Prepaid', // Prepaid or Postpaid
  salesperson: 'Abir',

  firstNamePrefix: 'E2E Customer', // made unique on each run
  lastName: 'Test',

  // Team test contacts. The same number is reused, so Allow Duplicate is ticked.
  mobileNumber: '01344017666',
  adminVerified: true, // skips OTP
  allowDuplicateMobile: true,
  email: 'faria@yopmail.com',

  // Required by the form. A fixed test NID, so Allow Duplicate is ticked.
  nidNumber: '1234567890123',
  allowDuplicateNid: true,
  // The own entity requires KYC photos. KYC Admin Verified waives them.
  kycAdminVerified: true,

  division: 'Barisal',
  district: 'Barguna',
  thana: 'Amtali',
  address: 'House 1, Road 1, Amtali',
};

export type CustomerData = typeof customerData;
