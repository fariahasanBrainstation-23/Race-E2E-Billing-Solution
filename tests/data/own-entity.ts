import { env } from '../config/environments';

/**
 * Every value used to create an own entity.
 *
 * - Change any value to one that appears in the app's dropdown, spelled exactly the same.
 * - Optional fields: leave '' (text) or false (checkbox and switch) to skip them.
 * - The name is made unique automatically on each run.
 */
export const ownEntityData = {
  // ---------- Tab 1: Basic & Billing Information ----------
  company: env.company, // per environment: tests/config/environments.ts
  businessDivision: 'Own',
  entityType: 'Zonal Office', // Zonal Office, Area Office or Head Office
  parent: env.headOffice.name, // the company head office; must be a valid parent for the entity type
  namePrefix: 'E2E Own Entity',

  mobileNumber: '01712345678', // 11 digits
  email: 'e2e.own.entity@example.com',

  division: 'Barisal',
  district: 'Barguna',
  thana: 'Amtali',
  address: 'House 1, Road 1, Amtali',

  billingType: 'Prepaid', // Prepaid, Postpaid or Both
  billingCycle: '1 Month', // 1 Month or 30 Days
  billingFrequency: '30 Days', // '' to skip

  customAutoExpire: true,
  autoExpireDays: '3 days', // 0 day to 15 days
  autoExpireTime: '10:00', // 00:00 to 23:00

  fixedBillingDate: true,
  fixedBillingDay: '5', // day of the month

  // ---------- Tab 2: Financial & Compliance ----------
  documentType: 'NID', // NID or E-TIN, '' to skip
  documentFile: 'tests/files/sample-nid.png', // JPG, PDF, JPEG, DOCX or PNG, up to 45 MB

  bankingDetails: true,
  bank: 'AB BANK LTD.',
  branch: 'BANANI', // routing number fills in by itself
  accountNumber: '1234567890123',
  accountHolderName: 'E2E Account Holder',

  serviceSpecificCredential: true,
  serviceDowngradeAllowed: true,
  otpRequiredCustomerRegistration: true,
  otpRequiredService: true,
  kycRequiredPurchase: true,
  kycRequiredCustomerRegistration: true,

  // ---------- Tab 3: Communication & Metadata ----------
  smsNotification: true,
  emailNotification: true,
  bellNotification: true,

  // Custom templates. Each item adds one row to "Selected Event List".
  // Use the event and template names exactly as shown in their popup lists. [] to add none.
  customSmsTemplate: true,
  smsEvents: [{ event: 'Entity - Creation Notification', template: 'Entity - Creation Notification' }],
  customEmailTemplate: true,
  emailEvents: [{ event: 'Entity - Creation Notification', template: 'Entity - Creation Notification' }],

  allowDuplicateNid: true,
  duplicateNidLimit: '2',
  allowDuplicateMobileNumber: true,
  duplicateMobileNumberLimit: '2',
};

export type OwnEntityData = typeof ownEntityData;
